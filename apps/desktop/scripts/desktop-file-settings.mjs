/** Read file-owned packaging settings without loading packaging dependencies. */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { parseEnv } from 'node:util'

const FILE_SETTINGS = ['DSH_DESKTOP_WINDOWS_CER_FILE', 'DSH_DESKTOP_WINDOWS_SIGNTOOL', 'DSH_DESKTOP_WINDOWS_AZURE_DLIB', 'APPLE_API_KEY', 'APPLE_KEYCHAIN', 'CSC_LINK']

/**
 * Strip surrounding whitespace, byte-order marks and zero-width spaces from parsed names only.
 * Reject conflicting spellings without exposing values in diagnostics.
 * @param {string} path Selected file; relative file settings resolve beside it.
 * @param {(name: string) => boolean} accepts Whether this file may declare a setting.
 * @returns {Record<string, string>} Validated file settings.
 */
export function readDesktopPackageSettings(path, accepts) {
  let contents
  try {
    contents = readFileSync(path, 'utf8')
  }
  catch {
    throw new Error(`desktop package: cannot read ${path}; copy ${path}.example and fill in the local settings`)
  }
  let parsed
  try {
    parsed = parseEnv(contents.replace(/^\uFEFF/u, ''))
  }
  catch {
    // Parser diagnostics can contain credential-bearing input.
    throw new Error(`desktop package: invalid dotenv syntax in ${path}`)
  }
  const settings = new Map()
  for (const [rawName, value] of Object.entries(parsed)) {
    const name = rawName.replace(/^[\s\u200B]+|[\s\u200B]+$/gu, '')
    if (!/^[A-Za-z_]\w*$/u.test(name)) {
      throw new Error(`desktop package: invalid setting name in ${path}. Retype the name using ASCII letters, digits and underscores.`)
    }
    if (!accepts(name)) {
      throw new Error(`desktop package: unsupported setting ${name} in ${path}; use the platform template`)
    }
    if (settings.has(name)) throw new Error(`desktop package: duplicate setting ${name} in ${path}. Keep one spelling of this name.`)
    if (value.includes('\0')) throw new Error(`desktop package: ${name} cannot contain a NUL character`)
    settings.set(name, FILE_SETTINGS.includes(name) && value.trim() ? resolve(dirname(path), value.trim()) : value)
  }
  return Object.fromEntries(settings)
}
