/** Credential-free Copera CLI account and operation views the Plugins page presenter reads. */

import type { CliAccountView } from '@deepseek-ai/dsh-cli-account/types'

/** Whether the CLI's active profile has a token, as the latest `auth status` reported it. */
export interface CoperaAccountState {
  readonly state: 'unchecked' | 'signed-out' | 'connected'
}

/** The operations the Plugins page starts. */
export type CoperaOperationKind = 'check' | 'connect'

/** The Copera step of an operation, besides the Service's `checking` and `cancelling`. */
export type CoperaPhase = 'authorizing'

/** The copera commands an operation runs; a failed operation reports its last one with that command's exit code. */
export type CoperaCommand = 'auth-status'

/** The complete Copera view the presenter reads after each change. */
export type CoperaState = CliAccountView<CoperaAccountState, CoperaOperationKind, CoperaPhase, CoperaCommand>
