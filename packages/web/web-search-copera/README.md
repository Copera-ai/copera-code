---
description: "Keyless DuckDuckGo search provider for ctx.web in Copera Code: endpoint, limits, failures, and what web_search returns."
kind: "package-reference"
---

# @deepseek-ai/dsh-web-search-copera

English | [中文](README.zh.md)

## Summary

Register the `duckduckgo` search provider with the web service (`ctx.web`), so the `web_search` tool works in Copera Code without an account or API key. Each search posts the query to DuckDuckGo's no-JavaScript HTML endpoint and parses the organic results into title, URL, and snippet sources. Ads and DuckDuckGo's own links are dropped. The endpoint, timeout, result cap, page-size cap, and `User-Agent` are configurable. A throttled search fails with `WEB_SEARCH_RATE_LIMITED`.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

<a id="use-this-package"></a>
## Use this package

Mount the provider beside the web service. With no other usable search provider it is selected automatically; the Copera Code bundle also pins it with `searchProvider: duckduckgo` on the `web` row.

```yaml
- id: web-search-copera
  name: '@deepseek-ai/dsh-web-search-copera'
```

| Field | Default | Meaning |
|---|---|---|
| `endpoint` | `https://html.duckduckgo.com/html/` | HTTP(S) URL the query form is posted to |
| `timeoutMs` | `20,000` | Timeout of one search, covering the request and the page read |
| `maxResults` | `10` | Maximum sources per search; the request's own `maxResults` can lower it |
| `maxResponseBytes` | `2,000,000` | Maximum results-page size; a larger page fails |
| `userAgent` | `Mozilla/5.0 copera-code` | `User-Agent` header of every request |

Invalid values fail the plugin at load: an endpoint that is not an absolute HTTP(S) URL, a non-positive or out-of-range timeout, a non-integer or non-positive result cap, a non-positive page cap, or an empty `User-Agent`. The Copera Code bundle sets `userAgent` to `Mozilla/5.0 copera-code/<DSH_COPERA_PRODUCT_VERSION>`.

A search returns `WebSearchSource`s with `url`, and `title` and `snippet` when the page has them, in DuckDuckGo's order and without duplicate URLs; it never returns answer text, and `truncated` is false. A query that is empty after trimming returns no sources without a request. Failures throw `WebError`:

| Code | Cause |
|---|---|
| `WEB_SEARCH_RATE_LIMITED` | DuckDuckGo answered with its bot-challenge page or HTTP 429 |
| `WEB_SEARCH_TIMEOUT` | The search outlived `timeoutMs` |
| `WEB_ABORTED` | The caller cancelled the search |
| `WEB_PROVIDER_ERROR` | Another non-2xx status, a page over `maxResponseBytes`, a page without recognizable results, or a transport failure (its message names the underlying error) |

<a id="understand-the-implementation"></a>
## Understand the implementation

`DuckDuckGoSearchProvider` in `src/provider.ts` posts `q=<query>` as a form through undici's `fetch` without an explicit dispatcher, so the process-wide proxy policy applies, under one deadline that covers the request and the byte-capped body read. `parseResultsPage` in `src/parse.ts` reads the page without an HTML parser dependency: it checks for the challenge markers, splits the page at each `div` with the `result` class token, skips `result--ad` and `result--no-result` blocks, and reads the `result__a` title link and the `result__snippet` element of each block. Links through DuckDuckGo's `/l/?uddg=` redirect resolve to their `uddg` target; links that are not HTTP(S) or stay on DuckDuckGo are dropped. Text has its tags stripped, numeric and common named character references decoded, and whitespace collapsed. A page with neither result links nor the no-results marker is reported as unrecognized instead of returning an empty list.

<a id="further-exploration"></a>
## Further Exploration

[Web service](../web/README.md) · [web_search and web_fetch tools](../tool-web/README.md) · [Web subsystem](../../../docs/subsystems/web.md)

<a id="model-experience"></a>
## Model Experience

### Search results

#### What the model sees

The `web_search` tool of `dsh-tool-web` renders each source as `- [title](url) — snippet` under its external-content notice and cite-your-sources line; a source without a title shows its host name. A failure reaches the model as the tool error with this provider's message, for example the rate-limit text asking to wait before searching again.

#### Token effect

Each query adds up to `maxResults` source lines, at most 10 with the `dsh-tool-web` default; DuckDuckGo snippets are one or two sentences, so a query adds roughly 400 to 900 tokens to the tool result.

#### KV Cache effect

Search results enter the transcript only as tool results after the cached prefix, so this package does not change cache reuse of earlier turns.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- DuckDuckGo throttles clients by network and answers agents that do not start with `Mozilla/5.0`, or that contain `compatible;`, with its bot challenge; a throttled network gets `WEB_SEARCH_RATE_LIMITED` until DuckDuckGo lifts the limit, and there is no fallback provider until the Copera search route exists.
- The parser depends on DuckDuckGo's HTML class names (`result`, `result__a`, `result__snippet`, `result--ad`, `result--no-result`); a layout change fails searches with `WEB_PROVIDER_ERROR` until the parser is updated.
- Only the first results page is read, so a search returns at most about 10 sources, and no region, language, date, or safe-search parameter is sent.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

The fixtures under `tests/fixtures/` are DuckDuckGo pages recorded on 2026-12-10 (`results.html`, `no-results.html`, `anomaly.html`) with trailing whitespace removed, plus a hand-written `redirects.html` for the older `uddg` redirect layout and ads.

</details>
