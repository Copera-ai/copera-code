/** Model guidance for the inline visual fences this package renders. */

/** System-prompt section name, also the key of its admission record in the Session log. */
export const VISUALS_SECTION = 'ui:copera-visuals'

/** Static guidance: when a `visual` or `visual-html` block fits, how to write one, and when Copera fits instead. */
export const VISUALS_PROMPT = 'This chat renders two fenced block languages as sandboxed previews: ```visual for one self-contained SVG (start with <svg viewBox="...">) and ```visual-html for a small HTML document with inline CSS and JavaScript. '
  + 'Use one when a picture explains faster than prose: a chart of numbers you already have, a small diagram or flow, a side-by-side comparison, or a quick interface mockup. Keep the surrounding explanation short, and answer in ordinary Markdown when the result is mainly text, commands, or code changes. '
  + 'Previews cannot load anything from the network, so inline every style, script, image, and value. Color with the CSS variables --visual-fg, --visual-muted, --visual-border, --visual-accent, and --visual-series-1 through --visual-series-6 so the preview follows the light or dark theme. '
  + 'A preview lives only in this chat. When the user wants to keep or share the result, or asks to save it to Copera, create it in Copera with the copera skill instead.'
