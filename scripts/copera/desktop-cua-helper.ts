/**
 * Signed Copera Code Desktop packages ship Computer Use, so their packaging requires the native helper to be staged in
 * the provider package before the runtime is packed: on macOS the notarized applications from `scripts/cua-helper`,
 * signed by the same Developer ID team as the app; on Windows the published helper, which packaging then signs with
 * the EV token like every other Windows executable of the runtime.
 */
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { cuaHelperSourceDigest } from '../cua-helper/build-inputs.ts'
import { verifyCuaHelperPayload } from '../cua-helper/payload.ts'

const REPOSITORY_ROOT = resolve(import.meta.dirname, '../..')

/** Commands that stage the signed, notarized macOS helper from the repository root. */
export const MACOS_CUA_HELPER_COMMANDS = [
  'rm -rf dist/cua-helper packages/experimental/cua-macos/native/bin packages/experimental/cua-macos/cua-helper.json && mkdir -p dist',
  'pnpm exec tsx scripts/cua-helper/package.ts --out dist/cua-helper',
  'mkdir dist/cua-helper/extracted && tar -xzf dist/cua-helper/cua-helper.tgz -C dist/cua-helper/extracted',
  'pnpm exec tsx scripts/cua-helper/stage.ts --from dist/cua-helper/extracted',
] as const

/** Command that publishes the Windows x64 helper into the provider package from the repository root. */
export const WINDOWS_CUA_HELPER_COMMAND = 'pnpm --dir packages/experimental/cua-windows run build:native:x64'

/**
 * Check that the Computer Use helper of a signed Desktop target is staged.
 * @param platform - Target platform of the Desktop package.
 * @param arch - Target architecture of the Desktop package.
 * @param teamId - Apple Team ID the app is signed with; required for macOS.
 * @param root - Repository root; defaults to this checkout.
 * @throws When the helper is missing, comes from other sources, or has another team; the message names the staging commands.
 */
export function verifyDesktopCuaHelper(
  platform: NodeJS.Platform, arch: string, teamId: string | undefined, root: string = REPOSITORY_ROOT,
): void {
  if (platform === 'darwin') {
    const packageRoot = join(root, 'packages/experimental/cua-macos')
    const commands = MACOS_CUA_HELPER_COMMANDS.map(command => `  ${command}`).join('\n')
    const steps = `Stage it from the repository root with the same .env.macos:\n${commands}`
    if (!existsSync(join(packageRoot, 'cua-helper.json'))) {
      throw new Error(`Copera Code Desktop: the signed Computer Use helper is not staged in packages/experimental/cua-macos. ${steps}`)
    }
    let manifest: ReturnType<typeof verifyCuaHelperPayload>
    try { manifest = verifyCuaHelperPayload(packageRoot, { sourceDigest: cuaHelperSourceDigest(root) }) }
    catch (error) {
      throw new Error(`Copera Code Desktop: the staged Computer Use helper is invalid or was built from other sources: ${(error as Error).message}. ${steps}`, { cause: error })
    }
    if (manifest.teamId !== teamId) {
      throw new Error(`Copera Code Desktop: the staged Computer Use helper is signed by team ${manifest.teamId}, the app by ${String(teamId)}. ${steps}`)
    }
    return
  }
  if (platform === 'win32') {
    const executable = join(root, 'packages/experimental/cua-windows/native/bin', `win-${arch}`, 'dsh-cua-windows.exe')
    if (!existsSync(executable)) {
      throw new Error(`Copera Code Desktop: the Computer Use helper ${executable} is missing. Publish it from the repository root with the .NET 10 SDK: ${WINDOWS_CUA_HELPER_COMMAND}`)
    }
  }
}
