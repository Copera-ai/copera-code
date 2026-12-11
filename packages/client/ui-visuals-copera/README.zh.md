---
description: "Copera Code 内联可视化：在沙箱框架中渲染 visual 与 visual-html 聊天代码块，提供“在面板中打开”侧栏标签页，以及告诉模型何时使用它们的系统提示段落。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-visuals-copera

[English](README.md) | 中文

## 概述

模型可以用小型图表、示意图、对比或界面草图作答，聊天会就地显示。```` ```visual ```` 代码块包含一张 SVG 图像，```` ```visual-html ```` 代码块包含一个带内联 CSS 与 JavaScript 的小型 HTML 文档。每个可视化都在无网络访问的沙箱框架中渲染，跟随浅色或深色主题，并提供“在面板中打开”和“复制源码”。系统提示段落告诉模型何时使用可视化，何时改为在 Copera 中创建结果。

## 目录

- [使用此包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用此包

`copera` profile 通过 [`dsh-copera-app`](../../bundle/copera-app/README.zh.md) 挂载此行。其他组合可将它与 Chat、右侧栏和主题服务一起挂载；此行没有 Config：

```yaml
- id: ui-visuals-copera
  name: '@deepseek-ai/dsh-client-ui-visuals-copera'
```

消息流式输出期间，可视化代码块以普通代码块显示源码。消息完成后，代码块变为带框的可视化，上方标题栏显示其类型（可视化或交互式可视化）、“在面板中打开”和“复制源码”。“在面板中打开”会在右侧栏标签页中以完整尺寸显示可视化；再次打开同一代码块会显示已有标签页。正文只有空白的代码块保持为代码块。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

Host 入口通过 `ctx.systemPrompt.section` 以 `DELIVERABLE_FILE_REFERENCES` 顺序加 10 注册 `ui:copera-visuals` 段落，使其位于共享的文件交付指引之后。系统提示在首次组装时将该段落的准入记录写入 Session 日志，卸载后记录其停用通知。

浏览器入口在 `conversation.chat.markdown.fence` 插槽的 `visual` 与 `visual-html` 键下注册图层，注册 `copera-visual` 侧栏标签页类型及其 `sidebar.right.pane.tab` 正文与标题，并注册 `visuals` 语言命名空间。“在面板中打开”调用 `ctx.sidebarRight.openContent('copera-visual', { lang, code }, { key })`，其中 `key` 是语言与正文的哈希。标签页参数不会持久化，因此页面重新加载后恢复的标签页会提示用户从对话中重新打开可视化。

每个可视化都在使用 `srcdoc` 且恰好为 `sandbox="allow-scripts"` 的 `iframe` 中渲染。没有 `allow-same-origin` 时文档具有不透明来源，其脚本无法读取应用的 DOM、存储、Cookie 或 Remote 连接；没有 `allow-popups`、`allow-forms` 或 `allow-top-navigation` 时，它无法打开窗口、提交表单或导航应用。文档构建器解析代码块正文，移除所有 `base` 元素和所有带 `http-equiv` 的 `meta`，并在 `head` 最前面放置内容安全策略 `meta`：`default-src 'none'`、内联样式、`data:` 与 `blob:` 图像、字体和媒体，且不允许连接、框架、Worker、对象、表单或基础 URL。`visual-html` 文档可以运行其内联脚本；`visual` 文档只通过每个文档的 nonce 运行本包的高度上报脚本。`iframe` 还在其 `csp` 属性中携带 HTML 策略，Chromium 会对框架导航到的任何文档强制执行该策略。

上报脚本在正文高度变化时向父页面发送 `{ type: 'copera-visual/size', id, height }`。父页面只接受 `source` 为该框架窗口、`origin` 为 `null` 且 `id` 与当前文档随机 id 一致的消息；高度上限为 720 CSS 像素，超出部分在框架内滚动。在侧栏标签页中，框架改为填满面板。

主题样式根据框架周围计算出的应用令牌定义 `--visual-fg`、`--visual-muted`、`--visual-border`、`--visual-accent`、`--visual-surface`、`--visual-font` 与 `--visual-font-code`，为当前配色方案定义六个 `--visual-series-*` 图表颜色、`color-scheme` 以及透明画布。主题变化会重建文档，从而重新启动其脚本。

</details>

<a id="model-experience"></a>
## 模型体验

### 内联可视化指引

#### 模型看到的内容

每次组装都包含一个名为 `ui:copera-visuals` 的固定段落：

##### 内联可视化指引

```markdown
This chat renders two fenced block languages as sandboxed previews: ```visual for one self-contained SVG (start with <svg viewBox="...">) and ```visual-html for a small HTML document with inline CSS and JavaScript. Use one when a picture explains faster than prose: a chart of numbers you already have, a small diagram or flow, a side-by-side comparison, or a quick interface mockup. Keep the surrounding explanation short, and answer in ordinary Markdown when the result is mainly text, commands, or code changes. Previews cannot load anything from the network, so inline every style, script, image, and value. Color with the CSS variables --visual-fg, --visual-muted, --visual-border, --visual-accent, and --visual-series-1 through --visual-series-6 so the preview follows the light or dark theme. A preview lives only in this chat. When the user wants to keep or share the result, or asks to save it to Copera, create it in Copera with the copera skill instead.
```

#### Token 影响

挂载期间增加一个约 150 词的固定段落，不增加工具 schema 或额外模型请求。模型写出的可视化消耗其 SVG 或 HTML 的输出 token，这些文本保留在对话历史中。

#### KV Cache 影响

该段落在各轮之间保持在 9010 顺序位置。挂载、移除或修改它会改变组装后的提示前缀；它不增加逐轮变化的值。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- 框架的 `csp` 属性只由 Chromium 强制执行，桌面外壳和受支持的浏览器都使用 Chromium；在其他环境中 `meta` 策略只作用于第一个文档，因此 `visual-html` 脚本可能将自己的框架导航到网络地址。
- 侧栏标签页无法在页面重新加载后保留，因为承载可视化的标签页参数不会持久化。
- 主题变化会重新加载每个可见框架，因此交互式可视化会丢失其状态。
- 本包还没有以可视化作答的轮次的录制会话快照；Copera profile 不在快照测试框架中。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作背景 — 点击展开</summary>

无。

</details>
