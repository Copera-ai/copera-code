import { readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import WebRuntime from '@deepseek-ai/dsh-web'
import * as searchPlugin from '@deepseek-ai/dsh-web-search-copera'
import {
  DUCKDUCKGO_SEARCH_PROVIDER_ID,
  DuckDuckGoSearchProvider,
  RATE_LIMITED_CODE,
  TIMEOUT_CODE,
} from '../src/provider.ts'
import type { DuckDuckGoSearchSettings } from '@deepseek-ai/dsh-web-search-copera'

type Handler = (req: IncomingMessage, body: string, res: ServerResponse) => void

function fixture(name: string): string {
  return readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8')
}

let server: Server
let endpoint: string
let handler: Handler

beforeEach(async () => {
  handler = (_req, _body, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(fixture('results.html')) }
  server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => { chunks.push(chunk) })
    req.on('end', () => { handler(req, Buffer.concat(chunks).toString('utf8'), res) })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  endpoint = `http://127.0.0.1:${port}/html/`
})

afterEach(async () => {
  server.closeAllConnections()
  await new Promise<void>(resolve => server.close(() => { resolve() }))
})

function provider(overrides: Partial<DuckDuckGoSearchSettings> = {}): DuckDuckGoSearchProvider {
  return new DuckDuckGoSearchProvider({
    endpoint,
    timeoutMs: 5_000,
    maxResults: 10,
    maxResponseBytes: 2_000_000,
    userAgent: 'Mozilla/5.0 test-agent',
    ...overrides,
  })
}

