/** Host half of inline visuals: the model guidance; the renderers are the `./client` export. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-system-prompt'
import { VISUALS_PROMPT, VISUALS_SECTION } from './prompt.ts'

/** Stable Loader identity. */
export const name = 'ui-visuals-copera'

/** The prompt registry. */
export const inject = ['systemPrompt']

/**
 * Register the visual guidance after the shared file-delivery guidance, which it complements.
 * The system prompt records the section in the Session log on its first assembly and its retirement on unload.
 * @param ctx - context carrying the prompt registry.
 */
export function apply(ctx: Context): void {
  ctx.systemPrompt.section({
    name: VISUALS_SECTION,
    order: ctx.systemPrompt.getSectionOrder('DELIVERABLE_FILE_REFERENCES') + 10,
    text: VISUALS_PROMPT,
    retirement: `The instructions for ${VISUALS_SECTION} no longer apply.`,
  })
}
