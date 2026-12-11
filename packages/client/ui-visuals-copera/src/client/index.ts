/** Browser entry of inline visuals: the fence layers, the Sidebar tab type and its body, and their copy. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { ThemeSnapshot } from '@deepseek-ai/dsh-client-ui-theme/client'
import type { HostObservable } from '@deepseek-ai/dsh-client-ui-slots'
import { visualKey } from './document.ts'
import { VisualFenceLayer, type VisualFenceInjected } from './VisualFence.tsx'
import { VISUAL_TAB_KIND, VisualTab, VisualTabTitle, type VisualTabInjected, type VisualTabParams } from './VisualTab.tsx'
import { de, en, es, fr, ja, pt, ru, zh, type VisualsKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Inline visual header, frame and Sidebar tab copy. */
    visuals: VisualsKey
  }
}

declare module '@deepseek-ai/dsh-client-ui-sidebar-right/client' {
  interface SidebarRightTabParamsMap {
    /** The settled fence a visual tab shows. */
    'copera-visual': VisualTabParams
  }
}

/** Locale namespace. */
const NS = 'visuals'

/** Tab type identity and the key its body and title register under. */
const TAB_ID = '@deepseek-ai/dsh-client-ui-visuals-copera/panel'

/** Required services (cordis fiber inject). */
export const inject = ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs', 'theme']

/**
 * Register the copy, one fence layer per visual language, and the Sidebar tab, for the plugin lifetime.
 * @param ctx - Client plugin context.
 */
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { en, zh, ja, es, fr, de, ru, pt }), 'ui-visuals-copera: locale')
  const theme: HostObservable<ThemeSnapshot> = {
    getSnapshot: () => ctx.theme.getTheme(),
    subscribe: listener => ctx.on('theme/change', listener),
  }
  const t = ctx.locale.bind(NS)
  const fence: VisualFenceInjected = {
    hooks: { theme },
    open: (lang, code) => {
      ctx.sidebarRight.openContent(VISUAL_TAB_KIND, { lang, code }, { key: visualKey(lang, code) })
    },
  }
  // Ids stay literal so the Client slot catalog can name each occupied layer.
  ctx.effect(() => ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
    name: 'conversation.chat.markdown.fence', key: 'visual', id: '@deepseek-ai/dsh-client-ui-visuals-copera/fence/visual',
    locale: NS, inject: (): VisualFenceInjected => fence,
  }, VisualFenceLayer)), 'ui-visuals-copera: visual fence')
  ctx.effect(() => ctx.slots.inject('conversation.chat.markdown.fence', () => ctx.slots.register({
    name: 'conversation.chat.markdown.fence', key: 'visual-html', id: '@deepseek-ai/dsh-client-ui-visuals-copera/fence/visual-html',
    locale: NS, inject: (): VisualFenceInjected => fence,
  }, VisualFenceLayer)), 'ui-visuals-copera: visual-html fence')
  ctx.effect(() => ctx.sidebarRightTabs.register({
    id: TAB_ID, kind: VISUAL_TAB_KIND, priority: 'builtin', title: () => t('panel.title'),
  }), 'ui-visuals-copera: tab type')
  const tab: VisualTabInjected = { hooks: { theme } }
  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
    name: 'sidebar.right.pane.tab', key: TAB_ID, locale: NS, inject: (): VisualTabInjected => tab,
  }, VisualTab)), 'ui-visuals-copera: tab body')
  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
    name: 'sidebar.right.pane.tab.title', key: TAB_ID, locale: NS,
  }, VisualTabTitle)), 'ui-visuals-copera: tab title')
}
