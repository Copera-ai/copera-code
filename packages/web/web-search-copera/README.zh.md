---
description: "Copera Code 中 ctx.web 的免密钥 DuckDuckGo 搜索提供方：端点、限制、失败与 web_search 的返回内容。"
kind: "package-reference"
---

# @deepseek-ai/dsh-web-search-copera

[English](README.md) | 中文

## 概述

向 Web 服务（`ctx.web`）注册 `duckduckgo` 搜索提供方，使 Copera Code 中的 `web_search` 工具无需账号或 API 密钥即可使用。每次搜索把查询提交到 DuckDuckGo 的无 JavaScript HTML 端点，并把自然结果解析为标题、URL 与摘要来源。广告与 DuckDuckGo 自身的链接会被丢弃。端点、超时、结果上限、页面大小上限与 `User-Agent` 均可配置。被限流的搜索以 `WEB_SEARCH_RATE_LIMITED` 失败。

## 目录

- [使用本包](#use-this-package)
- [实现说明](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

<a id="use-this-package"></a>
## 使用本包

把提供方与 Web 服务一起挂载。没有其他可用搜索提供方时它会被自动选中；Copera Code 包还在 `web` 行上用 `searchProvider: duckduckgo` 固定它。

```yaml
- id: web-search-copera
  name: '@deepseek-ai/dsh-web-search-copera'
```

| 字段 | 默认值 | 含义 |
|---|---|---|
| `endpoint` | `https://html.duckduckgo.com/html/` | 查询表单提交到的 HTTP(S) URL |
| `timeoutMs` | `20,000` | 单次搜索的超时，涵盖请求与页面读取 |
| `maxResults` | `10` | 每次搜索的最多来源数；请求自身的 `maxResults` 可以把它调低 |
| `maxResponseBytes` | `2,000,000` | 结果页面的最大字节数；更大的页面会失败 |
| `userAgent` | `Mozilla/5.0 copera-code` | 每个请求的 `User-Agent` 头 |

无效取值会让插件在加载时失败：不是绝对 HTTP(S) URL 的端点、非正或超出范围的超时、非整数或非正的结果上限、非正的页面上限，以及空的 `User-Agent`。Copera Code 包把 `userAgent` 设为 `Mozilla/5.0 copera-code/<DSH_COPERA_PRODUCT_VERSION>`。

搜索返回的 `WebSearchSource` 带有 `url`，页面提供时还带有 `title` 与 `snippet`，按 DuckDuckGo 的顺序排列且没有重复 URL；它从不返回答案文本，`truncated` 为 false。去掉首尾空白后为空的查询不发请求，直接返回空来源。失败时抛出 `WebError`：

| 代码 | 原因 |
|---|---|
| `WEB_SEARCH_RATE_LIMITED` | DuckDuckGo 返回了机器人验证页面或 HTTP 429 |
| `WEB_SEARCH_TIMEOUT` | 搜索超过了 `timeoutMs` |
| `WEB_ABORTED` | 调用方取消了搜索 |
| `WEB_PROVIDER_ERROR` | 其他非 2xx 状态、超过 `maxResponseBytes` 的页面、没有可识别结果的页面，或传输失败（消息中写明底层错误） |

<a id="understand-the-implementation"></a>
## 实现说明

`src/provider.ts` 中的 `DuckDuckGoSearchProvider` 通过 undici 的 `fetch` 以表单提交 `q=<query>`，不指定显式 dispatcher，因此进程级代理策略生效；一个截止时间同时覆盖请求与按字节上限进行的正文读取。`src/parse.ts` 中的 `parseResultsPage` 不依赖 HTML 解析库读取页面：它检查验证页面标记，在每个带 `result` 类名的 `div` 处切分页面，跳过 `result--ad` 与 `result--no-result` 块，并读取每个块的 `result__a` 标题链接与 `result__snippet` 元素。经由 DuckDuckGo `/l/?uddg=` 重定向的链接解析为其 `uddg` 目标；不是 HTTP(S) 或仍指向 DuckDuckGo 的链接会被丢弃。文本会去掉标签、解码数字与常见命名字符引用，并合并空白。既没有结果链接也没有无结果标记的页面会被报告为无法识别，而不是返回空列表。

<a id="further-exploration"></a>
## 延伸阅读

[Web 服务](../web/README.zh.md) · [web_search 与 web_fetch 工具](../tool-web/README.zh.md) · [Web 子系统](../../../docs/subsystems/web.zh.md)

<a id="model-experience"></a>
## 模型体验

### 搜索结果

#### 模型看到的内容

`dsh-tool-web` 的 `web_search` 工具在其外部内容提示与引用来源提示之下，把每个来源渲染为 `- [title](url) — snippet`；没有标题的来源显示其主机名。失败以带有本提供方消息的工具错误到达模型，例如要求稍候再搜索的限流文本。

#### Token 影响

每个查询最多增加 `maxResults` 行来源，在 `dsh-tool-web` 默认值下最多 10 行；DuckDuckGo 摘要为一到两句，因此一个查询大约为工具结果增加 400 到 900 个 token。

#### KV Cache 影响

搜索结果只以工具结果的形式出现在已缓存前缀之后，因此本包不改变之前轮次的缓存复用。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

- DuckDuckGo 按网络对客户端限流，并对不以 `Mozilla/5.0` 开头或包含 `compatible;` 的客户端标识返回机器人验证页面；被限流的网络会持续得到 `WEB_SEARCH_RATE_LIMITED`，直到 DuckDuckGo 解除限制，在 Copera 搜索路由上线之前没有备用提供方。
- 解析依赖 DuckDuckGo 的 HTML 类名（`result`、`result__a`、`result__snippet`、`result--ad`、`result--no-result`）；页面布局变化会让搜索以 `WEB_PROVIDER_ERROR` 失败，直到解析器更新。
- 只读取第一页结果，因此一次搜索最多返回约 10 个来源，也不发送地区、语言、日期或安全搜索参数。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

`tests/fixtures/` 下的夹具是 2026-12-10 录制的 DuckDuckGo 页面（`results.html`、`no-results.html`、`anomaly.html`），已去除行尾空白；另有手写的 `redirects.html`，覆盖旧的 `uddg` 重定向布局与广告。

</details>
