// @vitest-environment jsdom
/** The fence layer keeps source while streaming, frames a settled body without same-origin access, and sizes it from its own frame only. */
import type { ComponentProps } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { ThemeSnapshot } from '@deepseek-ai/dsh-client-ui-theme/client'
import { FRAME_POLICY, MAX_INLINE_HEIGHT, SIZE_EVENT_TYPE } from '../src/client/document.ts'
import { VisualFenceLayer } from '../src/client/VisualFence.tsx'
import { VisualTab, type VisualTabParams } from '../src/client/VisualTab.tsx'
import { en } from '../src/client/locales.ts'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

type FenceProps = ComponentProps<typeof VisualFenceLayer>
const snapshot: ThemeSnapshot = {
  preference: 'dark', fontSizes: { text: 14, code: 11, terminal: 13 }, fontFamilies: { text: '', code: '', terminal: '' },
  active: { id: 'dark', colorScheme: 'dark', tokens: {} }, themes: [], revision: 1,
}

function fenceProps(overrides: Partial<FenceProps> = {}): FenceProps {
  return {
    lang: 'visual', code: '<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>', streaming: false,
    children: <pre data-source>source</pre>, t: makeTranslate(en), open: vi.fn(),
    useTheme: selector => selector(snapshot),
    ...overrides,
  } as FenceProps
}

it('shows the inner code block while streaming, for an empty body, and for a language it does not render', () => {
  for (const overrides of [{ streaming: true }, { code: '  \n' }, { lang: 'svg' }]) {
    const { container, unmount } = render(<VisualFenceLayer {...fenceProps(overrides)} />)
    expect(container.querySelector('[data-source]')).not.toBeNull()
    expect(container.querySelector('iframe')).toBeNull()
    unmount()
  }
})

it('frames a settled body in an opaque-origin sandbox and opens or copies it from the header', () => {
  const props = fenceProps({ lang: 'visual-html', code: '<p>Chart</p>' })
  const writeText = vi.fn(async () => {})
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  const { container } = render(<VisualFenceLayer {...props} />)
  const frame = container.querySelector('iframe')!
  expect(frame.getAttribute('sandbox')).toBe('allow-scripts')
  expect(frame.getAttribute('csp')).toBe(FRAME_POLICY)
  expect(frame.getAttribute('title')).toBe(en.frame)
  expect(frame.getAttribute('srcdoc')).toContain('<p>Chart</p>')
  expect(screen.getByText(en['kind.html'])).not.toBeNull()
  fireEvent.click(screen.getByRole('button', { name: en.open }))
  expect(props.open).toHaveBeenCalledWith('visual-html', '<p>Chart</p>')
  fireEvent.click(screen.getByRole('button', { name: en.copy }))
  expect(writeText).toHaveBeenCalledWith('<p>Chart</p>')
})

it('takes the height its own frame reports and ignores other windows, origins and ids', () => {
  const { container } = render(<VisualFenceLayer {...fenceProps()} />)
  const frame = container.querySelector('iframe')!
  const host = frame.parentElement!
  const frameId = /const id = "([0-9a-f]+)"/.exec(frame.getAttribute('srcdoc') ?? '')?.[1]
  expect(frameId).toMatch(/^[0-9a-f]{32}$/)
  const post = (data: unknown, source: MessageEventSource | null, origin = 'null') => {
    act(() => { window.dispatchEvent(new MessageEvent('message', { data, source, origin })) })
  }
  const height = () => host.style.getPropertyValue('--visual-frame-height')
  const initial = height()
  post({ type: SIZE_EVENT_TYPE, id: frameId, height: 300 }, window)
  post({ type: SIZE_EVENT_TYPE, id: frameId, height: 300 }, frame.contentWindow, 'https://example.com')
  post({ type: SIZE_EVENT_TYPE, id: 'other', height: 300 }, frame.contentWindow)
  expect(height()).toBe(initial)
  post({ type: SIZE_EVENT_TYPE, id: frameId, height: 300 }, frame.contentWindow)
  expect(height()).toBe('300px')
  post({ type: SIZE_EVENT_TYPE, id: frameId, height: 50_000 }, frame.contentWindow)
  expect(height()).toBe(`${MAX_INLINE_HEIGHT}px`)
})

it('fills the Sidebar tab with the opened visual and explains a tab restored without it', () => {
  const tabProps = (params: VisualTabParams | undefined) => ({
    useTabInfo: () => ({ tab: { navigation: { params } } }),
    useTheme: (selector: (value: ThemeSnapshot) => unknown) => selector(snapshot),
    t: makeTranslate(en),
  }) as ComponentProps<typeof VisualTab>
  const { container, unmount } = render(<VisualTab {...tabProps({ lang: 'visual', code: '<svg/>' })} />)
  expect(container.querySelector('iframe')?.getAttribute('sandbox')).toBe('allow-scripts')
  unmount()
  render(<VisualTab {...tabProps(undefined)} />)
  expect(screen.getByRole('status').textContent).toBe(en['panel.expired'])
})
