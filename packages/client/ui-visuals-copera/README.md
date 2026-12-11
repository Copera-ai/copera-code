---
description: "Copera Code inline visuals: visual and visual-html Chat fences rendered in a sandboxed frame, an Open in panel Sidebar tab, and the system-prompt section that tells the model when to use them."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-visuals-copera

English | [中文](README.zh.md)

## Summary

The model can answer with a small chart, diagram, comparison, or interface mockup that the Chat shows in place. A ```` ```visual ```` fence holds one SVG image and a ```` ```visual-html ```` fence holds a small HTML document with inline CSS and JavaScript. Each renders in a sandboxed frame without network access, follows the light or dark theme, and offers Open in panel and Copy source. A system-prompt section tells the model when to use a visual and when to create the result in Copera instead.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

The `copera` profile mounts the row through [`dsh-copera-app`](../../bundle/copera-app/README.md). Another composition mounts it beside Chat, the right Sidebar, and the theme service; the row has no Config:

```yaml
- id: ui-visuals-copera
  name: '@deepseek-ai/dsh-client-ui-visuals-copera'
```

While a message streams, a visual fence shows its source as an ordinary code block. Once the message settles, the block becomes a framed visual under a header with its kind (Visual or Interactive visual), Open in panel, and Copy source. Open in panel shows the visual at full size in a right Sidebar tab; opening the same fence again reveals the existing tab. A fence whose body is only whitespace stays a code block.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The Host entry registers the `ui:copera-visuals` section through `ctx.systemPrompt.section` at the `DELIVERABLE_FILE_REFERENCES` order plus 10, so it follows the shared file-delivery guidance. The system prompt records the section's admission in the Session log on its first assembly and records its retirement notice after unload.

The browser entry registers a layer under the `visual` and `visual-html` keys of the `conversation.chat.markdown.fence` slot, the `copera-visual` Sidebar tab type with its `sidebar.right.pane.tab` body and title, and the `visuals` locale namespace. Open in panel calls `ctx.sidebarRight.openContent('copera-visual', { lang, code }, { key })`, where `key` is a hash of the language and body. Tab parameters are not persisted, so a tab restored after a page reload asks the user to open the visual again from the conversation.

Each visual renders in an `iframe` with `srcdoc` and exactly `sandbox="allow-scripts"`. Without `allow-same-origin` the document has an opaque origin, so its scripts cannot read the application's DOM, storage, cookies, or Remote connection, and without `allow-popups`, `allow-forms`, or `allow-top-navigation` it cannot open windows, submit forms, or navigate the application. The document builder parses the fence body, removes every `base` element and every `meta` with `http-equiv`, and places a Content Security Policy `meta` first in `head`: `default-src 'none'`, inline styles, `data:` and `blob:` images, fonts and media, and no connections, frames, workers, objects, forms, or base URL. A `visual-html` document may run its inline scripts; a `visual` document runs only the package's height reporter, through a per-document nonce. The `iframe` also carries the HTML policy in its `csp` attribute, which Chromium enforces on any document the frame navigates to.

The reporter posts `{ type: 'copera-visual/size', id, height }` to the parent whenever the body height changes. The parent accepts a message only when its `source` is that frame's window, its `origin` is `null`, and its `id` matches the random id of the current document; the height is clamped to 720 CSS pixels, beyond which the frame scrolls. In the Sidebar tab the frame fills the pane instead.

The theme style defines `--visual-fg`, `--visual-muted`, `--visual-border`, `--visual-accent`, `--visual-surface`, `--visual-font`, and `--visual-font-code` from the computed application tokens around the frame, six `--visual-series-*` chart colors for the active scheme, `color-scheme`, and a transparent canvas. A theme change rebuilds the document, which restarts its scripts.

</details>

<a id="model-experience"></a>
## Model Experience

### Inline visual guidance

#### What the model sees

Each assembly includes one fixed paragraph named `ui:copera-visuals`:

##### Inline visual guidance

```markdown
This chat renders two fenced block languages as sandboxed previews: ```visual for one self-contained SVG (start with <svg viewBox="...">) and ```visual-html for a small HTML document with inline CSS and JavaScript. Use one when a picture explains faster than prose: a chart of numbers you already have, a small diagram or flow, a side-by-side comparison, or a quick interface mockup. Keep the surrounding explanation short, and answer in ordinary Markdown when the result is mainly text, commands, or code changes. Previews cannot load anything from the network, so inline every style, script, image, and value. Color with the CSS variables --visual-fg, --visual-muted, --visual-border, --visual-accent, and --visual-series-1 through --visual-series-6 so the preview follows the light or dark theme. A preview lives only in this chat. When the user wants to keep or share the result, or asks to save it to Copera, create it in Copera with the copera skill instead.
```

#### Token effect

One fixed paragraph of about 150 words while mounted, with no tool schema or extra model request. A visual the model writes costs the output tokens of its SVG or HTML, and that text stays in the conversation history.

#### KV Cache effect

The paragraph stays at order 9010 across turns. Mounting, removing, or changing it changes the assembled prompt prefix; it adds no per-turn values.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- The frame's `csp` attribute is enforced only by Chromium, which both the desktop shell and the supported browsers use; elsewhere the `meta` policy applies to the first document only, so a `visual-html` script could navigate its own frame to a network address.
- A Sidebar tab does not survive a page reload, because the tab parameters that carry the visual are not persisted.
- A theme change reloads each visible frame, so an interactive visual loses its state.
- The package has no recorded-session snapshot of a turn that answers with a visual yet; the Copera profile is not part of the snapshot harness.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