describe('DuckDuckGoSearchProvider', () => {
  it('posts the query form with its User-Agent and returns parsed sources', async () => {
    let seen: { method: string | undefined; userAgent: string | undefined; contentType: string | undefined; body: string } | undefined
    handler = (req, body, res) => {
      seen = { method: req.method, userAgent: req.headers['user-agent'], contentType: req.headers['content-type'], body }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(fixture('results.html'))
    }
    const result = await provider().search({ query: '  Copera AI  ' })
    expect(seen).toEqual({
      method: 'POST',
      userAgent: 'Mozilla/5.0 test-agent',
      contentType: 'application/x-www-form-urlencoded',
      body: 'q=Copera+AI',
    })
    expect(result.truncated).toBe(false)
    expect(result.sources).toHaveLength(10)
    expect(result.sources[0]).toMatchObject({ url: 'https://copera.ai/', title: 'Copera: Free Workspace for Teams, AI That Does the Work' })
  })

  it('caps sources at the smaller of its own and the request maxResults', async () => {
    expect((await provider({ maxResults: 3 }).search({ query: 'q', maxResults: 5 })).sources).toHaveLength(3)
    expect((await provider({ maxResults: 10 }).search({ query: 'q', maxResults: 2 })).sources).toHaveLength(2)
    expect((await provider().search({ query: 'q', maxResults: 0 })).sources).toHaveLength(0)
  })

  it('returns no sources for a no-results page', async () => {
    handler = (_req, _body, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end(fixture('no-results.html')) }
    await expect(provider().search({ query: 'q' })).resolves.toEqual({ sources: [], truncated: false })
  })

  it('answers an empty query without a request', async () => {
    let requests = 0
    handler = (_req, _body, res) => { requests++; res.end() }
    await expect(provider().search({ query: '   ' })).resolves.toEqual({ sources: [], truncated: false })
    expect(requests).toBe(0)
  })

  it.each([
    ['the challenge page under 202', 202, 'anomaly.html'],
    ['the challenge page under 200', 200, 'anomaly.html'],
    ['HTTP 429', 429, 'no-results.html'],
  ])('reports rate limiting for %s', async (_label, status, page) => {
    handler = (_req, _body, res) => { res.writeHead(status, { 'content-type': 'text/html' }); res.end(fixture(page)) }
    await expect(provider().search({ query: 'q' })).rejects.toThrow(expect.objectContaining({
      code: RATE_LIMITED_CODE,
      message: expect.stringContaining('temporarily limiting searches') as string,
    }))
  })

  it('reports another non-2xx status as a provider error', async () => {
    handler = (_req, _body, res) => { res.writeHead(503); res.end('down') }
    await expect(provider().search({ query: 'q' })).rejects.toThrow(expect.objectContaining({
      code: 'WEB_PROVIDER_ERROR',
      message: 'DuckDuckGo search failed with HTTP 503',
    }))
  })

  it('reports a page without recognizable results as a provider error', async () => {
    handler = (_req, _body, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html>maintenance</html>') }
    await expect(provider().search({ query: 'q' })).rejects.toThrow(expect.objectContaining({
      code: 'WEB_PROVIDER_ERROR',
      message: expect.stringContaining('without recognizable search results') as string,
    }))
  })

  it('rejects a page larger than maxResponseBytes', async () => {
    await expect(provider({ maxResponseBytes: 1_000 }).search({ query: 'q' })).rejects.toThrow(expect.objectContaining({
      code: 'WEB_PROVIDER_ERROR',
      message: 'DuckDuckGo results page exceeds the maximum of 1000 bytes',
    }))
  })

  it('times out a slow response with its own code', async () => {
    handler = () => { /* never answers */ }
    await expect(provider({ timeoutMs: 50 }).search({ query: 'q' })).rejects.toThrow(expect.objectContaining({ code: TIMEOUT_CODE }))
  })

  it('times out a stalled body read with its own code', async () => {
    handler = (_req, _body, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.write('<html>') }
    await expect(provider({ timeoutMs: 100 }).search({ query: 'q' })).rejects.toThrow(expect.objectContaining({ code: TIMEOUT_CODE }))
  })

  it('reports caller cancellation as WEB_ABORTED', async () => {
    const aborted = AbortSignal.abort()
    await expect(provider().search({ query: 'q' }, aborted)).rejects.toThrow(expect.objectContaining({ code: 'WEB_ABORTED' }))
    const controller = new AbortController()
    handler = () => { controller.abort() }
    await expect(provider().search({ query: 'q' }, controller.signal)).rejects.toThrow(expect.objectContaining({ code: 'WEB_ABORTED' }))
  })

  it('reports a cancelled body read as WEB_ABORTED', async () => {
    const controller = new AbortController()
    handler = (_req, _body, res) => {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.write('<html>', () => { setTimeout(() => { controller.abort() }, 20) })
    }
    await expect(provider().search({ query: 'q' }, controller.signal)).rejects.toThrow(expect.objectContaining({ code: 'WEB_ABORTED' }))
  })

  it('reports a transport failure as a provider error with its cause', async () => {
    const closed = createServer()
    await new Promise<void>(resolve => closed.listen(0, '127.0.0.1', resolve))
    const { port } = closed.address() as AddressInfo
    await new Promise<void>(resolve => closed.close(() => { resolve() }))
    await expect(provider({ endpoint: `http://127.0.0.1:${port}/html/` }).search({ query: 'q' })).rejects.toThrow(expect.objectContaining({
      code: 'WEB_PROVIDER_ERROR',
      message: expect.stringContaining('DuckDuckGo search failed: ') as string,
    }))
  })

  it('reports a transport failure without an error cause by its own text', async () => {
    let rejection: unknown = new Error('socket closed')
    // oxlint-disable-next-line typescript/prefer-promise-reject-errors -- a non-Error transport rejection is the scenario.
    vi.doMock('undici', () => ({ fetch: () => Promise.reject(rejection) }))
    try {
      await expect(provider().search({ query: 'q' })).rejects.toThrow(expect.objectContaining({
        code: 'WEB_PROVIDER_ERROR',
        message: 'DuckDuckGo search failed: socket closed',
      }))
      rejection = 'offline'
      await expect(provider().search({ query: 'q' })).rejects.toThrow(expect.objectContaining({
        code: 'WEB_PROVIDER_ERROR',
        message: 'DuckDuckGo search failed: offline',
      }))
    } finally {
      vi.doUnmock('undici')
    }
  })

  it('reports a connection reset during the body read as a provider error', async () => {
    handler = (_req, _body, res) => {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.write('<html>', () => { res.socket?.destroy() })
    }
    await expect(provider().search({ query: 'q' })).rejects.toThrow(expect.objectContaining({ code: 'WEB_PROVIDER_ERROR' }))
  })
})

describe('web-search-copera plugin', () => {
  it('registers the duckduckgo provider into ctx.web and removes it on dispose', async () => {
    const ctx = new Context()
    await ctx.plugin(WebRuntime, { searchProvider: DUCKDUCKGO_SEARCH_PROVIDER_ID })
    const fiber = await ctx.plugin(searchPlugin, { endpoint })
    expect(ctx.web.listProviders().search).toEqual([
      expect.objectContaining({ id: DUCKDUCKGO_SEARCH_PROVIDER_ID, title: 'DuckDuckGo' }),
    ])
    const result = await ctx.web.search({ query: 'Copera AI', maxResults: 2 })
    expect(result.sources.map(source => source.url)).toEqual(['https://copera.ai/', 'https://app.copera.ai/'])
    await fiber.dispose()
    await expect(ctx.web.search({ query: 'q' }))
      .rejects.toThrow(expect.objectContaining({ code: 'WEB_PROVIDER_CONFIGURED_MISSING' }))
  })

  it('has no default export', () => {
    expect('default' in searchPlugin).toBe(false)
  })

  it.each([
    [{ endpoint: 'not a url' }, /endpoint must be an absolute http\(s\) URL/u],
    [{ endpoint: 'ftp://example.com/' }, /endpoint must be an absolute http\(s\) URL/u],
    [{ timeoutMs: 0 }, /timeoutMs must be a positive number/u],
    [{ timeoutMs: 2_147_483_648 }, /timeoutMs must be a positive number/u],
    [{ maxResults: 1.5 }, /maxResults must be a positive integer/u],
    [{ maxResults: 0 }, /maxResults must be a positive integer/u],
    [{ maxResponseBytes: -1 }, /maxResponseBytes must be a positive finite number/u],
    [{ userAgent: '  ' }, /userAgent must not be empty/u],
  ])('rejects invalid config %o at load', async (config, message) => {
    const ctx = new Context()
    await ctx.plugin(WebRuntime, {})
    await expect(ctx.plugin(searchPlugin, config)).rejects.toThrow(message)
  })
})
