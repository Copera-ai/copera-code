import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { executableFileName, resolveCliExecutable } from '../src/cli.ts'

describe('executableFileName', () => {
  it('names the Windows executable with its extension', () => {
    expect(executableFileName('win32')).toBe('copera.exe')
    expect(executableFileName('darwin')).toBe('copera')
  })
})

describe.skipIf(process.platform === 'win32')('resolveCliExecutable', () => {
  let root: string
  let first: string
  let second: string

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'dsh-copera-cli-path-'))
    first = join(root, 'first')
    second = join(root, 'second')
    await mkdir(first)
    await mkdir(second)
    await writeFile(join(first, 'copera'), '')
    await chmod(join(first, 'copera'), 0o644)
    await writeFile(join(second, 'copera'), '')
    await chmod(join(second, 'copera'), 0o755)
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('uses the configured directory', () => {
    expect(resolveCliExecutable(second, undefined, 'darwin')).toBe(join(second, 'copera'))
  })

  it('fails when the configured directory holds no executable copera', () => {
    expect(() => resolveCliExecutable(first, [second].join(delimiter), 'darwin')).toThrow(`${join(first, 'copera')} is not executable`)
  })

  it('takes the first executable copera from absolute PATH entries', () => {
    expect(resolveCliExecutable(undefined, ['relative/bin', first, second].join(delimiter), 'darwin')).toBe(join(second, 'copera'))
  })

  it.each([undefined, '', 'relative/bin'])('fails when PATH %j has no copera', (searchPath) => {
    expect(() => resolveCliExecutable(undefined, searchPath, 'darwin')).toThrow('no copera on PATH')
  })
})
