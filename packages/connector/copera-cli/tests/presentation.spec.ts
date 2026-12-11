import type { ConnectorOperationId } from '@deepseek-ai/dsh-client-ui-connector-account/types'
import { describe, expect, it } from 'vitest'
import { dictionaries, en, type CoperaTextKey } from '../src/locales.ts'
import { copy, operations, presentWith } from '../src/presentation.ts'
import type { CoperaState } from '../src/types.ts'

/** Writes the English text with its placeholders filled, so displays read as plain strings. */
const text = (key: CoperaTextKey, params: Readonly<Record<string, string>> = {}) => ({
  en: Object.entries(params).reduce((value, [name, param]) => value.replaceAll(`{${name}}`, param), en[key]),
})
const ID = 'op-1' as ConnectorOperationId
const present = presentWith('/Applications/Copera Code.app/Contents/Resources/runtime/copera-cli/copera')
const view = (state: CoperaState): ReturnType<typeof present> => present(state, text)

describe('Copera CLI section', () => {
  it('has text in every shipped language for every key', () => {
    expect(Object.keys(dictionaries)).toEqual(['en', 'zh', 'ja', 'es', 'fr', 'de', 'ru', 'pt'])
    for (const dictionary of Object.values(dictionaries)) expect(Object.keys(dictionary).sort()).toEqual(Object.keys(en).sort())
  })

  it('lists check and connect, and its fixed text', () => {
    expect(operations(text)).toEqual([{ kind: 'check' }, { kind: 'connect', notice: { en: 'Copera CLI connected' } }])
    expect(copy(text)).toEqual({
      title: { en: 'Copera CLI account' },
      hint: { en: en.hint },
      activation: { title: { en: en['activation.title'] }, body: { en: en['activation.body'] }, connect: { en: 'Connect Copera CLI' } },
    })
  })

  it.each<[string, CoperaState]>([
    ['before the first check', { account: { state: 'unchecked' } }],
    ['during a check', { account: { state: 'connected' }, operation: { id: ID, kind: 'check', phase: 'checking', cancellable: false } }],
  ])('shows checking %s', (_name, state) => {
    expect(view(state)).toEqual({ phase: 'checking', status: { en: 'Checking connection' }, buttons: [], notes: [] })
  })

  it('offers connect without a token, with failure guidance after a failed connect', () => {
    const connect = { kind: 'start', operation: 'connect' }
    expect(view({ account: { state: 'signed-out' }, result: { id: ID, kind: 'connect', outcome: 'failed' } })).toEqual({
      phase: 'disconnected', status: { en: 'Not connected' }, badge: { en: 'Not connected' },
      buttons: [{ label: { en: 'Connect Copera CLI' }, command: connect, variant: 'primary' }], connect,
      detail: { en: en['detail.signed-out'] }, notes: [], failure: { text: { en: en.failed } },
    })
  })

  it('offers a fresh check when connected', () => {
    expect(view({ account: { state: 'connected' }, result: { id: ID, kind: 'connect', outcome: 'succeeded' } })).toEqual({
      phase: 'connected', status: { en: 'Connected' }, badge: { en: 'Connected' },
      buttons: [{ label: { en: 'Check again' }, command: { kind: 'start', operation: 'check' }, variant: 'ghost' }],
      detail: { en: en['detail.connected'] }, notes: [],
    })
  })

  it('shows the token page, the terminal command, and cancel while waiting for a token', () => {
    expect(view({
      account: { state: 'signed-out' },
      operation: { id: ID, kind: 'connect', phase: 'authorizing', cancellable: true, authorizationUrl: 'https://app.copera.ai/oauth/cli' },
    })).toEqual({
      phase: 'connecting', status: { en: 'Waiting for a saved token' }, badge: { en: 'Connecting' },
      buttons: [
        { label: { en: 'Open Copera page' }, command: { kind: 'open' }, variant: 'primary' },
        { label: { en: 'Cancel' }, command: { kind: 'cancel' }, variant: 'ghost' },
      ],
      detail: { en: 'Create a token on the Copera page, then run "/Applications/Copera Code.app/Contents/Resources/runtime/copera-cli/copera" auth login --token in a terminal and paste it there. This section updates when the token is saved.' },
      notes: [],
    })
  })

  it('shows connecting while the first connect check runs', () => {
    expect(view({ account: { state: 'unchecked' }, operation: { id: ID, kind: 'connect', phase: 'checking', cancellable: false } })).toEqual({
      phase: 'connecting', status: { en: 'Connecting' }, badge: { en: 'Connecting' }, buttons: [], notes: [],
    })
  })
})
