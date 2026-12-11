/** The Copera CLI account section the Plugins page shows for each Host view. */
import type { CliAccountText } from '@deepseek-ai/dsh-cli-account/types'
import type {
  ConnectorAccountButton, ConnectorAccountCopy, ConnectorAccountDisplay, ConnectorAccountOperation,
} from '@deepseek-ai/dsh-client-ui-connector-account/types'
import { assertNever } from '@deepseek-ai/dsh-util-values'
import type { CoperaTextKey } from './locales.ts'
import type { CoperaOperationKind, CoperaState } from './types.ts'

type Text = CliAccountText<CoperaTextKey>

/** The npm package whose bundle page carries the account section. */
export const COPERA_CLI_PACKAGE = '@deepseek-ai/dsh-copera-cli'

/**
 * List the operations the section's buttons start; connecting reports a notice in the browser that started it.
 * @param text - writes a key of the Copera CLI text in every shipped language.
 * @returns the operations with their notices.
 */
export function operations(text: Text): readonly ConnectorAccountOperation<CoperaOperationKind>[] {
  return [{ kind: 'check' }, { kind: 'connect', notice: text('notice.connected') }]
}

/**
 * Write the section's title and hint, and the prompt after the bundle is switched on while disconnected.
 * @param text - writes a key of the Copera CLI text in every shipped language.
 * @returns the section's fixed text.
 */
export function copy(text: Text): ConnectorAccountCopy {
  return {
    title: text('section.title'),
    hint: text('hint'),
    activation: { title: text('activation.title'), body: text('activation.body'), connect: text('action.connect') },
  }
}

const CHECK = { kind: 'start', operation: 'check' } as const
const CONNECT = { kind: 'start', operation: 'connect' } as const

/**
 * Bind the presenter to the executable the person runs in their terminal to save a token.
 * @param executable - absolute path of the `copera` executable.
 * @returns the function that maps one Host view to the section: phase, status, tag, buttons, detail, and failure guidance.
 */
export function presentWith(executable: string): (view: CoperaState, text: Text) => ConnectorAccountDisplay {
  return (view, text) => {
    const { account, operation } = view
    if (operation?.kind === 'check') return { phase: 'checking', status: text('status.checking'), buttons: [], notes: [] }
    if (operation !== undefined) {
      const buttons: ConnectorAccountButton[] = []
      if (operation.authorizationUrl !== undefined) buttons.push({ label: text('action.open'), command: { kind: 'open' }, variant: 'primary' })
      if (operation.cancellable) buttons.push({ label: text('action.cancel'), command: { kind: 'cancel' }, variant: 'ghost' })
      const waiting = operation.phase === 'authorizing'
      return {
        phase: 'connecting', status: text(waiting ? 'step.authorizing' : 'step.connecting'), badge: text('badge.connecting'), buttons, notes: [],
        ...waiting ? { detail: text('detail.authorizing', { program: executable }) } : {},
      }
    }
    const failure = view.result?.outcome === 'failed' ? { failure: { text: text('failed') } } : {}
    switch (account.state) {
      case 'unchecked': return { phase: 'checking', status: text('status.checking'), buttons: [], notes: [] }
      case 'signed-out':
        return {
          phase: 'disconnected', status: text('status.disconnected'), badge: text('badge.disconnected'),
          buttons: [{ label: text('action.connect'), command: CONNECT, variant: 'primary' }], connect: CONNECT,
          detail: text('detail.signed-out'), notes: [], ...failure,
        }
      case 'connected':
        return {
          phase: 'connected', status: text('status.connected'), badge: text('badge.connected'),
          buttons: [{ label: text('action.check'), command: CHECK, variant: 'ghost' }],
          detail: text('detail.connected'), notes: [], ...failure,
        }
      /* v8 ignore next -- closed account state union */
      default: return assertNever(account.state)
    }
  }
}
