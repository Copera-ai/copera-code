---
description: "Give the model the copera CLI and a copera skill for the person's Copera workspace, ship the pinned CLI in Desktop, and check the CLI's token."
kind: "package-reference"
---

# @deepseek-ai/dsh-copera-cli

English | [中文](README.zh.md)

## Summary

The Copera CLI plugin lets conversations use the person's Copera workspace through the `copera` CLI: documents, Designs, Drive, boards and rows, channels, agenda, inbox, meeting notes, and search. It gives the model the CLI's absolute path in runtime context and registers one `copera` skill with two reference files. Desktop ships the pinned CLI 0.21.0 outside the asar; other launches use the first `copera` on `PATH`. The CLI keeps its own token in `~/.copera.toml`, which the person's terminal shares; the account operations check it and wait for one to be saved.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

### Where it runs

The [`dsh-copera-app`](../../bundle/copera-app/README.md) bundle inserts the `copera-cli` row into the `copera` profile with `binDir` set from `DSH_COPERA_CLI_DIR`. Packaged Desktop sets that variable to `<resources>/runtime/copera-cli`, where packaging placed the pinned CLI. Without it, the row takes the first executable `copera` (`copera.exe` on Windows) among the absolute directories of the Host `PATH`; when there is none, the row fails to load with an error that names the install script.

### What you get

One `copera` skill joins the skill catalog. The agent loads it with the `skill` tool, reads `references/designs.md` or `references/boards.md` from the skill directory when a task needs them, and runs `copera` by its absolute path through the ordinary Shell tools under the current sandbox and approval policy. The skill tells the agent to create work the person wants to keep or share in Copera and return its link, to read IDs before writing, to put untrusted text in files, and to send, share, delete, or publish only on the person's request. The Standard and PTC presets of `dsh-copera-app` add an always-on persona suffix that names the Copera workspace and the skill.

Turning the row off withdraws the skill, the path from runtime context, and the account section. The CLI's token stays in place.

### Sign-in

The CLI saves a token only through `copera auth login`, which opens `<web>/oauth/cli` and reads the pasted token from an interactive terminal. When a command reports `auth_required` (exit code 4), the skill tells the agent to ask the person to run `"<copera path>" auth login` in a terminal; the agent never asks for a token in the conversation.

### Account operations

The CLI account Service runs these operations when a Plugins page subscribes; the `copera` profile has no Plugins page today, so they are reachable only through the connector account registry.

| Operation | Effect |
|---|---|
| `check` | Runs `auth status --json` and reports `connected` when `configured` is true, otherwise `signed-out` |
| `connect` | Checks once; when no token is saved, offers the token page, then checks every 2 seconds for up to 10 minutes while the page shows the terminal command `"<copera path>" auth login --token` that saves the pasted token. Cancellable while waiting |

A failed operation reports the command and exit code; native output, which contains a masked token, is never shown or logged.

### Configure

| Field | Default | Meaning |
|---|---|---|
| `binDir` | none: search the Host `PATH` | Absolute directory containing an executable `copera`, `copera.exe` on Windows |
| `tokenPage` | `https://app.copera.ai/oauth/cli` | HTTPS page where the person creates a CLI token; its host is the only host whose link the page may open |

