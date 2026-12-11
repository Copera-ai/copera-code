/**
 * Copera CLI plugin: registers the `copera` executable and its token with `ctx.cliAccounts`, which tells the model the
 * CLI's absolute path and shows the connection on the Plugins page, and lists the packaged `copera` skill. The token
 * lives in the CLI's own configuration, which the user's terminal shares.
 * @module @deepseek-ai/dsh-copera-cli
 */

import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-cli-account'
import type {} from '@deepseek-ai/dsh-skill'
import { performWith } from './account.ts'
import { PROGRAM, resolveCliExecutable } from './cli.ts'
import { dictionaries, type CoperaTextKey } from './locales.ts'
import { COPERA_CLI_PACKAGE, copy, operations, presentWith } from './presentation.ts'
import { CoperaSkillProvider } from './skills.ts'
import type { CoperaAccountState, CoperaCommand, CoperaOperationKind, CoperaPhase } from './types.ts'

/** Plugin name. */
export const name = 'copera-cli'

/** Services the CLI's account and its skill register with. */
export const inject = ['cliAccounts', 'skills']

const ENTRY = fileURLToPath(new URL('../skills/copera/SKILL.md', import.meta.url))

/** Where the CLI is and where its tokens are created. */
export interface Config {
  /** Absolute directory holding the `copera` executable; when absent, the first `copera` on the Host `PATH`. */
  binDir?: string
  /** HTTPS page where the person creates a token for the CLI. */
  tokenPage: string
}

/** Validates the plugin options into a {@link Config}; `tokenPage` defaults to Copera's token page. */
export const Config: z<Partial<Config>, Config> = z.object({
  binDir: z.string().min(1),
  tokenPage: z.string().pattern(/^https:\/\/[^/?#@]+\//u).default('https://app.copera.ai/oauth/cli'),
})

/**
 * Register the CLI with its account, and the skill.
 * @param ctx - Context carrying the CLI account Service and the skill registry.
 * @param config - CLI location and token page.
 * @throws when no executable `copera` is found, or the packaged entry skill has no name or description.
 */
export function apply(ctx: Context, config: Config): void {
  const executable = resolveCliExecutable(config.binDir, process.env.PATH, process.platform)
  ctx.cliAccounts.register<CoperaAccountState, CoperaOperationKind, CoperaPhase, CoperaCommand, CoperaTextKey>({
    name,
    packageName: COPERA_CLI_PACKAGE,
    cli: { product: 'Copera', program: PROGRAM, executable },
    account: { state: 'unchecked' },
    check: 'check',
    cancellable: ['authorizing'],
    authorizationHosts: [new URL(config.tokenPage).hostname],
    perform: performWith(config.tokenPage),
    dictionaries,
    operations,
    copy,
    present: presentWith(executable),
  })
  ctx.skills.registerProvider(() => new CoperaSkillProvider(ENTRY))
}
