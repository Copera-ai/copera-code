/**
 * The browser entry registers both fence layers, the tab type and its seats, opens visuals by content key, and removes
 * everything on unload.
 */
import { Context } from '@deepseek-ai/cordis'
import { SidebarRightTabRegistry } from '@deepseek-ai/dsh-client-ui-sidebar-right/src/client/tab-registry.ts'
import { expect, it, onTestFinished, vi } from 'vitest'
import { visualKey } from '../src/client/document.ts'
import { apply, inject } from '../src/client/index.ts'
import { de, en, es, fr, ja, pt, ru, zh } from '../src/client/locales.ts'
import { VisualFenceLayer, type VisualFenceInjected } from '../src/client/VisualFence.tsx'
import { VISUAL_TAB_KIND, VisualTab, VisualTabTitle } from '../src/client/VisualTab.tsx'

interface Recorded {
  readonly name: string
  readonly key: string
  readonly id?: string
  readonly locale?: string
  readonly inject?: () => unknown
  readonly component: unknown
}

it('registers fence layers, the tab type and its seats, opens by content key and removes every registration on unload', async () => {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  const tabs = new SidebarRightTabRegistry(ctx)
  const registered: Recorded[] = []
  const slots = {
    inject: vi.fn((_name: string, register: () => () => void) => register()),
    register: vi.fn((options: Omit<Recorded, 'component'>, component: unknown) => {
      const entry: Recorded = { ...options, component }
      registered.push(entry)
      return () => { registered.splice(registered.indexOf(entry), 1) }
    }),
  }
  const dictionaries = new Map<string, unknown>()
  const locale = {
    bind: () => (key: string) => key,
    register: vi.fn((ns: string, dicts: unknown) => {
      dictionaries.set(ns, dicts)
      return () => { dictionaries.delete(ns) }
    }),
  }
  const openContent = vi.fn()
  ctx.provide('sidebarRightTabs', tabs as never)
  ctx.provide('sidebarRight', { openContent } as never)
  ctx.provide('slots', slots as never)
  ctx.provide('locale', locale as never)
  ctx.provide('theme', { getTheme: vi.fn() } as never)
  const fiber = ctx.plugin({ inject, apply })
  await fiber.await()

  expect(dictionaries.get('visuals')).toEqual({ en, zh, ja, es, fr, de, ru, pt })
  expect(registered.map(entry => [entry.name, entry.key, entry.component])).toEqual([
    ['conversation.chat.markdown.fence', 'visual', VisualFenceLayer],
    ['conversation.chat.markdown.fence', 'visual-html', VisualFenceLayer],
    ['sidebar.right.pane.tab', '@deepseek-ai/dsh-client-ui-visuals-copera/panel', VisualTab],
    ['sidebar.right.pane.tab.title', '@deepseek-ai/dsh-client-ui-visuals-copera/panel', VisualTabTitle],
  ])
  expect(tabs.get(VISUAL_TAB_KIND)?.title('')).toBe('panel.title')

  const face = registered[0]!.inject!() as VisualFenceInjected
  face.open('visual', '<svg/>')
  expect(openContent).toHaveBeenCalledWith(VISUAL_TAB_KIND, { lang: 'visual', code: '<svg/>' }, { key: visualKey('visual', '<svg/>') })

  await fiber.dispose()
  expect(registered).toEqual([])
  expect(dictionaries.size).toBe(0)
  expect(tabs.get(VISUAL_TAB_KIND)).toBeUndefined()
})
