/**
 * Documents for the sandboxed visual frame: the content security policy, the theme variables, the
 * height reporter, and validation of the height messages the frame posts back.
 */

/** What a fence asks for: one SVG image (`visual`) or a small scripted HTML document (`visual-html`). */
export type VisualKind = 'svg' | 'html'

/** Fence languages this package renders, by the kind each selects. */
export const VISUAL_FENCES = { visual: 'svg', 'visual-html': 'html' } as const satisfies Record<string, VisualKind>

/** A fence language this package renders. */
export type VisualFence = keyof typeof VISUAL_FENCES

/** The `type` of the frame's height message. */
export const SIZE_EVENT_TYPE = 'copera-visual/size'

/** Inline frames never grow past this height; taller content scrolls inside the frame. */
export const MAX_INLINE_HEIGHT = 720

/** Height of an inline frame before its first report. */
export const INITIAL_INLINE_HEIGHT = 160

/**
 * Directives shared by both kinds: nothing leaves the frame and nothing but inline styles and
 * `data:`/`blob:` media loads into it. The `iframe` element also carries this policy as its `csp`
 * attribute, which Chromium enforces on every document the frame navigates to.
 */
const LOCKED_DIRECTIVES = "default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'"

/** The frame-level policy: any inline script may run, inside the opaque origin, without network access. */
export const FRAME_POLICY = `${LOCKED_DIRECTIVES}; script-src 'unsafe-inline'`

/**
 * The document policy for one kind. SVG runs only the height reporter, by nonce; HTML runs its own inline scripts.
 * @param kind - the fence's kind.
 * @param nonce - the reporter script's nonce.
 * @returns the `Content-Security-Policy` value for the document's first `meta` element.
 */
export function documentPolicy(kind: VisualKind, nonce: string): string {
  return kind === 'svg' ? `${LOCKED_DIRECTIVES}; script-src 'nonce-${nonce}'` : FRAME_POLICY
}

/** Theme variables the guidance names, with the application token each one reads. */
export const VISUAL_TOKENS = {
  '--visual-fg': '--dsw-alias-label-primary',
  '--visual-muted': '--dsw-alias-label-secondary',
  '--visual-border': '--dsw-alias-border-l2',
  '--visual-accent': '--dsw-alias-state-business-primary',
  '--visual-surface': '--dsw-alias-bg-layer-1',
  '--visual-font': '--dsw-font-family',
  '--visual-font-code': '--ds-font-family-code',
} as const

/** A theme variable the frame defines. */
export type VisualToken = keyof typeof VISUAL_TOKENS

/** Categorical chart colors by scheme; each reaches at least 3:1 contrast on its scheme's chat background. */
const SERIES = {
  light: ['#2f6fdb', '#d9822b', '#2a9d68', '#c2416b', '#7b5cd6', '#5f7186'],
  dark: ['#6f9fff', '#f2a65a', '#4fc597', '#ee6f97', '#a48cff', '#9aaabb'],
} as const

/** Theme values resolved from the embedding page. */
export interface VisualTheme {
  readonly colorScheme: 'light' | 'dark'
  /** Resolved value of each variable; an empty value is omitted. */
  readonly tokens: Readonly<Partial<Record<VisualToken, string>>>
}

/** Everything one frame document is built from. */
export interface VisualDocumentInput {
  readonly kind: VisualKind
  /** The fence body as the model wrote it. */
  readonly code: string
  readonly theme: VisualTheme
  /** Identifies this frame's height messages; random per document. */
  readonly frameId: string
  /** Nonce of the reporter script; random per document. */
  readonly nonce: string
}

/**
 * Resolve the theme variables from the element the frame is placed in.
 * @param element - an element inside the themed application tree.
 * @param colorScheme - the active scheme.
 * @returns the resolved theme.
 */
export function readVisualTheme(element: Element, colorScheme: 'light' | 'dark'): VisualTheme {
  const style = getComputedStyle(element)
  const tokens: Partial<Record<VisualToken, string>> = {}
  for (const [name, source] of Object.entries(VISUAL_TOKENS) as [VisualToken, string][]) {
    const value = style.getPropertyValue(source).trim()
    if (value !== '') tokens[name] = value
  }
  return { colorScheme, tokens }
}

