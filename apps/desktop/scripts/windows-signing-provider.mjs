/** COPERA: use the same file-owned provider for preflight, both runtimes and every electron-builder signing hook. */
import { execFile } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'
import { recordPackagingEvent } from './packaging-run.mjs'
import { inspectWindowsRuntimeSignature } from './windows-runtime-signature.mjs'
import { matchesWindowsSignature } from './windows-signature-identity.mjs'
import {
  createWindowsTokenSigner, repairDanglingAuthenticodeDirectory, resolveSignTool, resolveWindowsUpdatePublisher,
  scrubWindowsSigningEnvironment, serialWindowsSigner,
} from './windows-sign.mjs'
import { completeWindowsSignature } from './windows-timestamp.mjs'

/** Only these file-owned signing inputs may enter a supervised signing stage. */
export const WINDOWS_SIGNING_FIELDS = [
  'DSH_DESKTOP_WINDOWS_SIGNING_PROVIDER', 'DSH_DESKTOP_WINDOWS_SIGNTOOL', 'DSH_DESKTOP_WINDOWS_AZURE_DLIB',
  'DSH_DESKTOP_WINDOWS_CER_FILE', 'DSH_DESKTOP_WINDOWS_KEY_CONTAINER', 'DSH_DESKTOP_WINDOWS_TOKEN_PIN',
]
const AZURE_METADATA = join(import.meta.dirname, '../config/windows-packaging/azure-signing.json')
const execute = promisify(execFile)

/**
 * Validate the local signing tools without authenticating or contacting a signing service.
 * @param {NodeJS.ProcessEnv} environment File-owned Windows settings.
 * @param {object} options Supervised run, SafeNet interlock and copy preservation settings.
 * @returns {import('./windows-signing-provider.mjs').WindowsSigningProvider} Validated provider.
 */
export function resolveWindowsSigningProvider(environment, options = {}) {
  const provider = environment.DSH_DESKTOP_WINDOWS_SIGNING_PROVIDER ?? 'safenet'
  const certificateFile = environment.DSH_DESKTOP_WINDOWS_CER_FILE
  const keyContainer = environment.DSH_DESKTOP_WINDOWS_KEY_CONTAINER
  const tokenPin = environment.DSH_DESKTOP_WINDOWS_TOKEN_PIN
  const signTool = environment.DSH_DESKTOP_WINDOWS_SIGNTOOL
  const dlib = environment.DSH_DESKTOP_WINDOWS_AZURE_DLIB
  if (provider === 'safenet') {
    if (dlib) throw new Error('DSH_DESKTOP_WINDOWS_AZURE_DLIB requires DSH_DESKTOP_WINDOWS_SIGNING_PROVIDER=azure')
    const sign = createWindowsTokenSigner({ certificateFile, signTool, keyContainer, tokenPin, ...options })
    return { provider, signTool, certificateFile, sign }
  }
  if (provider !== 'azure') throw new Error('DSH_DESKTOP_WINDOWS_SIGNING_PROVIDER must be safenet or azure')
  if (certificateFile || keyContainer || tokenPin) {
    throw new Error('Azure Artifact Signing requires empty SafeNet certificate, key container and PIN settings')
  }
  if (!dlib || basename(dlib).toLowerCase() !== 'azure.codesigning.dlib.dll' || !statSync(dlib, { throwIfNoEntry: false })?.isFile()) {
    throw new Error('DSH_DESKTOP_WINDOWS_AZURE_DLIB must identify the installed Azure.CodeSigning.Dlib.dll')
  }
  if (!statSync(AZURE_METADATA, { throwIfNoEntry: false })?.isFile()) throw new Error('Missing Copera Azure signing metadata')
  return { provider, signTool: resolveSignTool(signTool), dlib: realpathSync(dlib), metadata: AZURE_METADATA }
}

async function azureSignTool(signTool, args) {
  try {
    await execute(signTool, args, { env: scrubWindowsSigningEnvironment(process.env), windowsHide: true, timeout: 60_000 })
  } catch (error) {
    // Dlib diagnostics can contain authentication details. Never attach process output or command arguments.
    const status = typeof error.code === 'number' ? ` (exit ${error.code})` : ''
    throw new Error(`Azure Artifact Signing: SignTool ${args[0]} failed${status}. Check az login, profile access, client tools and timestamp service.`)
  }
}

