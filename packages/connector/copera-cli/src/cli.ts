/** Location of the `copera` executable: a configured directory, or the first match on the Host `PATH`. */

import { accessSync, constants } from 'node:fs'
import { delimiter, isAbsolute, join } from 'node:path'

/** The name the skill and the runtime context run the CLI by. */
export const PROGRAM = 'copera'

/**
 * Name the executable file as Copera's release archives ship it.
 * @param platform - the Host platform.
 * @returns `copera`, or `copera.exe` on Windows.
 */
export function executableFileName(platform: NodeJS.Platform): string {
  return platform === 'win32' ? `${PROGRAM}.exe` : PROGRAM
}

function executable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK)
  } catch (_missing: unknown) {
    // A missing or non-executable candidate means: try the next one.
    return false
  }
  return true
}

/**
 * Locate the executable.
 * @param binDir - absolute directory holding `copera`; when absent, the absolute directories of `searchPath` are tried in order.
 * @param searchPath - the Host `PATH` value.
 * @param platform - the Host platform.
 * @returns the absolute path of the executable `copera`, `copera.exe` on Windows.
 * @throws when `binDir` holds no executable, or when no `PATH` directory does.
 */
export function resolveCliExecutable(binDir: string | undefined, searchPath: string | undefined, platform: NodeJS.Platform): string {
  const file = executableFileName(platform)
  if (binDir !== undefined) {
    const program = join(binDir, file)
    if (!executable(program)) throw new Error(`copera-cli: ${program} is not executable; set binDir to the directory of the bundled copera binary`)
    return program
  }
  const found = (searchPath ?? '').split(delimiter).filter(isAbsolute).map(dir => join(dir, file)).find(executable)
  if (found === undefined) throw new Error(`copera-cli: no ${file} on PATH; install the Copera CLI (https://cli.copera.ai/install.sh) or set binDir`)
  return found
}
