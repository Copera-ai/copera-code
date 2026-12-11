/** One visual in an opaque-origin frame: scripts run, but nothing reaches the application or the network. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import {
  FRAME_POLICY, INITIAL_INLINE_HEIGHT, MAX_INLINE_HEIGHT, buildVisualDocument, readSizeMessage, readVisualTheme,
  type VisualKind, type VisualTheme,
} from './document.ts'
import css from './Visual.module.css'

/** Inputs of {@link VisualFrame}. */
export interface VisualFrameProps {
  readonly kind: VisualKind
  readonly code: string
  /** Active scheme; a change rebuilds the document with fresh theme values. */
  readonly colorScheme: 'light' | 'dark'
  /** Theme revision; a change rebuilds the document with fresh theme values. */
  readonly themeRevision: number
  /** Accessible frame title. */
  readonly title: string
  /** Fill the container instead of following the content height. */
  readonly fill?: boolean
}

/** The Chromium `csp` attribute, which React passes through but the DOM typings do not declare. */
const FRAME_CSP: Record<string, string> = { csp: FRAME_POLICY }

/**
 * A random token for frame ids and nonces; `getRandomValues` also works outside secure contexts.
 * @returns 32 hex digits.
 */
function randomToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * Render a fence body in a `sandbox="allow-scripts"` frame without `allow-same-origin`. Inline, the frame takes the
 * height its document reports, up to {@link MAX_INLINE_HEIGHT}; only messages from this frame's window, with the
 * opaque `null` origin and this document's id, are read.
 * @param props - kind, body, theme state, title and sizing mode.
 * @returns the frame.
 */
export function VisualFrame({ kind, code, colorScheme, themeRevision, title, fill = false }: VisualFrameProps): ReactNode {
  const host = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const [theme, setTheme] = useState<VisualTheme>()
  useLayoutEffect(() => {
    if (host.current !== null) setTheme(readVisualTheme(host.current, colorScheme))
  }, [colorScheme, themeRevision])
  const built = useMemo(() => {
    if (theme === undefined) return undefined
    const frameId = randomToken()
    return { frameId, html: buildVisualDocument({ kind, code, theme, frameId, nonce: randomToken() }) }
  }, [kind, code, theme])
  const [height, setHeight] = useState(INITIAL_INLINE_HEIGHT)
  const frameId = built?.frameId
  useEffect(() => {
    if (fill || frameId === undefined) return undefined
    const listener = (event: MessageEvent): void => {
      if (event.source === null || event.source !== frame.current?.contentWindow || event.origin !== 'null') return
      const next = readSizeMessage(event.data, frameId, MAX_INLINE_HEIGHT)
      if (next !== undefined) setHeight(next)
    }
    window.addEventListener('message', listener)
    return () => { window.removeEventListener('message', listener) }
  }, [fill, frameId])
  const style = fill ? undefined : { '--visual-frame-height': `${height}px` } as CSSProperties
  return <div ref={host} className={fill ? css.fillHost : css.inlineHost} style={style}>
    {built !== undefined && <iframe
      key={built.frameId} ref={frame} className={css.frame} srcDoc={built.html} sandbox="allow-scripts"
      referrerPolicy="no-referrer" title={title} data-visual-frame={kind} {...FRAME_CSP}
    />}
  </div>
}
