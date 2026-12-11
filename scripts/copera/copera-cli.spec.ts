import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { COPERA_CLI_ASSETS, COPERA_CLI_VERSION, coperaCliAsset, coperaCliExecutable, prepareCoperaCli } from './copera-cli.ts'

describe('pinned Copera CLI release', () => {
  it('pins one archive per shipped target', () => {
    expect(coperaCliAsset({ platform: 'darwin', arch: 'arm64' }).file).toBe(`copera-${COPERA_CLI_VERSION}-darwin-arm64.tar.gz`)
    expect(coperaCliAsset({ platform: 'darwin', arch: 'x64' }).file).toBe(`copera-${COPERA_CLI_VERSION}-darwin-amd64.tar.gz`)
    expect(coperaCliAsset({ platform: 'win32', arch: 'x64' }).file).toBe(`copera-${COPERA_CLI_VERSION}-windows-amd64.zip`)
    for (const asset of Object.values(COPERA_CLI_ASSETS)) expect(asset?.sha256).toMatch(/^[0-9a-f]{64}$/u)
    expect(() => coperaCliAsset({ platform: 'win32', arch: 'arm64' })).toThrow('no pinned release for win32-arm64')
    expect(coperaCliExecutable({ platform: 'win32', arch: 'x64' })).toBe('copera.exe')
  })
})

describe.skipIf(process.platform === 'win32')('prepareCoperaCli', () => {
  const target = { platform: 'darwin', arch: 'arm64' } as const
  let root: string
  let archive: Uint8Array
  let asset: { file: string; sha256: string }
  let downloads: string[]

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'copera-cli-prepare-'))
    const source = join(root, 'source')
    mkdirSync(source)
    writeFileSync(join(source, 'copera'), '#!/bin/sh\n')
    writeFileSync(join(source, 'README.md'), 'readme\n')
    execFileSync('tar', ['-czf', join(root, 'fixture.tar.gz'), '-C', source, 'copera', 'README.md'])
    archive = readFileSync(join(root, 'fixture.tar.gz'))
    asset = { file: 'copera-test-darwin-arm64.tar.gz', sha256: createHash('sha256').update(archive).digest('hex') }
    downloads = []
  })

  afterEach(() => { rmSync(root, { recursive: true, force: true }) })

  const download = (bytes: Uint8Array) => (url: string) => {
    downloads.push(url)
    return Promise.resolve(bytes)
  }

  it('downloads once, verifies, and extracts only the executable into a fresh output directory', async () => {
    const output = join(root, 'out')
    mkdirSync(output)
    writeFileSync(join(output, 'stale'), '')
    const options = { output, cache: join(root, 'cache'), download: download(archive) }

    const executable = await prepareCoperaCli(target, asset, options)
    expect(executable).toBe(join(output, 'copera'))
    expect(statSync(executable).mode & 0o111).not.toBe(0)
    expect(existsSync(join(output, 'stale'))).toBe(false)
    expect(existsSync(join(output, 'README.md'))).toBe(false)
    expect(downloads).toEqual([`https://cli.copera.ai/v${COPERA_CLI_VERSION}/${asset.file}`])

    await prepareCoperaCli(target, asset, options)
    expect(downloads).toHaveLength(1)
  })

  it('rejects an archive whose SHA-256 differs from the pin and keeps nothing', async () => {
    const cache = join(root, 'cache')
    await expect(prepareCoperaCli(target, asset, { output: join(root, 'out'), cache, download: download(new Uint8Array([1, 2, 3])) }))
      .rejects.toThrow(`expected ${asset.sha256}`)
    expect(existsSync(join(cache, asset.file))).toBe(false)
  })

  it('rejects an archive without the executable', async () => {
    const source = join(root, 'empty')
    mkdirSync(source)
    writeFileSync(join(source, 'README.md'), 'readme\n')
    execFileSync('tar', ['-czf', join(root, 'empty.tar.gz'), '-C', source, 'README.md'])
    const empty = readFileSync(join(root, 'empty.tar.gz'))
    const emptyAsset = { file: 'empty.tar.gz', sha256: createHash('sha256').update(empty).digest('hex') }
    await expect(prepareCoperaCli(target, emptyAsset, { output: join(root, 'out'), cache: join(root, 'cache'), download: download(empty) }))
      .rejects.toThrow('holds no copera')
  })
})