/**
 * The theme style sheet: scheme, variables, a transparent canvas, and quiet defaults the content may override.
 * Values come from computed styles of the embedding page; `<` is escaped so a value cannot close the element.
 * @param theme - resolved theme values.
 * @returns CSS text.
 */
export function themeStyle(theme: VisualTheme): string {
  const declarations = [`color-scheme: ${theme.colorScheme}`]
  for (const [name, value] of Object.entries(theme.tokens)) declarations.push(`${name}: ${value}`)
  SERIES[theme.colorScheme].forEach((color, index) => declarations.push(`--visual-series-${index + 1}: ${color}`))
  const css = `:root { ${declarations.join('; ')} }\n`
    + 'html, body { margin: 0; padding: 0; background: transparent; }\n'
    + 'body { display: flow-root; color: var(--visual-fg, CanvasText); font: 14px/1.5 var(--visual-font, system-ui, sans-serif); }\n'
    + 'body > svg:only-child { display: block; max-width: 100%; height: auto; margin: 0 auto; }\n'
  return css.replaceAll('<', '\\3c ')
}

/**
 * The height reporter: posts the body height to the parent whenever it changes.
 * @param frameId - the id the parent matches.
 * @returns script text.
 */
export function reporterScript(frameId: string): string {
  return `(() => {
  const id = ${JSON.stringify(frameId)}
  let last = -1
  const post = () => {
    const height = Math.ceil(document.body.getBoundingClientRect().height)
    if (height === last) return
    last = height
    parent.postMessage({ type: ${JSON.stringify(SIZE_EVENT_TYPE)}, id, height }, '*')
  }
  const start = () => { new ResizeObserver(post).observe(document.body); post() }
  if (document.body) start()
  else addEventListener('DOMContentLoaded', start)
})()`
}

/**
 * Build the frame document. The content is parsed as HTML; `base` and every `http-equiv` `meta` are removed, so the
 * content cannot redirect the frame or relax the policy, and the policy, the theme style and the reporter are placed
 * first in `head`, before any content element.
 * @param input - kind, fence body, theme, frame id and nonce.
 * @returns a complete HTML document for `srcdoc`.
 */
export function buildVisualDocument(input: VisualDocumentInput): string {
  const { kind, code, theme, frameId, nonce } = input
  const parsed = new DOMParser().parseFromString(kind === 'svg' ? `<!doctype html><body>${code}</body>` : code, 'text/html')
  for (const element of parsed.querySelectorAll('base, meta[http-equiv]')) element.remove()
  const policy = parsed.createElement('meta')
  policy.setAttribute('http-equiv', 'Content-Security-Policy')
  policy.setAttribute('content', documentPolicy(kind, nonce))
  const style = parsed.createElement('style')
  style.textContent = themeStyle(theme)
  const reporter = parsed.createElement('script')
  reporter.setAttribute('nonce', nonce)
  reporter.textContent = reporterScript(frameId)
  parsed.head.prepend(policy, style, reporter)
  return `<!doctype html>${parsed.documentElement.outerHTML}`
}

/**
 * Read a height message from the frame. The caller has already matched `event.source` to the frame's window.
 * @param data - the message data, untrusted.
 * @param frameId - the id this frame's document carries.
 * @param max - the largest height the frame may take.
 * @returns the reported height clamped to `[0, max]`, or undefined for anything else.
 */
export function readSizeMessage(data: unknown, frameId: string, max: number): number | undefined {
  if (typeof data !== 'object' || data === null) return undefined
  if (!('type' in data) || data.type !== SIZE_EVENT_TYPE) return undefined
  if (!('id' in data) || data.id !== frameId) return undefined
  if (!('height' in data) || typeof data.height !== 'number' || !Number.isFinite(data.height)) return undefined
  return Math.min(Math.max(0, Math.ceil(data.height)), max)
}

/**
 * A short stable key for a fence body, so reopening the same visual reveals its existing tab.
 * @param lang - the fence language.
 * @param code - the fence body.
 * @returns an FNV-1a hash in base 36.
 */
export function visualKey(lang: string, code: string): string {
  let hash = 0x811c9dc5
  const text = `${lang}\n${code}`
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}
