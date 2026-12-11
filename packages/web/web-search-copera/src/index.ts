/**
 * Keyless DuckDuckGo `WebSearchProvider` plugin for Copera Code. It contributes to the `ctx.web`
 * registry without owning the service.
 *
 * @module @deepseek-ai/dsh-web-search-copera
 */

import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-web'
import { MAX_TIMER_DELAY_MS } from '@deepseek-ai/dsh-timeout'
import { DuckDuckGoSearchProvider } from './provider.ts'

export {
  DUCKDUCKGO_SEARCH_PROVIDER_ID,
  DuckDuckGoSearchProvider,
  RATE_LIMITED_CODE,
  TIMEOUT_CODE,
} from './provider.ts'
export type { DuckDuckGoSearchSettings } from './provider.ts'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'web-search-copera'

/** The web seam this provider registers into. */
export const inject = ['web']

/** Plugin config: the endpoint, limits, and `User-Agent` of the DuckDuckGo provider (all defaulted). */
export interface Config {
  /** HTTP(S) URL of the DuckDuckGo HTML results endpoint. */
  endpoint?: string
  /** Search timeout in milliseconds, within Node's timer range. */
  timeoutMs?: number
  /** Maximum sources returned per search. */
  maxResults?: number
  /** Maximum results-page size in bytes. */
  maxResponseBytes?: number
  /** `User-Agent` header; DuckDuckGo answers agents that do not start with `Mozilla/5.0` with its bot challenge. */
  userAgent?: string
}

export const Config: z<Config> = z.object({
  endpoint: z.string().default('https://html.duckduckgo.com/html/'),
  timeoutMs: z.number().default(20_000),
  maxResults: z.number().default(10),
  maxResponseBytes: z.number().default(2_000_000),
  userAgent: z.string().default('Mozilla/5.0 copera-code'),
})

/** Complete config after schemastery applies every field default. */
type ResolvedConfig = Required<Config>

/** Fail at load on a value no search could use. */
function validate(config: ResolvedConfig): void {
  let endpoint: URL | undefined
  try {
    endpoint = new URL(config.endpoint)
  } catch (_invalidUrl) {
    endpoint = undefined /* Reported below with the other invalid values. */
  }
  if (endpoint === undefined || (endpoint.protocol !== 'http:' && endpoint.protocol !== 'https:')) {
    throw new Error('web-search-copera: endpoint must be an absolute http(s) URL')
  }
  if (!Number.isFinite(config.timeoutMs) || config.timeoutMs <= 0 || config.timeoutMs > MAX_TIMER_DELAY_MS) {
    throw new Error(`web-search-copera: timeoutMs must be a positive number no greater than ${MAX_TIMER_DELAY_MS}`)
  }
  if (!Number.isInteger(config.maxResults) || config.maxResults <= 0) {
    throw new Error('web-search-copera: maxResults must be a positive integer')
  }
  if (!Number.isFinite(config.maxResponseBytes) || config.maxResponseBytes <= 0) {
    throw new Error('web-search-copera: maxResponseBytes must be a positive finite number')
  }
  if (config.userAgent.trim().length === 0) throw new Error('web-search-copera: userAgent must not be empty')
}

/** Register the DuckDuckGo search provider with `ctx.web`. */
export function apply(ctx: Context, config: Config): void {
  // schemastery (Config) has already filled every defaulted field.
  const resolved = config as ResolvedConfig
  validate(resolved)
  ctx.web.registerSearchProvider(new DuckDuckGoSearchProvider({
    endpoint: resolved.endpoint,
    timeoutMs: resolved.timeoutMs,
    maxResults: resolved.maxResults,
    maxResponseBytes: resolved.maxResponseBytes,
    userAgent: resolved.userAgent,
  }))
}
