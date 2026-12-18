/** Read file-owned packaging settings without loading packaging dependencies. */

/**
 * Strip surrounding whitespace, byte-order marks and zero-width spaces from parsed names only.
 * Reject conflicting spellings without exposing values in diagnostics.
 * @param path - Selected file; relative file settings resolve beside it.
 * @param accepts - Whether this file may declare a setting.
 * @returns Validated file settings.
 */
export function readDesktopPackageSettings(path: string, accepts: (name: string) => boolean): Record<string, string>