/**
 * Sign a single preflight probe or require the verified probe identity for all subsequent files.
 * @param {import('./windows-signing-provider.mjs').AzureSigningProvider} provider Local SignTool and CLI-only profile.
 * @param {object} options Supervision, copy preservation and the probe or release identity.
 * @returns {ReturnType<typeof createWindowsTokenSigner>} Serialized fail-stop signing hook.
 */
export function createWindowsAzureSigner(provider, options) {
  return serialWindowsSigner(options, async ({ path }, runDirectory) => {
    if (!isAbsolute(runDirectory) || !existsSync(join(runDirectory, 'run.json')) || existsSync(join(runDirectory, 'fatal.json'))) {
      throw new Error('Azure Artifact Signing requires an active supervised packaging run')
    }
    if (options.probe && path !== join(runDirectory, 'signing-preflight', 'probe.exe')) {
      throw new Error('Azure signing preflight may sign only its private probe')
    }
    const record = event => recordPackagingEvent(runDirectory, event)
    await completeWindowsSignature(path, {
      evidenceDirectory: runDirectory, record,
      signAndTimestamp: async file => {
        await repairDanglingAuthenticodeDirectory(file)
        record({ type: 'azure-signature-start', path })
        await azureSignTool(provider.signTool, [
          'sign', '/fd', 'SHA256', '/tr', 'http://timestamp.acs.microsoft.com', '/td', 'SHA256',
          '/dlib', provider.dlib, '/dmdf', provider.metadata, file,
        ])
      },
      verify: async file => {
        await azureSignTool(provider.signTool, ['verify', '/pa', '/all', '/tw', file])
        const signature = await inspectWindowsRuntimeSignature(file)
        const signer = options.probe ? signature.signer : options.signer
        if (!signer || !matchesWindowsSignature(signature, { signer })) {
          throw new Error(`Azure Artifact Signing requires a valid timestamp and matching publisher and profile: ${path}`)
        }
      },
    })
  })
}

/**
 * Bind the release to the verified run-local Azure identity or configured SafeNet leaf.
 * @param {NodeJS.ProcessEnv} environment Supervised signing environment.
 * @param {(path: string) => Promise<boolean>} [preserveSignature] Check copies of previously verified runtimes.
 * @returns {import('./windows-signing-provider.mjs').WindowsReleaseSigning} Signer, updater publisher and cache inputs.
 */
export function createWindowsReleaseSigning(environment, preserveSignature) {
  const runDirectory = environment.DSH_DESKTOP_PACKAGING_RUN_DIR
  const provider = resolveWindowsSigningProvider(environment, { runDirectory, preserveSignature })
  if (provider.provider === 'safenet') {
    return {
      sign: provider.sign,
      publisherName: resolveWindowsUpdatePublisher(provider.certificateFile),
      get identity() {
        return { thumbprint: new X509Certificate(readFileSync(provider.certificateFile)).fingerprint.replaceAll(':', '') }
      },
      cacheInputs: [provider.certificateFile, provider.signTool, join(import.meta.dirname, 'windows-sign.cmd')],
    }
  }
  if (!runDirectory) throw new Error('Azure Artifact Signing requires a supervised signing preflight')
  const identityFile = join(runDirectory, 'signing-preflight', 'azure-identity.json')
  const signer = JSON.parse(readFileSync(identityFile, 'utf8'))
  if (typeof signer?.publisher !== 'string' || !/^CN=[^,]+,O=[^,]+,C=[^,]+$/u.test(signer.publisher)
    || typeof signer.usages !== 'string' || !signer.usages.split(',').includes('1.3.6.1.5.5.7.3.3')) {
    throw new Error('Invalid Azure signing preflight identity')
  }
  return {
    sign: createWindowsAzureSigner(provider, { runDirectory, preserveSignature, signer }),
    identity: { signer }, publisherName: signer.publisher,
    cacheInputs: [identityFile, provider.signTool, provider.dlib, provider.metadata, import.meta.filename],
  }
}
