/**
 * Check and connection of the token the `copera` CLI keeps in `~/.copera.toml`, as the operations `ctx.cliAccounts`
 * runs. The CLI saves a token only through an interactive terminal prompt, which a Host subprocess cannot answer, so
 * connecting offers the token page and waits until the person's terminal has saved a token.
 */

import { setTimeout as sleep } from 'node:timers/promises'
import z from 'zod'
import type { CliOperationControl } from '@deepseek-ai/dsh-cli-account/types'
import { assertNever } from '@deepseek-ai/dsh-util-values'
import type { CoperaAccountState, CoperaCommand, CoperaOperationKind, CoperaPhase } from './types.ts'

/** `auth status --json` reports the profile, a masked token, and whether a token is configured; only `configured` is read. */
const Status = z.object({ configured: z.boolean() })
const STATUS_ARGS = ['auth', 'status', '--json']
/** Interval between checks while the person saves a token in their terminal. */
const CONNECT_POLL_MS = 2_000
/** How long connecting waits for a saved token; the same bound the CLI account Service gives a browser flow. */
const CONNECT_TIMEOUT_MS = 600_000

type Control = CliOperationControl<CoperaAccountState, CoperaPhase, CoperaCommand>

/**
 * Bind the account operations to the token page.
 * @param tokenPage - the HTTPS page where the person creates a token for the CLI.
 * @returns the function that carries out one operation and publishes the account each check observes; it throws when
 *   `auth status` fails or prints unexpected JSON, and when connecting sees no saved token within 10 minutes.
 */
export function performWith(tokenPage: string): (kind: CoperaOperationKind, control: Control, signal: AbortSignal) => Promise<void> {
  return async (kind, control, signal) => {
    switch (kind) {
      case 'check':
        await check(control, signal)
        return
      case 'connect': return connect(tokenPage, control, signal)
      /* v8 ignore next -- closed operation kind union */
      default: return assertNever(kind)
    }
  }
}

/** Offer the token page, then check until a token is saved, the operation is cancelled, or the wait ends. */
async function connect(tokenPage: string, control: Control, signal: AbortSignal): Promise<void> {
  const deadline = Date.now() + CONNECT_TIMEOUT_MS
  if ((await check(control, signal)).state === 'connected') return
  control.stage('authorizing')
  control.offer(tokenPage)
  while (Date.now() < deadline) {
    await sleep(CONNECT_POLL_MS, undefined, { signal })
    if ((await check(control, signal)).state === 'connected') return
  }
  throw new Error('copera-cli: no token was saved')
}

/** Read whether a token is configured, publish it, and return it. */
async function check(control: Control, signal: AbortSignal): Promise<CoperaAccountState> {
  const result = await control.run('auth-status', STATUS_ARGS, signal)
  if (result.exitCode !== 0) throw new Error(`copera-cli: auth status exited with ${String(result.exitCode)}`)
  let parsed: unknown
  try {
    parsed = JSON.parse(result.stdout)
  } catch (error) {
    throw new Error('copera-cli: auth status printed invalid JSON', { cause: error })
  }
  const account: CoperaAccountState = { state: Status.parse(parsed).configured ? 'connected' : 'signed-out' }
  control.publish(account)
  return account
}
