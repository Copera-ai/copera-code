/** Exercise the supervised Azure signing flow without a network, Windows credentials or signing hardware. */
import { appendFile, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { Arch, Packager, type AfterPackContext } from 'app-builder-lib'
import { WinPackager } from 'app-builder-lib/out/winPackager.js'
import { getAppUpdatePublishConfiguration } from 'app-builder-lib/out/publish/PublishManager.js'
import { NoOpTarget } from 'app-builder-lib/out/targets/targetFactory.js'
import { dump } from 'js-yaml'
import { afterEach, expect, it, vi, type TestContext } from 'vitest'
import { createElectronBuilderConfig } from '../scripts/electron-builder-config.mjs'
import { loadDesktopPackageEnvironment, validateDesktopPackageEnvironment } from '../scripts/desktop-package-environment.mjs'
import { createPackagingRun } from '../scripts/packaging-run.mjs'
import { signWindowsDesktopRuntime, signWindowsPrimaryRuntime } from '../scripts/sign-primary-runtime.ts'
import { createWindowsReleaseSigning } from '../scripts/windows-signing-provider.mjs'
import { preflightWindowsSigning } from '../scripts/windows-signing-preflight.ts'
import { inspectWindowsRuntimeSignature, signWindowsCode } from '../scripts/windows-runtime-signature.mjs'
import { parseSignatureRows } from '../scripts/windows-signature-batch.mjs'
import { createCachedSigner, signatureCacheIdentity } from '../scripts/windows-signature-cache.mjs'
import { installWindowsNsisBootstrapSigner } from '../scripts/windows-sign.mjs'
import { runtimeFixture } from './runtime-fixture.ts'

type Execute = (command: string, args: string[], options: { env: NodeJS.ProcessEnv }) => Promise<{ stdout: string; stderr: string }>
const execute = vi.hoisted(() => vi.fn<Execute>())
vi.mock('node:child_process', async original => ({
  ...await original<typeof import('node:child_process')>(),
  execFile: Object.assign(vi.fn(), { [(await import('node:util')).promisify.custom]: execute }),
}))
vi.mock('../scripts/windows-sign.mjs', async original => ({
  ...await original<typeof import('../scripts/windows-sign.mjs')>(),
  installWindowsNsisBootstrapSigner: vi.fn(),
}))
vi.mock('../scripts/windows-asar-unpack.mjs', () => ({ verifyWindowsAsarUnpack: vi.fn() }))
vi.mock('../scripts/windows-signature-batch.mjs', async original => ({
  ...await original<typeof import('../scripts/windows-signature-batch.mjs')>(),
  inspectSignaturesBatched: async (files: string[]) => Promise.all(files.map(path => inspectWindowsRuntimeSignature(path))),
}))
vi.mock('node:crypto', async original => ({
  ...await original<typeof import('node:crypto')>(),
  X509Certificate: class {
    ca = false
    fingerprint: string
    keyUsage: string[]
    commonName: string
    constructor(bytes: Buffer) {
      const [letter, name, profile] = bytes.toString().split(':')
      this.fingerprint = letter!.repeat(40)
      this.commonName = name!
      this.keyUsage = ['1.3.6.1.5.5.7.3.3', profile!]
    }
    toLegacyObject() { return { subject: { CN: this.commonName, O: 'Test, Inc.', C: 'US' } } }
  },
}))

const target = { platform: 'win32', arch: 'x64' } as const
const publisher = 'CN=Test\\20Publisher,O=Test\\2c\\20Inc.,C=US'
const task = (path: string) => ({ path, hash: 'sha256', isNest: false })
const output = { stdout: '', stderr: '' }
const settings = [
  'DSH_DESKTOP_WINDOWS_SIGNING_PROVIDER=azure',
  'DSH_DESKTOP_WINDOWS_SIGNTOOL="SDK tools/signtool.exe"',
  'DSH_DESKTOP_WINDOWS_AZURE_DLIB="Client tools/Azure.CodeSigning.Dlib.dll"',
  'DSH_DESKTOP_WINDOWS_CER_FILE=',
  'DSH_DESKTOP_WINDOWS_KEY_CONTAINER=',
  'DSH_DESKTOP_WINDOWS_TOKEN_PIN=',
].join('\n')
afterEach(() => { execute.mockReset(); vi.clearAllMocks(); vi.unstubAllEnvs() })

async function fixture(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'azure-sign-')))
  t.onTestFinished(() => rm(root, { recursive: true, force: true }))
  const run = createPackagingRun(join(root, 'records'), {})
  const signTool = join(root, 'SDK tools/signtool.exe')
  const dlib = join(root, 'Client tools/Azure.CodeSigning.Dlib.dll')
  for (const file of [signTool, dlib, join(root, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe')]) {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, 'inert')
  }
  await writeFile(join(root, '.env.windows'), settings)
  const environment = loadDesktopPackageEnvironment('win32', {
    DSH_DESKTOP_PACKAGING_RUN_DIR: run.directory, SystemRoot: root,
    DSH_DESKTOP_WINDOWS_SIGNING_PROVIDER: 'safenet', DSH_DESKTOP_WINDOWS_TOKEN_PIN: 'ambient-pin',
    DSH_DESKTOP_WINDOWS_AZURE_DLIB: 'ambient.dll',
  }, root)
  const state = { leaf: 'A', name: 'Test Publisher', profile: '1.2.3.4', timestamped: true, status: 'Valid' }
  function observation() {
    return {
      status: state.status, timestamped: state.timestamped, thumbprint: state.leaf.repeat(40),
      certificate: Buffer.from(`${state.leaf}:${state.name}:${state.profile}`).toString('base64'),
    }
  }
  execute.mockImplementation(async (command, args, { env }) => {
    if (command === 'pwsh') {
      const signed = (await readFile(env.DSH_RUNTIME_VERIFY_FILE!, 'utf8')).endsWith('signed')
      return { stdout: JSON.stringify(signed ? observation() : { status: 'NotSigned', timestamped: false, thumbprint: null }), stderr: '' }
    }
    if (command !== signTool) throw new Error('Unexpected signing command')
    if (args[0] === 'sign') await appendFile(args.at(-1)!, 'signed')
    else if (args[0] !== 'verify') throw new Error('Unexpected SignTool operation')
    return output
  })
  const inspectIdentity = vi.fn(async () => 'matched' as const)
  const preflight = () => preflightWindowsSigning({
    environment, runDirectory: run.directory, inspectIdentity, stateDirectory: join(root, 'state'),
    compile: async (_compiler, _source, file) => writeFile(file, 'probe'),
  })
  return { root, run, environment, signTool, dlib, state, observation, preflight, inspectIdentity }
}

it('checks file-owned Azure tools without a certificate, login or signing request', async (t) => {
  const f = await fixture(t)
  expect(f.environment).toMatchObject({ DSH_DESKTOP_WINDOWS_SIGNTOOL: f.signTool, DSH_DESKTOP_WINDOWS_AZURE_DLIB: f.dlib })
  function check(overrides: NodeJS.ProcessEnv = {}) {
    validateDesktopPackageEnvironment({
      ...f.environment, DSH_DESKTOP_WINDOWS_SIGNATURE_CACHE_DIR: 'C:\\private', ...overrides,
    }, target)
  }
  expect(() => { check() }).not.toThrow()
  expect(() => { check({ DSH_DESKTOP_WINDOWS_SIGNING_PROVIDER: 'other' }) }).toThrow('safenet or azure')
  expect(() => { check({ DSH_DESKTOP_WINDOWS_SIGNING_PROVIDER: 'safenet' }) }).toThrow('AZURE_DLIB')
  expect(() => { check({ DSH_DESKTOP_WINDOWS_SIGNTOOL: '' }) }).toThrow('SIGNTOOL')
  expect(() => { check({ DSH_DESKTOP_WINDOWS_AZURE_DLIB: f.signTool }) }).toThrow('AZURE_DLIB')
  expect(() => { check({ DSH_DESKTOP_WINDOWS_TOKEN_PIN: 'credential-sentinel' }) }).toThrow('empty SafeNet')
  expect(() => createWindowsReleaseSigning(f.environment)).toThrow()
  for (const mode of [{ unsigned: true }, { prepareOnly: true }]) {
    const loaded = loadDesktopPackageEnvironment('win32', {}, f.root, mode)
    expect(loaded).not.toHaveProperty('DSH_DESKTOP_WINDOWS_SIGNING_PROVIDER')
    expect(loaded).not.toHaveProperty('DSH_DESKTOP_WINDOWS_AZURE_DLIB')
  }
  await rm(f.dlib)
  expect(() => { check() }).toThrow('AZURE_DLIB')
  validateDesktopPackageEnvironment(f.environment, target, { unsigned: true })
  validateDesktopPackageEnvironment(f.environment, target, { prepareOnly: true })
  const unsigned = createElectronBuilderConfig({ ...f.environment, DSH_DESKTOP_UNSIGNED: '1' }, 'win32', 'x64')
  expect(unsigned.win.signtoolOptions.sign).toBeUndefined()
  expect(unsigned.publish).toBeNull()
  expect(execute).not.toHaveBeenCalled()
})

it('loads the same provider from machine secrets only for signed stages', async (t) => {
  const { root } = await fixture(t)
  const preset = { DSH_PACKAGING_CONFIG_DIR: root, DSH_PACKAGING_PRESET: 'production' }
  await mkdir(join(root, 'secrets'))
  await mkdir(join(root, 'presets'))
  const path = join(root, 'presets/production.env')
  await writeFile(path, 'DSH_DESKTOP_AUTO_UPDATE_ENV=production\n')
  await writeFile(join(root, 'secrets/windows-signing.env'), settings)
  expect(loadDesktopPackageEnvironment('win32', preset, root)).toMatchObject({
    DSH_DESKTOP_WINDOWS_SIGNING_PROVIDER: 'azure',
    DSH_DESKTOP_WINDOWS_AZURE_DLIB: join(root, 'secrets/Client tools/Azure.CodeSigning.Dlib.dll'),
  })
  for (const mode of [{ unsigned: true }, { prepareOnly: true }]) {
    expect(loadDesktopPackageEnvironment('win32', preset, root, mode)).not.toHaveProperty('DSH_DESKTOP_WINDOWS_AZURE_DLIB')
  }
  await appendFile(path, 'DSH_DESKTOP_WINDOWS_SIGNING_PROVIDER=azure\n')
  expect(() => loadDesktopPackageEnvironment('win32', preset, root)).toThrow('unsupported setting')
})

it('does not accept a missing publisher or let an Azure probe touch a SafeNet hold', async (t) => {
  const f = await fixture(t)
  const hold = join(f.root, 'state/attempt.json')
  await mkdir(dirname(hold))
  await writeFile(hold, 'retained')
  f.state.name = ''
  await expect(f.preflight()).rejects.toThrow('matching publisher')
  expect(f.inspectIdentity).not.toHaveBeenCalled()
  expect(await readFile(hold, 'utf8')).toBe('retained')
  expect(() => createWindowsReleaseSigning(f.environment)).toThrow()
  expect(await readFile(join(f.run.directory, 'events.jsonl'), 'utf8')).not.toContain('signing-preflight-success')
})

it('binds the signed stable feed and installer hooks to the verified probe through leaf renewal', async (t) => {
  const f = await fixture(t)
  vi.stubEnv('DSH_DESKTOP_WINDOWS_TOKEN_PIN', 'credential-sentinel')
  vi.stubEnv('AZURE_CLIENT_SECRET', 'credential-sentinel')
  await f.preflight()
  expect(f.inspectIdentity).not.toHaveBeenCalled()
  const config = createElectronBuilderConfig(f.environment, 'win32', 'x64')
  expect(config.publish).toEqual([{ provider: 'generic', url: 'https://desktop.copera.io/copera-code/win-x64/', channel: 'stable' }])
  expect(config.extraMetadata.dshDesktopUpdates).toBe('on')
  expect(config.win.forceCodeSigning).toBe(true)
  expect(config.win.signtoolOptions.publisherName).toBe(publisher)
  const sign = config.win.signtoolOptions.sign!
  expect(installWindowsNsisBootstrapSigner).toHaveBeenCalledWith({ sign })
  f.state.leaf = 'B'
  for (const filename of ['Copera Code.exe', 'window-frame.dll', 'elevate.exe', 'uninstaller.exe', 'setup.exe']) {
    const path = join(f.root, filename)
    await writeFile(path, filename)
    await sign(task(path))
    expect(await readFile(path, 'utf8')).toBe(filename + 'signed')
  }
  const installer = { file: join(f.root, 'setup.exe') }
  await config.artifactBuildCompleted(installer)
  f.state.timestamped = false
  await expect(config.artifactBuildCompleted(installer)).rejects.toThrow('installer signature verification failed')
  const calls = execute.mock.calls.filter(([command]) => command === f.signTool)
  expect(calls.map(([, args]) => args[0])).toEqual(Array.from({ length: 6 }, () => ['sign', 'verify']).flat())
  for (const [, args, { env }] of calls) {
    expect(env).not.toHaveProperty('DSH_DESKTOP_WINDOWS_TOKEN_PIN')
    expect(env).not.toHaveProperty('AZURE_CLIENT_SECRET')
    if (args[0] === 'sign') {
      expect(args.slice(0, -1)).toEqual(['sign', '/fd', 'SHA256', '/tr', 'http://timestamp.acs.microsoft.com',
        '/td', 'SHA256', '/dlib', f.dlib, '/dmdf', expect.stringMatching(/azure-signing\.json$/u)])
      expect(basename(args.at(-1)!)).toMatch(/^raw\.(exe|dll)$/u)
    } else expect(args.slice(0, -1)).toEqual(['verify', '/pa', '/all', '/tw'])
  }
  const metadata = JSON.parse(await readFile(calls[0]![1].at(-2)!, 'utf8')) as { ExcludeCredentials: string[] }
  expect(metadata).toMatchObject({ Endpoint: 'https://eus.codesigning.azure.net/', CodeSigningAccountName: 'copera', CertificateProfileName: 'copera-public' })
  expect(metadata.ExcludeCredentials).toContain('EnvironmentCredential')
  expect(metadata.ExcludeCredentials).not.toContain('AzureCliCredential')
})

it('accepts electron-builder’s NSIS feed and rejects a substituted publisher or missing helper', async (t) => {
  const f = await fixture(t)
  await f.preflight()
  const config = createElectronBuilderConfig(f.environment, 'win32', 'x64')
  const appOutDir = join(f.root, 'win-unpacked')
  const info = new Packager({ projectDir: f.root })
  Object.defineProperties(info, {
    config: { value: config }, framework: { value: { name: 'electron' } },
    metadata: { value: { ...config.extraMetadata, description: 'Fixture', version: '1.0.0' } },
  })
  const packager = new WinPackager(info)
  const context: AfterPackContext = { packager, appOutDir, outDir: f.root, arch: Arch.x64,
    targets: [new NoOpTarget('nsis')], electronPlatformName: 'win32' }
  const feed = await getAppUpdatePublishConfiguration(packager, null, Arch.x64, false)
  expect(feed).toMatchObject({ publisherName: [publisher], channel: 'stable', url: 'https://desktop.copera.io/copera-code/win-x64/' })
  const resources = join(appOutDir, 'resources')
  const helper = join(resources, 'app.asar.unpacked/dsh/node_modules/@deepseek-ai/dsh-cua-windows/native/bin/win-x64/dsh-cua-windows.exe')
  await mkdir(dirname(helper), { recursive: true })
  const pe = Buffer.alloc(128)
  pe.write('MZ')
  pe.writeUInt32LE(64, 60)
  pe.write('PE', 64)
  pe.write('signed', 122)
  await writeFile(join(appOutDir, 'Copera Code.exe'), pe)
  await writeFile(helper, pe)
  const yaml = join(resources, 'app-update.yml')
  await writeFile(yaml, dump(feed))
  await config.afterSign(context)
  await writeFile(yaml, dump({ ...feed, publisherName: ['Other'] }))
  await expect(config.afterSign(context)).rejects.toThrow('app-update.yml')
  await rm(helper)
  await expect(config.afterSign(context)).rejects.toThrow('missing required release executable')
})

it.for(['sign', 'verify', 'timestamp', 'trust', 'publisher', 'profile'] as const)(
  'stops after the first Azure %s failure, retains evidence and never publishes partial bytes', async (failure, t) => {
    const f = await fixture(t)
    await f.preflight()
    const { sign } = createWindowsReleaseSigning(f.environment)
    const path = join(f.root, 'setup.exe')
    await writeFile(path, 'original')
    execute.mockClear()
    if (failure === 'sign' || failure === 'verify') {
      if (failure === 'verify') execute.mockResolvedValueOnce(output)
      execute.mockRejectedValueOnce(Object.assign(new Error('credential-sentinel'), { code: 2, stderr: 'credential-sentinel' }))
    } else if (failure === 'timestamp') f.state.timestamped = false
    else if (failure === 'trust') f.state.status = 'HashMismatch'
    else if (failure === 'publisher') f.state.name = 'Other'
    else f.state.profile = '1.2.3.5'
    const results = await Promise.allSettled([sign(task(path)), sign(task(path))])
    for (const result of results) {
      expect(result.status).toBe('rejected')
      if (result.status === 'rejected') {
        expect(String(result.reason)).toContain('Azure Artifact Signing')
        expect(String(result.reason)).not.toContain('credential-sentinel')
      }
    }
    expect(execute.mock.calls.filter(([, args]) => args[0] === 'sign')).toHaveLength(1)
    expect(await readFile(path, 'utf8')).toBe('original')
    expect(await readFile(join(f.run.directory, 'fatal.json'), 'utf8')).toContain('signature-completion-failed')
    expect(await readFile(join(f.run.directory, 'events.jsonl'), 'utf8')).toContain('signature-failure-evidence')
  },
)

it('signs the primary runtime, .NET helper and native dependencies before smoke and checks restored identities', async (t) => {
  const f = await fixture(t)
  await f.preflight()
  const signing = createWindowsReleaseSigning(f.environment)
  const primary = join(f.root, 'primary')
  const dsh = join(f.root, 'dsh')
  const helper = join(dsh, 'node_modules/@deepseek-ai/dsh-cua-windows/native/bin/win-x64/dsh-cua-windows.exe')
  const pe = Buffer.alloc(128)
  pe.write('MZ')
  pe.writeUInt32LE(64, 60)
  pe.write('PE', 64)
  for (const file of [join(primary, 'node.exe'), helper, join(dsh, 'library.dll'), join(dsh, 'binding.node')]) {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, Buffer.concat([pe, Buffer.from(basename(file))]))
  }
  runtimeFixture(dsh)
  const inspect = (path: string) => inspectWindowsRuntimeSignature(path)
  const cache = createCachedSigner({ ...signing.identity, root: join(f.root, 'cache'),
    identity: await signatureCacheIdentity(signing.cacheInputs), sign: signing.sign, inspect, record: () => {} })
  const options = { ...signing.identity, sign: cache, inspect, record: () => {},
    cache: { restore: cache.restore.bind(cache), concurrency: 2 } }
  await signWindowsPrimaryRuntime(primary, { ...options, smoke: () => { expect(cache.summary().signingCalls).toBe(1) } })
  const release = { ...options, releaseFiles: [helper] }
  await signWindowsDesktopRuntime(dsh, '1.0.0', { ...release, smoke: async () => {
    expect((await readFile(helper, 'utf8')).endsWith('signed')).toBe(true)
  } })
  expect(cache.summary().signingCalls).toBe(4)
  await signWindowsCode(dsh, release)
  await expect(signWindowsCode(dsh, { ...options, releaseFiles: [join(dsh, 'missing.exe')] })).rejects.toThrow('missing required release')
  f.state.name = 'Other'
  const smoke = vi.fn(async () => {})
  await expect(signWindowsDesktopRuntime(dsh, '1.0.0', { ...release, smoke })).rejects.toThrow('expected the timestamped release signature')
  expect(smoke).not.toHaveBeenCalled()
  f.state.name = 'Test Publisher'
  const copy = join(f.root, 'node.exe')
  const original = Buffer.concat([pe, Buffer.from('node.exe')])
  await writeFile(copy, original)
  f.state.leaf = 'B'
  expect(await cache.restore(task(copy))).toBe(true)
  expect(parseSignatureRows(JSON.stringify({ path: copy, ...f.observation() }), '', [copy])).toMatchObject([signing.identity])
  await writeFile(copy, original)
  f.state.name = 'Other'
  await expect(cache.restore(task(copy))).rejects.toThrow('invalid cached signature')
  expect(await readFile(copy)).toEqual(original)
})
