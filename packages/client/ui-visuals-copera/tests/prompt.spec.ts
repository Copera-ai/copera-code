/** Host half: the visual guidance is one fixed system-prompt section, present only while the plugin is mounted. */
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import { Context } from '@deepseek-ai/cordis'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import { afterEach, describe, expect, it } from 'vitest'
import { apply, inject, name } from '../src/index.ts'
import { VISUALS_PROMPT, VISUALS_SECTION } from '../src/prompt.ts'

let ctx: Context | undefined

afterEach(async () => {
  await ctx?.fiber.dispose()
  ctx = undefined
})

describe('inline visual guidance', () => {
  it('registers the section only while mounted', async () => {
    ctx = new Context()
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(SystemPrompt, { personaPrefix: '' })
    const mounted = ctx.plugin({ name, apply, inject })
    await mounted.await()

    const sections = (await ctx.systemPrompt.assemble()).sections
    const section = sections.find(entry => entry.name === VISUALS_SECTION)
    expect(section?.text).toMatchInlineSnapshot(`"This chat renders two fenced block languages as sandboxed previews: \`\`\`visual for one self-contained SVG (start with <svg viewBox="...">) and \`\`\`visual-html for a small HTML document with inline CSS and JavaScript. Use one when a picture explains faster than prose: a chart of numbers you already have, a small diagram or flow, a side-by-side comparison, or a quick interface mockup. Keep the surrounding explanation short, and answer in ordinary Markdown when the result is mainly text, commands, or code changes. Previews cannot load anything from the network, so inline every style, script, image, and value. Color with the CSS variables --visual-fg, --visual-muted, --visual-border, --visual-accent, and --visual-series-1 through --visual-series-6 so the preview follows the light or dark theme. A preview lives only in this chat. When the user wants to keep or share the result, or asks to save it to Copera, create it in Copera with the copera skill instead."`)
    expect(VISUALS_PROMPT.split(/\s+/).length).toBeLessThanOrEqual(150)

    await mounted.dispose()
    expect((await ctx.systemPrompt.assemble()).sections.find(entry => entry.name === VISUALS_SECTION)).toBeUndefined()
  })
})
