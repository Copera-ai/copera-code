/**
 * Keyless web search through DuckDuckGo's no-JavaScript HTML endpoint: posts the query, reads a
 * byte-capped page under a deadline, and parses organic results into `WebSearchSource`s.
 * @module @deepseek-ai/dsh-web-search-copera/provider
 */

import { WebError } from '@deepseek-ai/dsh-web'
import type { WebSearchProvider, WebSearchRequest, WebSearchResult, WebSearchSource } from '@deepseek-ai/dsh-web'
import { deadline, timeoutOf } from '@deepseek-ai/dsh-timeout'
import type { Response } from 'undici'
import { parseResultsPage } from './parse.ts'

/** Resolved provider settings (the plugin's schemastery Config supplies defaults). */
export interface DuckDuckGoSearchSettings {
  /** URL of the DuckDuckGo HTML results endpoint the query is posted to. */
  endpoint: string
  /** Search timeout in milliseconds, covering the request and the body read. */
  timeoutMs: number
  /** Upper bound on sources returned per search, applied before the request's own `maxResults`. */
  maxResults: number
  /** Maximum results-page size in bytes; a larger page fails. */
  maxResponseBytes: number
  /** `User-Agent` header sent on every request. */
  userAgent: string
}

/** Stable id this provider registers under. */
export const DUCKDUCKGO_SEARCH_PROVIDER_ID = 'duckduckgo'

/** Error code of a search DuckDuckGo refused with its bot challenge or a 429 status. */
export const RATE_LIMITED_CODE = 'WEB_SEARCH_RATE_LIMITED'

/** Error code of a search that outlived the provider's `timeoutMs`. */
export const TIMEOUT_CODE = 'WEB_SEARCH_TIMEOUT'

/** The keyless DuckDuckGo search provider. */
export class DuckDuckGoSearchProvider implements WebSearchProvider {
  readonly id = DUCKDUCKGO_SEARCH_PROVIDER_ID
  readonly title = 'DuckDuckGo'
  /** Picker description: what this provider suits and what it cannot do. */
  readonly description: NonNullable<WebSearchProvider['description']> = {
    en: 'Free and needs no account. Returns titles, links, and short snippets; DuckDuckGo may pause searches after many requests.',
    zh: '免费，无需账号。返回标题、链接和简短摘要；请求过多时 DuckDuckGo 可能暂停搜索。',
    ja: '無料でアカウント不要です。タイトル、リンク、短い抜粋を返します。リクエストが多いと DuckDuckGo が検索を一時停止することがあります。',
    es: 'Gratis y sin cuenta. Devuelve títulos, enlaces y fragmentos breves; DuckDuckGo puede pausar las búsquedas tras muchas solicitudes.',
    fr: 'Gratuit et sans compte. Renvoie titres, liens et courts extraits ; DuckDuckGo peut suspendre les recherches après de nombreuses requêtes.',
    de: 'Kostenlos und ohne Konto. Liefert Titel, Links und kurze Auszüge; nach vielen Anfragen kann DuckDuckGo Suchen pausieren.',
    ru: 'Бесплатно и без учётной записи. Возвращает заголовки, ссылки и короткие фрагменты; после множества запросов DuckDuckGo может приостановить поиск.',
    pt: 'Gratuito e sem conta. Retorna títulos, links e trechos curtos; o DuckDuckGo pode pausar as buscas após muitas solicitações.',
  }

  /** @param settings - resolved endpoint, limits, and `User-Agent`. */
  constructor(private readonly settings: DuckDuckGoSearchSettings) {}

  /** No credentials to check: the endpoint is keyless. */
  available(): boolean {
    return true
  }

