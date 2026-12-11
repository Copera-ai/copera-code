/** A Host for Copera CLI plugin specs: scripted copera processes, a temporary bin directory, and a recording Plugins page registry. */

import { chmod, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import CliAccounts from '@deepseek-ai/dsh-cli-account'
import type { ConnectorAccountRegistration } from '@deepseek-ai/dsh-client-ui-connector-account/types'
import SkillRegistry from '@deepseek-ai/dsh-skill'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import { ScriptedSubprocess } from '../../cli-account/tests/harness.ts'
import { executableFileName } from '../src/cli.ts'
import type { CoperaState } from '../src/types.ts'

export { ScriptedProcess, ScriptedSubprocess, type CliReply } from '../../cli-account/tests/harness.ts'

/**
 * Create a temporary directory holding an executable `copera` placeholder, `copera.exe` on Windows.
 * @returns the absolute bin directory.
 */
export async function createBinDir(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-copera-cli-bin-'))
  await writeFile(join(directory, executableFileName(process.platform)), '')
  await chmod(join(directory, executableFileName(process.platform)), 0o755)
  return directory
}

/** What the Copera CLI plugin registers for the Plugins page. */
export type CoperaPage = ConnectorAccountRegistration<CoperaState>

/** The services the Copera CLI plugin runs on, before the plugin itself loads. */
export interface CoperaHost {
  readonly ctx: Context
  readonly subprocess: ScriptedSubprocess
  /** The `binDir` to load the plugin with. */
  readonly binDir: string
  /** Every account registered for the Plugins page, in order. */
  readonly pages: CoperaPage[]
  /** How many of those accounts were withdrawn. */
  withdrawn: number
}

/**
 * Start a Host with the skill registry, a scripted subprocess runtime, the system prompt, a Plugins page registry that
 * records registrations, and the CLI account Service with a 5-second command deadline.
 * @returns the Host; the caller loads the plugin with `binDir`, disposes `ctx.fiber`, and removes `binDir`.
 */
export async function createHost(): Promise<CoperaHost> {
  const ctx = new Context()
  await ctx.plugin(SkillRegistry)
  await ctx.plugin(ScriptedSubprocess)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  const host: CoperaHost = { ctx, subprocess: ctx.subprocess as ScriptedSubprocess, binDir: await createBinDir(), pages: [], withdrawn: 0 }
  ctx.provide('connectorAccounts', {
    register: (page: CoperaPage) => {
      host.pages.push(page)
      return () => { host.withdrawn += 1 }
    },
  })
  await ctx.plugin(CliAccounts, { commandTimeoutMs: 5_000 })
  return host
}
