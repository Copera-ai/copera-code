/** The `visual` and `visual-html` fence layer: source while streaming, then the framed visual under a small header. */
import type { ReactNode } from 'react'
import {
  IconCheckOutlineRegular, IconCopyOutlineRegular, IconRightUpOutlineRegular, Tooltip, useClipboardCopy,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { HocShare, HostObservable, InjectFace, PropsLocale, PropsRuntime, SlotMap } from '@deepseek-ai/dsh-client-ui-slots'
import type { ThemeSnapshot } from '@deepseek-ai/dsh-client-ui-theme/client'
import { VISUAL_FENCES, type VisualKind } from './document.ts'
import { VisualFrame } from './VisualFrame.tsx'
import css from './Visual.module.css'

/** What the plugin binds for every fence: the theme and the Sidebar opener. */
export interface VisualFenceInjected {
  readonly hooks: { readonly theme: HostObservable<ThemeSnapshot> }
  /**
   * Show the visual in a right Sidebar tab; the same body reveals its existing tab.
   * @param lang - the fence language.
   * @param code - the fence body.
   */
  readonly open: (lang: string, code: string) => void
}

/** Props of {@link VisualFenceLayer}. */
export type VisualFenceLayerProps = PropsRuntime<'conversation.chat.markdown.fence'>
  & HocShare<SlotMap['conversation.chat.markdown.fence']> & PropsLocale<'visuals'> & InjectFace<VisualFenceInjected>

/**
 * The kind a fence language selects.
 * @param lang - the lowercased fence language.
 * @returns the kind, or undefined for a language this package does not render.
 */
export function fenceKind(lang: string): VisualKind | undefined {
  return Object.hasOwn(VISUAL_FENCES, lang) ? VISUAL_FENCES[lang as keyof typeof VISUAL_FENCES] : undefined
}

/**
 * Render a settled fence as a visual; while it streams, or for a body that is only whitespace, keep the code block.
 * @param props - the fence, the inner code block, copy, theme and opener.
 * @returns the visual block or the inner content.
 */
export function VisualFenceLayer({ lang, code, streaming, children, t, useTheme, open }: VisualFenceLayerProps): ReactNode {
  const colorScheme = useTheme(theme => theme.active.colorScheme)
  const themeRevision = useTheme(theme => theme.revision)
  const { copied, onCopy } = useClipboardCopy(code)
  const kind = fenceKind(lang.toLowerCase())
  if (streaming || kind === undefined || code.trim() === '') return children
  const label = t(kind === 'svg' ? 'kind.svg' : 'kind.html')
  return <figure className={css.block} data-visual-block={kind}>
    <figcaption className={css.header}>
      <span className={css.label}>{label}</span>
      <span className={css.actions}>
        <Tooltip label={t('open')} side="bottom" delayMs={500}>
          <button type="button" className={css.action} aria-label={t('open')} data-visual-action="open" onClick={() => { open(lang, code) }}>
            <IconRightUpOutlineRegular />
          </button>
        </Tooltip>
        <Tooltip label={copied ? t('copied') : t('copy')} side="bottom" delayMs={500}>
          <button type="button" className={css.action} aria-label={copied ? t('copied') : t('copy')} data-visual-action="copy" onClick={onCopy}>
            {copied ? <IconCheckOutlineRegular /> : <IconCopyOutlineRegular />}
          </button>
        </Tooltip>
      </span>
    </figcaption>
    <VisualFrame kind={kind} code={code} colorScheme={colorScheme} themeRevision={themeRevision} title={t('frame')} />
  </figure>
}
