/** Account operations over a scripted copera CLI: checks, connecting through the token page, cancellation, and failures. */
import { rm } from 'node:fs/promises'
import type { Context } from '@deepseek-ai/cordis'
import type { ConnectorOperationId } from '@deepseek-ai/dsh-client-ui-connector-account/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as CoperaCli from '../src/index.ts'
import type { CoperaOperationKind, CoperaState } from '../src/types.ts'
import { createHost, type CliReply, type CoperaPage, type ScriptedProcess, type ScriptedSubprocess } from './harness.ts'

const STATUS = 'auth status --json'
const status = (configured: boolean): CliReply => ({
  stdout: JSON.stringify({ profile: 'default', token_source: configured ? 'file' : 'not set', token: configured ? 'cp_****' : '', configured }),
})
const SIGNED_OUT = status(false)
const CONNECTED = status(true)
const TOKEN_PAGE = 'https://app.copera.ai/oauth/cli'

let ctx: Context
let subprocess: ScriptedSubprocess
let binDir: string
let account: CoperaPage['source']
let replies: CliReply[]

beforeEach(async () => {
  const host = await createHost()
  ;({ ctx, subprocess, binDir } = host)
  await ctx.plugin(CoperaCli, { binDir })
  account = host.pages[0]!.source
  replies = []
  subprocess.respond = (process) => {
    const command = process.spec.argv.slice(1).join(' ')
    if (command !== STATUS || replies.length === 0) process.reply({ exitCode: 1, stderr: `unexpected: ${command}` })
    else process.reply(replies.length > 1 ? replies.shift()! : replies[0]!)
  }
})

afterEach(async () => {
  vi.restoreAllMocks()
  await ctx.fiber.dispose()
  await rm(binDir, { recursive: true, force: true })
})

const start = (kind: CoperaOperationKind): ConnectorOperationId => {
  const id = account.start(kind)
  if (typeof id !== 'string') throw new Error('the operation did not start at once')
  return id
}
const settled = async (id: ConnectorOperationId): Promise<CoperaState> => {
  await vi.waitFor(() => { expect(account.snapshot().result?.id).toBe(id) }, { timeout: 5_000 })
  return account.snapshot()
}
const commands = () => subprocess.processes.map(process => process.spec.argv.slice(1).join(' '))

describe('Copera CLI account operations', () => {
  it.each<[string, CliReply, CoperaState['account']]>([
    ['a saved token', CONNECTED, { state: 'connected' }],
    ['no token', SIGNED_OUT, { state: 'signed-out' }],
  ])('checks %s', async (_name, reply, expected) => {
    replies = [reply]
    const id = start('check')
    expect(account.snapshot().operation).toEqual({ id, kind: 'check', phase: 'checking', cancellable: false })
    expect(await settled(id)).toEqual({ account: expected, result: { id, kind: 'check', outcome: 'succeeded' } })
    expect(commands()).toEqual([STATUS])
  })

  it.each<[string, CliReply]>([
    ['a failed status', { exitCode: 2 }],
    ['output that is not JSON', { stdout: 'cp_secret' }],
    ['JSON without the configured flag', { stdout: '{"profile":"default"}' }],
  ])('keeps the previous account and fails on %s', async (_name, reply) => {
    replies = [reply]
    const result = await settled(start('check'))
    expect(result).toMatchObject({ account: { state: 'unchecked' }, result: { outcome: 'failed', failure: { command: 'auth-status' } } })
    expect(JSON.stringify(result)).not.toContain('cp_secret')
  })

  it('connects without the token page when a token is already saved', async () => {
    replies = [CONNECTED]
    expect(await settled(start('connect'))).toMatchObject({ account: { state: 'connected' }, result: { kind: 'connect', outcome: 'succeeded' } })
    expect(commands()).toEqual([STATUS])
  })

  it('offers the token page and succeeds once the terminal saves a token', async () => {
    replies = [SIGNED_OUT, CONNECTED]
    const id = start('connect')
    await vi.waitFor(() => {
      expect(account.snapshot().operation).toEqual({ id, kind: 'connect', phase: 'authorizing', cancellable: true, authorizationUrl: TOKEN_PAGE })
    })
    expect(await settled(id)).toEqual({ account: { state: 'connected' }, result: { id, kind: 'connect', outcome: 'succeeded' } })
    expect(commands()).toEqual([STATUS, STATUS])
  })

  it('cancels while waiting for a token', async () => {
    replies = [SIGNED_OUT]
    const id = start('connect')
    await vi.waitFor(() => { expect(account.snapshot().operation?.phase).toBe('authorizing') })
    await account.cancel(id)
    expect(account.snapshot()).toEqual({ account: { state: 'signed-out' }, result: { id, kind: 'connect', outcome: 'cancelled' } })
  })

  it('fails when no token is saved before the wait ends', async () => {
    const checks: ScriptedProcess[] = []
    const polled = Promise.withResolvers<ScriptedProcess>()
    subprocess.respond = (process) => {
      checks.push(process)
      if (checks.length === 1) process.reply(SIGNED_OUT)
      else polled.resolve(process)
    }
    const id = start('connect')
    const polling = await polled.promise
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 600_001)
    polling.reply(SIGNED_OUT)
    expect((await settled(id)).result).toMatchObject({ kind: 'connect', outcome: 'failed', failure: { command: 'auth-status', exitCode: 0 } })
    expect(checks).toHaveLength(2)
  })
})