The generated [config catalog](../../../docs/config-catalog.md#deepseek-aidsh-copera-cli) is the exhaustive source of supported fields.

### Ship the CLI

[`scripts/copera/copera-cli.ts`](../../../scripts/copera/copera-cli.ts) pins the release: version 0.21.0 and the SHA-256 of the `darwin-arm64`, `darwin-amd64`, and `windows-amd64` archives from the release's `checksums.txt`. Desktop's `prepare-runtime` stage `prepare:copera-cli` downloads the target's archive from `https://cli.copera.ai/v<version>/` into the packaging download cache, rejects it when the SHA-256 differs, and extracts only the executable into `runtime/copera-cli`, which `extraResources` copies outside the asar. The repository holds no binary. For a source run, `pnpm exec tsx scripts/copera/copera-cli.ts --out <dir>` prepares the build host's CLI; launch with `DSH_COPERA_CLI_DIR=<dir>` or put any `copera` on `PATH`. Pinning another version means updating the pin and checking the skill against that version's `--help`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

[`src/index.ts`](src/index.ts) is a function plugin. It resolves the executable with [`src/cli.ts`](src/cli.ts), registers it and the account with `ctx.cliAccounts`, and registers the skill provider. The [CLI account Service](../cli-account/README.md) gives the model that path in runtime context and runs each account command by the same path. [`src/account.ts`](src/account.ts) carries out the operations with `auth status --json` and reads only its `configured` field. [`src/presentation.ts`](src/presentation.ts) maps each view to the account section in the English and Brazilian Portuguese text of [`src/locales.ts`](src/locales.ts). [`src/skills.ts`](src/skills.ts) reads [`skills/copera/SKILL.md`](skills/copera/SKILL.md) once when the plugin loads and lists it as the `copera-cli` provider's one bundled skill with the skill directory as its resource base, so the references resolve against it.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Connector packages](../README.md) — the group this plugin belongs to.
- [CLI account Service](../cli-account/README.md) — the CLI path context and account operations shared by CLI app plugins.
- [Skills](../../../docs/subsystems/skills.md) — catalog publication, loading, and precedence.
- [Copera app bundle](../../bundle/copera-app/README.md) — the row, the Desktop binding, and the persona suffix.

-----

<a id="model-experience"></a>
## Model Experience

### Skill catalog entry

#### What the model sees

One `copera` entry appears in the skill catalog with the description below.

##### Catalog description

```markdown
Copera through the copera CLI: documents and pages, Designs (landing pages, web apps, decks, reports, dashboards), Drive files and folders, boards, tables and rows, channel and direct messages, agenda events, email inboxes, meeting notes, and search across the person's Copera workspace. Load it before any Copera task, and before saving or sharing work the person wants to keep in Copera.
```

#### Token effect

The entry stays in context while the row is loaded, at about 390 characters.

#### KV Cache effect

The entry is fixed. Loading or unloading the row changes the catalog, which is republished as a new message and leaves earlier context in place.

### Loaded skill body

#### What the model sees

A `skill` tool result for `copera` contains about 5,000 characters: when to use Copera instead of local files, sign-in handling, the commands for search, workspace, documents, Drive, channels, agenda, inbox, and meeting notes, and the care rules. Its resource section names the skill directory, where `references/designs.md` (about 3,500 characters) and `references/boards.md` (about 2,200 characters) hold the Designs workflow and the board, table, and row commands.

#### Token effect

Each load adds the body to the retained tool history. A reference file arrives as an ordinary file read when the agent opens it.

#### KV Cache effect

Loading appends a tool result and does not rewrite earlier context.

### CLI path

#### What the model sees

While the row is loaded, the [CLI account Service](../cli-account/README.md#model-experience) adds one required runtime-context entry with the path of the resolved executable.

##### Runtime-context entry

```markdown
Copera CLI: run `copera` by its absolute path "<binDir>/copera"; the bare name may resolve to another installation or to none.
```

##### Runtime-context entry on Windows

```markdown
Copera CLI: run `copera` by its absolute path with the call operator, & '<binDir>\copera.exe'; the bare name may resolve to another installation or to none.
```

#### Token effect

One line of about 110 characters plus the path in each runtime-context snapshot.

#### KV Cache effect

The system prompt does not change; loading or unloading the row, or a changed path, appends one runtime-context snapshot.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- The CLI signs in with its own personal access token, separate from the Copera Code sign-in, so a person signs in twice. One sign-in needs the backend to grant the CLI's scopes to the `copera-code` OAuth client; Copera Code then passes its token to the CLI.
- The `copera` profile has no Plugins page, so the account section and its `connect` operation are not shown; the person saves a token with `copera auth login` in a terminal.
- The macOS CLI from the release is only ad-hoc signed; a signed Desktop build must sign it with the app's Developer ID for notarization, and the Windows executable is not Authenticode-signed by Copera.
- Under a file sandbox, commands that write `~/.copera.toml` or the CLI cache outside the workspace can be denied and then need single-command approval.
- The skill follows `copera` 0.21.0; an npm-installed or source run uses whatever `copera` is on `PATH`, which may be another version.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

A checkout has no `copera` binary. To run the plugin from source against the real CLI, run `pnpm exec tsx scripts/copera/copera-cli.ts --out <dir>` once and launch with `DSH_COPERA_CLI_DIR=<dir>`, or install the CLI on `PATH`. Specs use stand-in executables through `binDir`.

</details>