  async search(request: WebSearchRequest, signal?: AbortSignal): Promise<WebSearchResult> {
    if (signal?.aborted === true) throw new WebError('web search aborted', 'WEB_ABORTED')
    const query = request.query.trim()
    if (query.length === 0) return { sources: [], truncated: false }
    using d = deadline(signal, this.settings.timeoutMs, TIMEOUT_CODE)
    const response = await this.post(query, d.signal)
    const html = await this.readPage(response, d.signal)
    const page = parseResultsPage(html, this.settings.endpoint)
    switch (page.kind) {
      case 'challenge':
        throw rateLimited()
      case 'unrecognized':
        throw new WebError('DuckDuckGo returned a page without recognizable search results', 'WEB_PROVIDER_ERROR')
      case 'results': {
        const limit = Math.min(this.settings.maxResults, request.maxResults ?? this.settings.maxResults)
        const sources: WebSearchSource[] = page.results.slice(0, Math.max(0, limit))
        return { sources, truncated: false }
      }
    }
  }

  /** Post the query form through the process-wide dispatcher, which applies the installed proxy policy. */
  private async post(query: string, signal: AbortSignal): Promise<Response> {
    let response: Response
    try {
      // Keep the Node-only transport out of browser-worker startup; a real request loads it here.
      const { fetch } = await import('undici')
      response = await fetch(this.settings.endpoint, {
        method: 'POST',
        headers: {
          'user-agent': this.settings.userAgent,
          'accept': 'text/html',
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ q: query }).toString(),
        signal,
      })
    } catch (error: unknown) {
      throw translateFailure(error, signal)
    }
    // DuckDuckGo answers a throttled client with its challenge page under 202, or with 429.
    if (response.status === 202 || response.status === 429) {
      await response.body?.cancel()
      throw rateLimited()
    }
    if (response.status < 200 || response.status >= 300) {
      await response.body?.cancel()
      throw new WebError(`DuckDuckGo search failed with HTTP ${response.status}`, 'WEB_PROVIDER_ERROR')
    }
    return response
  }

  /** Read the page as UTF-8 text, failing when it exceeds `maxResponseBytes`. */
  private async readPage(response: Response, signal: AbortSignal): Promise<string> {
    const cap = this.settings.maxResponseBytes
    /* v8 ignore next -- a 2xx Response from fetch always exposes a body stream; the null guard is defensive. */
    if (response.body === null) return ''
    const chunks: Uint8Array[] = []
    let total = 0
    // Undici exposes response chunks as `any`; Fetch guarantees body chunks are Uint8Array.
    const reader = response.body.getReader() as ReadableStreamDefaultReader<Uint8Array>
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        total += value.byteLength
        if (total > cap) throw new WebError(`DuckDuckGo results page exceeds the maximum of ${cap} bytes`, 'WEB_PROVIDER_ERROR')
        chunks.push(value)
      }
    } catch (error: unknown) {
      if (error instanceof WebError) throw error
      throw translateFailure(error, signal)
    } finally {
      await reader.cancel().catch((_cancelFailure: unknown) => {
        // Cancel after a finished or abandoned read is best-effort cleanup; the outcome is already decided.
      })
    }
    return Buffer.concat(chunks).toString('utf8')
  }
}

/** The failure of a search DuckDuckGo throttled. */
function rateLimited(): WebError {
  return new WebError(
    'DuckDuckGo is temporarily limiting searches from this network (bot challenge); wait a few minutes before searching again',
    RATE_LIMITED_CODE,
  )
}

/**
 * Translate a request or read failure: this provider's deadline is `WEB_SEARCH_TIMEOUT`, any other
 * abort is `WEB_ABORTED`, and a transport failure is `WEB_PROVIDER_ERROR` with the underlying message.
 */
function translateFailure(error: unknown, signal: AbortSignal): WebError {
  const timeout = timeoutOf(signal, TIMEOUT_CODE)
  if (timeout !== undefined) return new WebError('DuckDuckGo search timed out', TIMEOUT_CODE, { cause: timeout })
  if (signal.aborted) return new WebError('web search aborted', 'WEB_ABORTED', { cause: error })
  // Undici rejects with a generic `TypeError: fetch failed` whose `cause` names the system error.
  const source = error instanceof Error && error.cause instanceof Error ? error.cause : error
  const detail = source instanceof Error ? source.message : String(source)
  return new WebError(`DuckDuckGo search failed: ${detail}`, 'WEB_PROVIDER_ERROR', { cause: error })
}
