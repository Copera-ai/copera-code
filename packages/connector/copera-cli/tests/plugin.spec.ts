import { readFile, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import { renderSkillContent } from '@deepseek-ai/dsh-skill'
import { renderContextSections } from '@deepseek-ai/dsh-system-prompt'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cliPathContextText } from '@deepseek-ai/dsh-cli-account/src/context.ts'
import { executableFileName } from '../src/cli.ts'
import * as CoperaCli from '../src/index.ts'
import { COPERA_CLI_PACKAGE } from '../src/presentation.ts'
import { createHost, type CoperaHost, type ScriptedSubprocess } from './harness.ts'

const ENTRY = fileURLToPath(new URL('../skills/copera/SKILL.md', import.meta.url))

describe('Config', () => {
  it('takes an optional CLI directory and an HTTPS token page', () => {
    expect(CoperaCli.Config({})).toEqual({ tokenPage: 'https://app.copera.ai/oauth/cli' })
    expect(CoperaCli.Config({ binDir: '/opt/copera', tokenPage: 'https://sandbox.copera.ai/oauth/cli' }))
      .toEqual({ binDir: '/opt/copera', tokenPage: 'https://sandbox.copera.ai/oauth/cli' })
    expect(() => CoperaCli.Config({ binDir: '' })).toThrow()
    expect(() => CoperaCli.Config({ tokenPage: 'http://app.copera.ai/oauth/cli' })).toThrow()
  })
})

describe('Copera CLI plugin', () => {
  let host: CoperaHost
  let ctx: Context
  let subprocess: ScriptedSubprocess
  let binDir: string

  beforeEach(async () => {
    host = await createHost()
    ;({ ctx, subprocess, binDir } = host)
  })

  afterEach(async () => {
    await ctx.fiber.dispose()
    await rm(binDir, { recursive: true, force: true })
  })

  const runtimeContext = async () => renderContextSections(await ctx.systemPrompt.assemble())

  it('lists the packaged copera skill with its reference directory and loads it without running the CLI', async () => {
    await ctx.plugin(CoperaCli, { binDir })

    expect(await ctx.skills.list()).toEqual([{
      path: ENTRY,
      name: 'copera',
      description: expect.stringContaining('Load it before any Copera task') as string,
      invocation: { modelInvocable: true, userInvocable: true },
      provider: 'copera-cli',
      source: 'bundled',
      resourceBase: { kind: 'directory', path: dirname(ENTRY) },
    }])
    const loaded = await ctx.skills.get('copera')
    const file = await readFile(ENTRY, 'utf8')
    expect(loaded?.content).toBe(file.slice(file.indexOf('\n---\n', 4) + '\n---\n'.length).trim())
    expect(renderSkillContent(loaded!)).toContain(`Base directory for this skill: ${dirname(ENTRY)}`)
    expect(subprocess.processes).toEqual([])
  })

  it('tells the model the CLI path and withdraws it, the skill, and the account on disposal', async () => {
    const fiber = await ctx.plugin(CoperaCli, { binDir })
    expect(await runtimeContext()).toEqual([{
      name: 'copera-cli:cli',
      text: cliPathContextText({ product: 'Copera', program: 'copera', executable: join(binDir, executableFileName(process.platform)) }, process.platform),
    }])
    expect(host.pages).toHaveLength(1)
    expect(host.pages[0]).toMatchObject({ key: COPERA_CLI_PACKAGE, packageName: COPERA_CLI_PACKAGE })

    await fiber.dispose()

    expect(await runtimeContext()).toEqual([])
    expect(await ctx.skills.list()).toEqual([])
    expect(host.withdrawn).toBe(1)
  })
})
