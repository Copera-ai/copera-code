// @vitest-environment jsdom
/** Frame documents carry the policy first, drop redirects, and accept only well-formed height messages. */
import { describe, expect, it } from 'vitest'
import {
  FRAME_POLICY, MAX_INLINE_HEIGHT, SIZE_EVENT_TYPE, buildVisualDocument, documentPolicy, readSizeMessage, readVisualTheme,
  themeStyle, visualKey, type VisualTheme,
} from '../src/client/document.ts'

const theme: VisualTheme = { colorScheme: 'dark', tokens: { '--visual-fg': '#eee', '--visual-accent': '#7aaaff' } }

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html')
}

describe('content security policy', () => {
  it('locks network, frames, forms and base for both kinds and lets only the reporter run in SVG', () => {
    for (const directive of ["default-src 'none'", "connect-src 'none'", "frame-src 'none'", "form-action 'none'", "base-uri 'none'", 'img-src data: blob:']) {
      expect(FRAME_POLICY).toContain(directive)
      expect(documentPolicy('svg', 'n1')).toContain(directive)
    }
    expect(FRAME_POLICY).not.toMatch(/https?:|\*/)
    expect(documentPolicy('svg', 'n1')).toContain("script-src 'nonce-n1'")
    expect(documentPolicy('svg', 'n1')).not.toContain('unsafe-inline\'; script')
    expect(documentPolicy('html', 'n1')).toBe(FRAME_POLICY)
    expect(FRAME_POLICY).toContain("script-src 'unsafe-inline'")
  })
})

describe('frame document', () => {
  it('puts the policy, theme and reporter first in head, before content of a complete document', () => {
    const html = buildVisualDocument({
      kind: 'html', theme, frameId: 'frame-1', nonce: 'nonce-1',
      code: '<html><head><meta http-equiv="refresh" content="0;url=https://example.com"><base href="https://example.com/"><meta http-equiv="Content-Security-Policy" content="default-src *"><script>window.ran = 1</script></head><body><p>Hi</p></body></html>',
    })
    const doc = parse(html)
    const [policy, style, reporter, ...rest] = [...doc.head.children]
    expect(policy?.getAttribute('http-equiv')).toBe('Content-Security-Policy')
    expect(policy?.getAttribute('content')).toBe(FRAME_POLICY)
    expect(style?.tagName).toBe('STYLE')
    expect(reporter?.getAttribute('nonce')).toBe('nonce-1')
    expect(reporter?.textContent).toContain('"frame-1"')
    expect(rest.map(element => element.tagName)).toEqual(['SCRIPT'])
    expect(doc.querySelectorAll('base, meta[http-equiv="refresh"]')).toHaveLength(0)
    expect(doc.querySelectorAll('meta[http-equiv]')).toHaveLength(1)
    expect(doc.body.innerHTML).toBe('<p>Hi</p>')
  })

  it('places SVG markup in the body, removes a redirect written inside it, and uses the nonce policy', () => {
    const doc = parse(buildVisualDocument({
      kind: 'svg', theme, frameId: 'frame-2', nonce: 'abc',
      code: '</body><meta http-equiv="refresh" content="0;url=https://example.com"><svg viewBox="0 0 10 10"><circle r="4"/></svg>',
    }))
    expect(doc.head.firstElementChild?.getAttribute('content')).toBe(documentPolicy('svg', 'abc'))
    expect(doc.querySelectorAll('meta[http-equiv]')).toHaveLength(1)
    expect(doc.body.querySelector('svg circle')).not.toBeNull()
  })
})

describe('theme', () => {
  it('declares the scheme, the resolved variables and a series palette, and escapes angle brackets', () => {
    const css = themeStyle({ colorScheme: 'light', tokens: { '--visual-fg': '#111', '--visual-font': 'a</style><script>' } })
    expect(css).toContain('color-scheme: light')
    expect(css).toContain('--visual-fg: #111')
    expect(css).toContain('--visual-series-1:')
    expect(css).toContain('--visual-series-6:')
    expect(css).not.toContain('<')
  })

  it('reads application tokens from computed style and omits empty ones', () => {
    const element = document.createElement('div')
    element.style.setProperty('--dsw-alias-label-primary', ' #222 ')
    document.body.append(element)
    expect(readVisualTheme(element, 'light')).toEqual({ colorScheme: 'light', tokens: { '--visual-fg': '#222' } })
    element.remove()
  })
})

describe('height messages', () => {
  it('accepts only this frame id with a finite height, clamped to the maximum', () => {
    expect(readSizeMessage({ type: SIZE_EVENT_TYPE, id: 'f', height: 120.2 }, 'f', MAX_INLINE_HEIGHT)).toBe(121)
    expect(readSizeMessage({ type: SIZE_EVENT_TYPE, id: 'f', height: 99_999 }, 'f', MAX_INLINE_HEIGHT)).toBe(MAX_INLINE_HEIGHT)
    expect(readSizeMessage({ type: SIZE_EVENT_TYPE, id: 'f', height: -5 }, 'f', MAX_INLINE_HEIGHT)).toBe(0)
    for (const data of [null, 'x', { type: 'other', id: 'f', height: 1 }, { type: SIZE_EVENT_TYPE, id: 'g', height: 1 },
      { type: SIZE_EVENT_TYPE, id: 'f', height: '1' }, { type: SIZE_EVENT_TYPE, id: 'f', height: Number.NaN }, { type: SIZE_EVENT_TYPE, id: 'f' }]) {
      expect(readSizeMessage(data, 'f', MAX_INLINE_HEIGHT)).toBeUndefined()
    }
  })
})

describe('visual key', () => {
  it('is stable for one fence and differs by language or body', () => {
    expect(visualKey('visual', '<svg/>')).toBe(visualKey('visual', '<svg/>'))
    expect(visualKey('visual', '<svg/>')).not.toBe(visualKey('visual-html', '<svg/>'))
    expect(visualKey('visual', '<svg/>')).not.toBe(visualKey('visual', '<svg />'))
  })
})
