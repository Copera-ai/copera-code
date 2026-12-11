import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseResultsPage } from '../src/parse.ts'

const PAGE_URL = 'https://html.duckduckgo.com/html/'

function fixture(name: string): string {
  return readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8')
}

describe('parseResultsPage', () => {
  it('extracts the organic results of a recorded results page in order', () => {
    const page = parseResultsPage(fixture('results.html'), PAGE_URL)
    expect(page.kind).toBe('results')
    if (page.kind !== 'results') return
    expect(page.results).toHaveLength(10)
    expect(page.results[0]).toEqual({
      url: 'https://copera.ai/',
      title: 'Copera: Free Workspace for Teams, AI That Does the Work',
      snippet: 'Chat, pages, boards, calls and files for unlimited members, free forever, never per seat. What we sell is AI that works like a teammate, at one flat monthly price for the whole workspace.',
    })
    expect(page.results[1]).toMatchObject({ url: 'https://app.copera.ai/', title: 'Copera.ai' })
    for (const result of page.results) expect(result.url).toMatch(/^https?:\/\//u)
  })

  it('returns no results for the recorded no-results page', () => {
    expect(parseResultsPage(fixture('no-results.html'), PAGE_URL)).toEqual({ kind: 'results', results: [] })
  })

  it('recognizes the recorded bot-challenge page', () => {
    expect(parseResultsPage(fixture('anomaly.html'), PAGE_URL)).toEqual({ kind: 'challenge' })
  })

  it('unwraps uddg redirects, decodes text, and drops ads, duplicates, and unusable links', () => {
    const page = parseResultsPage(fixture('redirects.html'), PAGE_URL)
    expect(page).toEqual({
      kind: 'results',
      results: [
        {
          url: 'https://example.com/docs?a=1&b=2',
          title: 'Example & Docs — "Guide" \'v2\'',
          snippet: 'The example documentation site <fast>.',
        },
        { url: 'https://example.org/', title: 'Example Org', snippet: 'Snippet in a div.' },
        { url: 'https://example.net/no-snippet' },
      ],
    })
  })

  it('treats a page without result blocks as unrecognized', () => {
    expect(parseResultsPage('<html><body><p>Moved</p></body></html>', PAGE_URL)).toEqual({ kind: 'unrecognized' })
  })

  it('treats result blocks without any title link as unrecognized', () => {
    const html = '<div class="result web-result"><span>layout changed</span></div>'
    expect(parseResultsPage(html, PAGE_URL)).toEqual({ kind: 'unrecognized' })
  })

  it('keeps an empty list when every title link is unusable', () => {
    const html = '<div class="result web-result"><a class="result__a" href="mailto:a@example.com">Mail</a></div>'
    expect(parseResultsPage(html, PAGE_URL)).toEqual({ kind: 'results', results: [] })
  })

  it('skips title links without an href or with an unparseable target', () => {
    const html = [
      '<div class="result"><a class="result__a">No href</a></div>',
      '<div class="result"><a class="result__a" href="http://[bad">Bad URL</a></div>',
      '<div class="result"><a class="result__a" href="/l/?uddg=not%20absolute">Bad target</a></div>',
      '<div class="result"><a class="result__a" href="https://duckduckgo.com/y.js?ad_domain=x">Unmarked ad</a></div>',
      '<div class="result"><a class="result__a" href=\'https://example.com/single\'>Single &unknown; &#0; &#X41;</a></div>',
    ].join('\n')
    expect(parseResultsPage(html, PAGE_URL)).toEqual({
      kind: 'results',
      results: [{ url: 'https://example.com/single', title: 'Single &unknown; &#0; A' }],
    })
  })
})
