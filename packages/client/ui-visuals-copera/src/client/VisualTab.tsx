/** The right Sidebar tab that shows one visual at the pane's full size. */
import type { ReactNode } from 'react'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { ThemeSnapshot } from '@deepseek-ai/dsh-client-ui-theme/client'
import { fenceKind } from './VisualFence.tsx'
import { VisualFrame } from './VisualFrame.tsx'
import css from './Visual.module.css'

/** Tab kind, also the `SidebarRightTabParamsMap` key. */
export const VISUAL_TAB_KIND = 'copera-visual'

/** Navigation parameters of a visual tab: the fence as it settled. */
export interface VisualTabParams {
  readonly lang: string
  readonly code: string
}

/** What the plugin binds for the tab body. */
export interface VisualTabInjected {
  readonly hooks: { readonly theme: HostObservable<ThemeSnapshot> }
}

/** Props of {@link VisualTab}. */
export type VisualTabProps = PropsRuntime<'sidebar.right.pane.tab'> & PropsLocale<'visuals'> & InjectFace<VisualTabInjected>

/**
 * Show the visual the tab was opened with. Parameters are not persisted, so a tab restored after a reload explains
 * that the visual must be opened again.
 * @param props - tab navigation, copy and theme.
 * @returns the filling frame, or the expired state.
 */
export function VisualTab({ useTabInfo, useTheme, t }: VisualTabProps): ReactNode {
  const params = useTabInfo().tab.navigation.params
  const colorScheme = useTheme(theme => theme.active.colorScheme)
  const themeRevision = useTheme(theme => theme.revision)
  const visual = params !== undefined && 'lang' in params && 'code' in params ? params : undefined
  const kind = visual === undefined ? undefined : fenceKind(visual.lang.toLowerCase())
  return <section className={css.panel} aria-label={t('panel.title')} data-visual-panel>
    {visual === undefined || kind === undefined
      ? <p className={css.status} role="status">{t('panel.expired')}</p>
      : <VisualFrame kind={kind} code={visual.code} colorScheme={colorScheme} themeRevision={themeRevision} title={t('frame')} fill />}
  </section>
}

/**
 * The tab title.
 * @param props - copy.
 * @returns the localized title.
 */
export function VisualTabTitle({ t }: PropsLocale<'visuals'>): ReactNode {
  return <>{t('panel.title')}</>
}
