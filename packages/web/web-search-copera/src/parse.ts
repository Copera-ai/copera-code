/**
 * Parser for DuckDuckGo's no-JavaScript HTML results page. It classifies the page as results, no
 * results, a bot challenge, or an unrecognized layout, and extracts each organic result's title,
 * target URL, and snippet. Ads, DuckDuckGo-internal links, non-HTTP(S) targets, and duplicate URLs
 * are dropped.
 * @module @deepseek-ai/dsh-web-search-copera/parse
 */

/** One organic result extracted from the page. */
export interface ParsedResult {
  /** Absolute HTTP(S) target URL, with DuckDuckGo's `uddg` redirect removed. */
  readonly url: string
  /** Result title as plain text; absent when the page gives none. */
  readonly title?: string
  /** Result snippet as plain text; absent when the page gives none. */
  readonly snippet?: string
}

/** What a results page contains. */
export type ParsedPage =
  | { readonly kind: 'results'; readonly results: readonly ParsedResult[] }
  | { readonly kind: 'challenge' }
  | { readonly kind: 'unrecognized' }

/** Markers of DuckDuckGo's bot-challenge page, served instead of results when it throttles a client. */
const CHALLENGE_MARKERS = ['anomaly-modal', 'id="challenge-form"']

/** Class token of the placeholder result DuckDuckGo shows for a query without results. */
const NO_RESULT_CLASS = 'result--no-result'

/** Class token of a sponsored result. */
const AD_CLASS = 'result--ad'

/** Opening `div` tags with their class attribute; a block starts at each one carrying the `result` class token. */
const DIV_WITH_CLASS = /<div\b[^>]*?\bclass\s*=\s*["']([^"']*)["'][^>]*>/giu

/** The title anchor: an `a` tag with the `result__a` class token. */
const TITLE_ANCHOR = /<a\b([^>]*?\bclass\s*=\s*["'][^"']*\bresult__a\b[^"']*["'][^>]*)>([\s\S]*?)<\/a\s*>/iu

/** The snippet element, an `a` or a `div` with the `result__snippet` class token. */
const SNIPPET_ELEMENT = /<(a|div)\b[^>]*?\bclass\s*=\s*["'][^"']*\bresult__snippet\b[^"']*["'][^>]*>([\s\S]*?)<\/\1\s*>/iu

/** The `href` attribute value of a tag's attribute text. */
const HREF_ATTRIBUTE = /\bhref\s*=\s*(["'])(.*?)\1/iu

/** Named character references the results page uses; other names stay as written. */
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ',
  ndash: '–', mdash: '—', hellip: '…', laquo: '«', raquo: '»',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', middot: '·', copy: '©', reg: '®', trade: '™',
}

/**
 * Classify a DuckDuckGo HTML results page and extract its organic results.
 * @param html - the page body.
 * @param pageUrl - the URL the page was requested from; relative result links resolve against it.
 * @returns `results` (possibly empty for a no-results page), `challenge` for the bot-challenge
 *   page, or `unrecognized` when the page has neither results nor the no-results marker.
 */
export function parseResultsPage(html: string, pageUrl: string): ParsedPage {
  if (CHALLENGE_MARKERS.some(marker => html.includes(marker))) return { kind: 'challenge' }
  const blocks = resultBlocks(html)
  if (blocks.length === 0) return { kind: 'unrecognized' }
  const results: ParsedResult[] = []
  const seen = new Set<string>()
  let noResultMarker = false
  for (const block of blocks) {
    if (block.classes.has(NO_RESULT_CLASS)) {
      noResultMarker = true
      continue
    }
    if (block.classes.has(AD_CLASS)) continue
    const result = parseBlock(block.html, pageUrl)
    if (result === undefined || seen.has(result.url)) continue
    seen.add(result.url)
    results.push(result)
  }
  if (results.length === 0 && !noResultMarker && !blocks.some(block => TITLE_ANCHOR.test(block.html))) {
    return { kind: 'unrecognized' }
  }
  return { kind: 'results', results }
}

/** One result block: its class tokens and its HTML up to the next block. */
interface ResultBlock {
  readonly classes: ReadonlySet<string>
  readonly html: string
}

/** Split the page at every `div` whose class list holds the `result` token. */
function resultBlocks(html: string): ResultBlock[] {
  const starts: { index: number; classes: Set<string> }[] = []
  for (const match of html.matchAll(DIV_WITH_CLASS)) {
    const classes = new Set(capture(match, 1).split(/\s+/u).filter(token => token.length > 0))
    if (classes.has('result')) starts.push({ index: match.index, classes })
  }
  return starts.map((start, position) => ({
    classes: start.classes,
    html: html.slice(start.index, starts[position + 1]?.index ?? html.length),
  }))
}

/** Extract one result, or `undefined` when its link is missing or not a usable external HTTP(S) URL. */
function parseBlock(block: string, pageUrl: string): ParsedResult | undefined {
  const anchor = TITLE_ANCHOR.exec(block)
  if (anchor === null) return undefined
  const href = HREF_ATTRIBUTE.exec(capture(anchor, 1))
  if (href === null) return undefined
  const url = resolveTarget(decodeEntities(capture(href, 2)), pageUrl)
  if (url === undefined) return undefined
  const title = plainText(capture(anchor, 2))
  const snippetMatch = SNIPPET_ELEMENT.exec(block)
  const snippet = snippetMatch === null ? '' : plainText(capture(snippetMatch, 2))
  return {
    url,
    ...title.length > 0 ? { title } : {},
    ...snippet.length > 0 ? { snippet } : {},
  }
}

/**
 * Resolve a result link to its external target: unwrap the `uddg` parameter of DuckDuckGo's
 * `/l/` redirect, and drop non-HTTP(S) links and links that stay on DuckDuckGo (ads, internal pages).
 */
function resolveTarget(href: string, pageUrl: string): string | undefined {
  let url: URL
  try {
    url = new URL(href, pageUrl)
  } catch (_invalidLink) {
    return undefined /* An unparseable link names no target. */
  }
  const redirected = isDuckDuckGoHost(url.hostname) ? url.searchParams.get('uddg') : null
  if (redirected !== null) {
    try {
      url = new URL(redirected)
    } catch (_invalidTarget) {
      return undefined /* A redirect without an absolute target names no target. */
    }
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
  if (isDuckDuckGoHost(url.hostname)) return undefined
  return url.href
}

/** Whether a host is DuckDuckGo's own. */
function isDuckDuckGoHost(hostname: string): boolean {
  return hostname === 'duckduckgo.com' || hostname.endsWith('.duckduckgo.com')
}

/** A capture group that its pattern makes mandatory, so it is set whenever the pattern matched. */
function capture(match: RegExpMatchArray, index: number): string {
  /* v8 ignore next -- every group read through here is mandatory in its pattern; the fallback only satisfies the index type. */
  return match[index] ?? ''
}

/** Strip tags, decode character references, and collapse whitespace. */
function plainText(fragment: string): string {
  return decodeEntities(fragment.replace(/<[^>]*>/gu, '')).replace(/\s+/gu, ' ').trim()
}

/** Decode numeric character references and the named references in {@link NAMED_ENTITIES}. */
function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/giu, (reference, body: string) => {
    if (body.startsWith('#')) {
      const hex = body[1] === 'x' || body[1] === 'X'
      const codePoint = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10)
      return codePoint > 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : reference
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? reference
  })
}
