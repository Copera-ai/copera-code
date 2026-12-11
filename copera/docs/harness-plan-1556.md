# Copera Code harness plan (Moonbase #1556)

Built on 2026-12-10 from the summary on [Moonbase #1556](https://app.copera.ai/copera-ai-w7p/boards/6a15e9e78a4cbc68e2663844/6a15e9e78a4cbc68e2663848/v/6b107ea0fdf26820143127a5) and a fresh read of this repo, the Copera monorepo, the Copera CLI and upstream DeepSeek Harness. The original plan file (`copera-code-harness-plan-2026-12-02.md`) was never uploaded, so this page replaces it.

## Goal

The model inside Copera Code, whatever model it is:

1. Knows Copera and uses it through the `copera` CLI: artifacts (docs, designs), Drive, boards, channels, agenda, inbox.
2. Searches the web.
3. Uses the person's computer and browser.
4. Works on compute channels: a Computers list, a terminal over SSH, conversations connected to one or more computers.
5. Continues a session started on another machine (remote sessions).
6. Answers with small inline visuals, with "Save to Copera".

Out of scope: installing a generated app on the computer (nothing exists to reuse).

## What is true today

| Area | Today | Gap |
|---|---|---|
| Sign-in | OAuth client `copera-code`, scope `access_shikai`, resource `/shikai`; only the 3 Shikai routes accept the token | Backend: more scopes for `copera-code`, routes opted in |
| Copera knowledge | Nothing in the prompt; no skill; no CLI on board | Harness: skill, prompt section, CLI connector |
| Web search | `web_search` is offered but every call fails (`WEB_PROVIDER_UNAVAILABLE`): both providers are DeepSeek-only and locked off | Harness: a keyless provider. Backend (optional): a public search route billed to the workspace |
| Computer use | `cua-macos` / `cua-windows` exist; packaging omits them (`core-package-set.ts`) | Harness: rebrand and ship the helper; the signer signs it |
| Browser | Upstream providers need Chrome relaunched with a debug port; Copera's extension talks only to `bg.copera.ai` | Backend: a browser route for Copera Code. Harness: a provider calling it |
| Compute channels | Public API only lists them; SSH info, keys and power are GraphQL with session login | Backend: public compute routes and scope. Harness: upstream environments (#9358) after a sync, Computers page, connect card |
| Remote sessions | `liveshare` (experimental) tunnels to a relay that is not in the repo | Backend: a relay. Harness: liveshare on, own devices only |
| Inline visuals | Code fences render only math and diff; HTML preview exists in the drawer | Harness: a fence renderer for `visual` blocks, drawer action, prompt section |
| Upstream | 1,887 commits ahead of the fork point (upstream release `0.2.3-alpha.2`) | A sync on its own branch |

## Phases

Each phase lands on `master` only after its gates pass. Phase 1 needs no backend change and goes first.

### Phase 1: harness only

1. **Web search.** New package `packages/web/web-search-copera`: a keyless provider (DuckDuckGo HTML results), registered and selected in the Copera layer. When no provider is ready, the tool is not offered instead of failing.
2. **Copera on board.** New package `packages/connector/copera-cli`:
   - ships the `copera` CLI binary for the packaged target and registers it with `cli-account` (absolute path in runtime context, account check, connect);
   - bundles a `copera` skill (boards, rows, docs, drive, channels, agenda, inbox, search, designs) built from the CLI's own help and the existing Hermes `copera-cli` skill;
   - until the backend phase, the CLI signs in with its own token (`copera auth login`).
   - An always-on persona suffix in the Copera presets says that Copera is available and when to use the skill.
3. **Inline visuals.** New package `packages/client/ui-visuals-copera`: renders ```` ```visual ```` (SVG) and ```` ```visual-html ```` fences in a sandboxed iframe (no `allow-same-origin`), source while streaming, "Open in panel" into the HTML preview drawer, and a prompt section on when to use a visual versus a Copera artifact. "Save to Copera" uses the CLI (`copera docs` / `copera drive upload`) through the model until the backend phase.
4. **Computer use.** Ship `cua-macos` and `cua-windows` in Desktop: remove the omission, rebrand the helper (bundle id `com.copera.code.computer-use`, name, folders, socket), and add helper signing to the signer's handoff.

### Phase 2: backend (Copera monorepo)

Prepared on a branch; deployed by the Copera team.

1. `copera-code` OAuth client: add the scopes the CLI needs and opt those public routes into the `copera-code` resource, so one sign-in covers Shikai and the CLI. The harness then passes its token to the CLI.
2. `POST /public/v1/web/search`: wraps `searchWeb`, billed through the existing credit deduction. Becomes the fallback provider.
3. Compute routes: list with ip, user, power state and `canUseSsh`; register a public key; host-key fingerprints; power on/off.
4. Browser route: send commands to the person's signed-in Copera extension through `browser-gateway`.

### Phase 3: upstream sync and computers

1. Sync upstream per [upstream-sync.md](upstream-sync.md) on `sync/upstream-<date>`.
2. Copera environment provider on top of upstream `environment-ssh`, hosts from the compute routes; several environments per conversation; a connect card that asks before a conversation gets a computer.
3. Computers page with one-click terminal; browser provider over the Phase 2 route.
4. A clickable prototype of the new screens as a Copera Design, approved before interface code (as #1556 asks).

### Phase 4: remote sessions

A relay service on the `browser-gateway` pattern speaking the `liveshare-protocol`, and `liveshare` on for the person's own devices.

## Verification

- Per package: unit tests, `pnpm run typecheck`, `pnpm run lint`, `pnpm run doc-sync`, the Copera bundle specs (`packages/bundle/copera-app`), enabled-row snapshots reviewed.
- Web search: a real query through the packaged app returns results.
- Copera on board: in the app, "create a doc in Copera with X" produces the doc through the CLI.
- Inline visuals: a recorded-session snapshot test; in the app a chart renders inline and opens in the panel.
- Computer use: unsigned package contains the helper; signed run by the signer (Accessibility and Screen Recording prompts name Copera).

## Risks

- DuckDuckGo HTML is scraping: rate limits or layout changes break it. The Copera route (Phase 2) is the durable answer.
- Until Phase 2, the CLI needs its own sign-in: two sign-ins.
- The computer-use helper is a separate signed app; a wrong signature resets the person's permission grants.
- The upstream sync is large (1,887 commits) and touches UI renderers (breaking `!` commits), so Phase 1 renderers may need rework at sync time.
