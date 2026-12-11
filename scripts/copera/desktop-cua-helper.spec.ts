import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { MACOS_CUA_HELPER_COMMANDS, WINDOWS_CUA_HELPER_COMMAND, verifyDesktopCuaHelper } from './desktop-cua-helper.ts'

function temporaryRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'copera-cua-helper-'))
  onTestFinished(() => { rmSync(root, { recursive: true, force: true }) })
  return root
}

it('refuses a signed macOS package without a staged helper and names the staging commands', () => {
  const root = temporaryRoot()
  expect(() => { verifyDesktopCuaHelper('darwin', 'arm64', 'ABCDE12345', root) }).toThrow(/not staged/u)
  try { verifyDesktopCuaHelper('darwin', 'arm64', 'ABCDE12345', root) }
  catch (error) {
    for (const command of MACOS_CUA_HELPER_COMMANDS) expect((error as Error).message).toContain(command)
  }
})

it('refuses a staged macOS helper that fails payload verification', () => {
  const root = temporaryRoot()
  mkdirSync(join(root, 'packages/experimental/cua-macos'), { recursive: true })
  writeFileSync(join(root, 'packages/experimental/cua-macos/cua-helper.json'), '{}\n')
  expect(() => { verifyDesktopCuaHelper('darwin', 'arm64', 'ABCDE12345', root) }).toThrow(/invalid or was built from other sources/u)
})

it('requires the published Windows helper of the target architecture', () => {
  const root = temporaryRoot()
  expect(() => { verifyDesktopCuaHelper('win32', 'x64', undefined, root) }).toThrow(WINDOWS_CUA_HELPER_COMMAND)
  const directory = join(root, 'packages/experimental/cua-windows/native/bin/win-x64')
  mkdirSync(directory, { recursive: true })
  writeFileSync(join(directory, 'dsh-cua-windows.exe'), '')
  expect(() => { verifyDesktopCuaHelper('win32', 'x64', undefined, root) }).not.toThrow()
})
