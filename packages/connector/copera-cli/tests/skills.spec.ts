import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { CoperaSkillProvider } from '../src/skills.ts'

const SKILL_DIR = fileURLToPath(new URL('../skills/copera/', import.meta.url))

describe('CoperaSkillProvider', () => {
  let dir: string

  beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'dsh-copera-cli-skill-')) })
  afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

  it.each([
    ['no frontmatter', '# Copera\n', 'has no YAML frontmatter'],
    ['an invalid name', '---\nname: Copera CLI\ndescription: x\n---\nbody\n', 'needs a skill name and a description'],
    ['no description', '---\nname: copera\n---\nbody\n', 'needs a skill name and a description'],
  ])('rejects an entry with %s', async (_name, content, message) => {
    const entry = join(dir, 'SKILL.md')
    await writeFile(entry, content)
    expect(() => new CoperaSkillProvider(entry)).toThrow(message)
  })

  it('links only reference files that ship beside the entry', async () => {
    const entry = await readFile(join(SKILL_DIR, 'SKILL.md'), 'utf8')
    const linked = [...entry.matchAll(/\]\((references\/[^)]+)\)/gu)].map(match => match[1])
    expect(linked.sort()).toEqual((await readdir(join(SKILL_DIR, 'references'))).map(file => `references/${file}`).sort())
  })
})
