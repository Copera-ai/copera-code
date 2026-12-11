/**
 * The pinned Copera CLI release that Copera Code ships, and its preparation for one packaging target: download the
 * release archive from Copera's CDN once into a cache, verify its SHA-256 against the pin, and extract the single
 * `copera` executable into an output directory. Desktop packaging prepares `runtime/copera-cli`, outside the asar,
 * and the main process points the Host's `copera-cli` plugin at it through `DSH_COPERA_CLI_DIR`.
 *
 * Development: `pnpm exec tsx scripts/copera/copera-cli.ts --out <dir>` prepares the build host's target; launch with
 * `DSH_COPERA_CLI_DIR=<dir>`, or put any `copera` on `PATH`.
 */

import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import extractZip from 'extract-zip'

/** The Copera CLI version Copera Code ships; the bundled `copera` skill is written against it. */
export const COPERA_CLI_VERSION = '0.21.0'

/** Copera's CDN for CLI releases; the same files are attached to the GitHub release `v<version>` of Copera-ai/copera-cli. */
export const COPERA_CLI_CDN = 'https://cli.copera.ai'

/** A packaging target Copera Code ships. */
export interface CoperaCliTarget {
  readonly platform: 'darwin' | 'win32'
  readonly arch: 'arm64' | 'x64'
}

/** One release archive and its published SHA-256 (the release's `checksums.txt`). */
export interface CoperaCliAsset {
  readonly file: string
  readonly sha256: string
}

/** The pinned archive of each target. */
export const COPERA_CLI_ASSETS: Readonly<Partial<Record<`${CoperaCliTarget['platform']}-${CoperaCliTarget['arch']}`, CoperaCliAsset>>> = {
  'darwin-arm64': { file: `copera-${COPERA_CLI_VERSION}-darwin-arm64.tar.gz`, sha256: 'bb187c9447548737ff64b695734ecc22ca50102b144e1cba05a84ac820b8c669' },
  'darwin-x64': { file: `copera-${COPERA_CLI_VERSION}-darwin-amd64.tar.gz`, sha256: '397cfee864a3439f39f4f4125159d35fcfa98733e69dc47f221041a821625baf' },
  'win32-x64': { file: `copera-${COPERA_CLI_VERSION}-windows-amd64.zip`, sha256: 'a694bcd4cf0f70ce2a021cc35c918137bbe160124bea686dff3afb18d0066541' },
}

/**
 * Name the pinned archive of a target.
 * @param target - the packaging target.
 * @returns the archive file name and its SHA-256.
 * @throws when Copera Code does not ship the target.
 */
export function coperaCliAsset(target: CoperaCliTarget): CoperaCliAsset {
  const asset = COPERA_CLI_ASSETS[`${target.platform}-${target.arch}`]
  if (asset === undefined) throw new Error(`copera cli: no pinned release for ${target.platform}-${target.arch}`)
  return asset
}

/**
 * Name the executable a target's archive holds.
 * @param target - the packaging target.
 * @returns `copera.exe` on Windows, otherwise `copera`.
 */
export function coperaCliExecutable(target: CoperaCliTarget): string {
  return target.platform === 'win32' ? 'copera.exe' : 'copera'
}

/** Where preparation reads and writes, and how it downloads. */
export interface PrepareCoperaCliOptions {
  /** Directory that receives only the executable; replaced on every run. */
  readonly output: string
  /** Download cache; an archive already there is reused when its SHA-256 matches the pin. */
  readonly cache: string
  /** Fetch one URL's bytes; defaults to the global `fetch`. */
  readonly download?: (url: string) => Promise<Uint8Array>
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`copera cli: GET ${url} answered ${String(response.status)}`)
  return new Uint8Array(await response.arrayBuffer())
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

/**
 * Prepare the `copera` executable of one target from its release archive.
 * @param target - the packaging target.
 * @param asset - the archive to fetch and the SHA-256 it must have; {@link coperaCliAsset} gives the pinned one.
 * @param options - output directory, download cache, and downloader.
 * @returns the absolute path of the extracted executable.
 * @throws when the download fails, its SHA-256 differs from the pin, or the archive holds no executable.
 */
export async function prepareCoperaCli(target: CoperaCliTarget, asset: CoperaCliAsset, options: PrepareCoperaCliOptions): Promise<string> {
  mkdirSync(options.cache, { recursive: true })
  const archive = join(options.cache, asset.file)
  if (!existsSync(archive) || sha256(readFileSync(archive)) !== asset.sha256) {
    const bytes = await (options.download ?? fetchBytes)(`${COPERA_CLI_CDN}/v${COPERA_CLI_VERSION}/${asset.file}`)
    const actual = sha256(bytes)
    if (actual !== asset.sha256) throw new Error(`copera cli: ${asset.file} has SHA-256 ${actual}, expected ${asset.sha256}`)
    writeFileSync(`${archive}.part`, bytes)
    renameSync(`${archive}.part`, archive)
  }
  const unpacked = mkdtempSync(join(options.cache, 'copera-cli-'))
  try {
    if (asset.file.endsWith('.zip')) await extractZip(archive, { dir: resolve(unpacked) })
    else execFileSync('tar', ['-xzf', archive, '-C', unpacked])
    const name = coperaCliExecutable(target)
    if (!existsSync(join(unpacked, name))) throw new Error(`copera cli: ${asset.file} holds no ${name}`)
    rmSync(options.output, { recursive: true, force: true })
    mkdirSync(options.output, { recursive: true })
    const executable = join(options.output, name)
    renameSync(join(unpacked, name), executable)
    chmodSync(executable, 0o755)
    return executable
  } finally {
    rmSync(unpacked, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { out: { type: 'string' }, cache: { type: 'string' } } })
  if (values.out === undefined) throw new Error('usage: tsx scripts/copera/copera-cli.ts --out <dir> [--cache <dir>]')
  const target = { platform: process.platform, arch: process.arch } as CoperaCliTarget
  const executable = await prepareCoperaCli(target, coperaCliAsset(target), { output: resolve(values.out), cache: resolve(values.cache ?? join(values.out, '..', '.copera-cli-cache')) })
  console.log(`copera cli: ${executable}`)
}
