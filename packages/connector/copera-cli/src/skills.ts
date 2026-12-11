/** The packaged `copera` skill: an entry file and the reference files beside it, listed without running the CLI. */

/* jscpd:ignore-start -- packaged CLI skills parse their entry's frontmatter and list it the way the Feishu plugin does. */
import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import z from 'zod'
import { BUNDLED_SKILL_RANK, isSkillName } from '@deepseek-ai/dsh-skill'
import type { SkillCandidate, SkillDefinition, SkillProvider } from '@deepseek-ai/dsh-skill'
import { parse as parseYaml } from 'yaml'

const Frontmatter = z.object({ name: z.string().refine(isSkillName), description: z.string().min(1) })
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u
/* jscpd:ignore-end */

/** Lists the packaged entry; the entry is read once, when the plugin loads, and its references resolve against its directory. */
export class CoperaSkillProvider implements SkillProvider {
  readonly name = 'copera-cli'
  private readonly candidate: SkillCandidate
  private readonly content: string

  /**
   * @param entry - absolute path of the packaged `SKILL.md`, whose frontmatter gives the skill's name and description.
   * @throws when the entry has no YAML frontmatter, or its frontmatter has no skill name or no description.
   */
  constructor(entry: string) {
    const raw = readFileSync(entry, 'utf8')
    const block = FRONTMATTER.exec(raw)
    if (block?.[1] === undefined) throw new Error(`copera-cli: ${entry} has no YAML frontmatter`)
    const fields = Frontmatter.safeParse(parseYaml(block[1]))
    if (!fields.success) throw new Error(`copera-cli: ${entry} needs a skill name and a description in its frontmatter`, { cause: fields.error })
    this.content = raw.slice(block[0].length).trim()
    this.candidate = {
      ...fields.data,
      path: entry,
      invocation: { modelInvocable: true, userInvocable: true },
      provider: this.name,
      source: 'bundled',
      rank: BUNDLED_SKILL_RANK,
      locator: entry,
      resourceBase: { kind: 'directory', path: dirname(entry) },
    }
  }

  /* jscpd:ignore-start -- the same list and get as the Feishu entry provider. */
  list(): Promise<SkillCandidate[]> {
    return Promise.resolve([this.candidate])
  }

  get(): Promise<SkillDefinition> {
    const { rank: _rank, locator: _locator, ...summary } = this.candidate
    return Promise.resolve({ ...summary, content: this.content })
  }
  /* jscpd:ignore-end */
}
