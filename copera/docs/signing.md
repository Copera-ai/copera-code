# Desktop packaging and signing (Copera Code)

This page covers building the Copera Code Desktop app on macOS and Windows, unsigned for local testing and signed for distribution. Every variable name below was checked against `apps/desktop/scripts/product-identity.mjs`, `electron-builder-config.mjs`, `desktop-package-environment.mjs`, `desktop-release-environment.mjs`, `windows-sign.mjs`, `package-macos.ts`, and `package-target.ts`. The upstream references are [Desktop packaging](../../apps/desktop/packaging/README.md) and [Windows signing and runner operations](../../apps/desktop/windows-signing/README.md); where they name DeepSeek Harness values, the Copera Code values on this page apply.

## Desktop identity

The identity is fixed in `apps/desktop/scripts/product-identity.mjs`; packaging scripts and the Electron main process read it from there.

| Value | Copera Code |
|---|---|
| Product name (application, installer, executable, `.app`) | `Copera Code` |
| Application ID (`appId`, macOS bundle ID, Windows AppUserModelID) | `ai.copera.code` |
| URL scheme | `copera-code` (registered by electron-builder in `Info.plist` and by the app at runtime; the Windows uninstaller removes `HKCU\Software\Classes\copera-code`) |
| Artifact names | `copera-code-<version>-mac-<arch>.dmg` / `.zip`, `copera-code-<version>-win-x64.exe`; unsigned builds add `-unsigned`, unnotarized ones `-unnotarized` |
| Packaged manifest name | `copera-code` (electron-builder updater cache `copera-code-updater`) |
| Electron user data | `~/Library/Application Support/copera-code` (macOS), `%APPDATA%\copera-code` (Windows); Electron derives it from the packaged manifest name. Crash reports go to `~/Library/Logs/Copera Code` (macOS) |
| Copera Code data home | `~/.copera-code`, or `COPERA_CODE_HOME`; an inherited `DSH_HOME` is ignored. `COPERA_CODE_HOME` takes effect only when the app is launched from a terminal: a Dock, Finder, or Start-menu launch resolves the data home from the session environment before the login-shell read, and the home cannot move once paths are resolved. `COPERA_CODE_TOKEN` and `COPERA_CODE_API_ORIGIN` from the login shell are applied to the Host for every launch. |
| Windows publisher and macOS company in package metadata | `Copera` |

`DSH_DESKTOP_APP_ID` is optional. Leave it unset; it exists only to give a test install its own reverse-DNS identity. The URL scheme needs no entitlement or signing change: it is an `Info.plist` entry, and sign-in does not use it (the OAuth redirect returns to the Host's loopback server at `http://127.0.0.1:<port>/oauth/callback`).

## Auto-update

Every signed Copera Code build updates itself; there is no setting to turn it off. Copera Code uses the upstream updater unchanged: electron-updater with a generic provider, a check at launch and then every 10 minutes (with jitter; a window gaining focus or the computer resuming also checks once the interval has passed), a "Check for Updates…" menu item, and the in-window dialog that offers "Download update" and then "Install and Restart". `loadDesktopPackageEnvironment` in `apps/desktop/scripts/desktop-package-environment.mjs` forces `DSH_DESKTOP_UPDATES=on`, `DSH_DESKTOP_AUTO_UPDATE_ENV=production` and `DSH_DESKTOP_UPDATE_CHANNEL=stable` over any value from the settings file or the shell. Unsigned builds embed no feed and show no update menu.

The feed is served at `https://desktop.copera.io`, the host of the Copera Electron app's feed, in its own folder per target: `https://desktop.copera.io/copera-code/<target>/`, where `<target>` is `mac-arm64`, `mac-x64`, or `win-x64`. The folder holds the channel file and the files it names, exactly as packaging writes them: the channel file names the update by a relative URL. The origin and the `copera-code` prefix are fixed in `apps/desktop-publisher/src/desktop-auto-update-environment.mjs` (`DESKTOP_UPDATE_PRODUCTION_ORIGIN`, `DESKTOP_UPDATE_KEY_PREFIX`). The host's `latest/` folder belongs to the Copera Electron app; never put Copera Code files there.

| Target | Feed the app reads | Files to upload into the folder |
|---|---|---|
| `mac-arm64` | `https://desktop.copera.io/copera-code/mac-arm64/stable-mac.yml` | `copera-code-<version>-mac-arm64.zip`, `.zip.blockmap`, `.dmg`, then `stable-mac.yml` |
| `mac-x64` | `https://desktop.copera.io/copera-code/mac-x64/stable-mac.yml` | the same names with `mac-x64` |
| `win-x64` | `https://desktop.copera.io/copera-code/win-x64/stable.yml` | `copera-code-<version>-win-x64.exe`, `.exe.blockmap`, then `stable.yml` |

Copera has no mandatory-update policy service, so no build needs `DSH_DESKTOP_MANDATORY_UPDATE_*`; a build embeds the upstream policy only when one of those settings is present, and the app then runs without a policy check.

### Release flow

1. Package signed as usual (`pnpm run package:desktop:mac:arm64`, `pnpm run package:desktop:win:x64`); no update setting is needed. The artifacts directory `apps/desktop/.desktop-build/targets/<target>/artifacts/` then holds the files of the table above.
2. Upload them through the Copera admin into the target's folder `copera-code/<target>/`, the channel file (`stable-mac.yml` or `stable.yml`) last: until it is replaced, installed apps keep seeing the previous release. Files of earlier versions may stay; the channel file names the current one.
3. Check the feed: `curl -fsS https://desktop.copera.io/copera-code/mac-arm64/stable-mac.yml` shows the new `version` and the ZIP name. Installed apps offer the release at their next check, within about 10 minutes.

A build must carry a higher version than the one installed: the app accepts any newer semantic version on its channel, prereleases such as `0.2.3-alpha.3` included, and never downgrades. A build packaged before auto-update was on has no feed and never updates, so the first release with auto-update reaches its users only through a manual install.

Every release of a target must keep its signing identity: on macOS the installed app accepts only an update signed by the same Developer ID team, and on Windows signed builds embed the installer's `publisherName`, derived from the signing certificate (`CN`, `O`, `C`), which electron-updater compares with the signature of every downloaded installer.

## What the package contains

The packaged runtime is the `@deepseek-ai/dsh` CLI and the private Desktop Host, with the Desktop profile composed from the `copera` profile bundles (`dsh-base`, `dsh-web-app`, `dsh-copera-app`). The Web client is built with the `copera` client build profile. The Claude Code and Codex subagent bridges are on-demand plugins and are not in the package.

### Computer use

The Desktop profile starts with `COPERA_DESKTOP_BUNDLES` (`packages/util/official-bundles/src/bundles.ts`): the `copera` template, then `@deepseek-ai/dsh-cua-bundle`. Upstream ships that bundle switched off and lets a person switch it on under Plugins → More; Copera Code mounts no Plugin Manager, so the Desktop selects it. On macOS it mounts `cua-macos`, on Windows `cua-windows`, plus the permission page; each application is still approved per conversation, and macOS permissions are requested from the computer use permission page, not at startup. The npm `copera-code` package does not ship computer use.

| | macOS | Windows |
|---|---|---|
| Helper | `Copera Code Computer Use.app`, bundle ID `ai.copera.code.computer-use` (development builds: `Copera Code Computer Use Dev.app`, `ai.copera.code.computer-use.dev`), both architectures, inside `Copera Code.app/Contents/Resources/app.asar.unpacked/dsh/node_modules/@deepseek-ai/dsh-cua-macos/native/bin/darwin-<arch>/<digest>/` | `dsh-cua-windows.exe` (file description "Copera Code Computer Use") with its .NET runtime files, under `resources\app.asar.unpacked\dsh\node_modules\@deepseek-ai\dsh-cua-windows\native\bin\win-x64\` |
| Installed copy and service | LaunchServices cannot open an app nested in another `.app`, so the helper copies itself to `~/Library/Application Support/Copera Code/Computer Use/<digest>/` and runs from there; socket directory `/tmp/copera-cua-<uid>` | runs in place; named pipe `copera-cua-<scope>-<digest>` |
| Signature | Developer ID of the same team as the app, hardened runtime, notarized and stapled **before** packaging; Desktop packaging does not re-sign it (`apps/desktop/scripts/macos-runtime.ts`) | signed with the Windows release signer before packaging seals the runtime |
| Permissions | Accessibility and Screen Recording, granted to "Copera Code Computer Use". A different signing team or bundle ID resets the grants | none |

The helper must be staged in its provider package before a signed package is built; a signed `package:desktop:*` run (and its `--check`) stops at the `computer-use-helper` step otherwise (`scripts/copera/desktop-cua-helper.ts`). On macOS, run from the repository root with the same `.env.macos` as the app:

```sh
rm -rf dist/cua-helper packages/experimental/cua-macos/native/bin packages/experimental/cua-macos/cua-helper.json && mkdir -p dist
pnpm exec tsx scripts/cua-helper/package.ts --out dist/cua-helper
mkdir dist/cua-helper/extracted && tar -xzf dist/cua-helper/cua-helper.tgz -C dist/cua-helper/extracted
pnpm exec tsx scripts/cua-helper/stage.ts --from dist/cua-helper/extracted
```

`package.ts` builds the arm64 and x64 helpers with `swift build`, signs each with `Developer ID Application: <DSH_DESKTOP_MACOS_SIGNING_IDENTITY>` from the `.p12`, notarizes and staples it with the notarization credentials of `.env.macos`, and checks it with `codesign`, `stapler validate`, and `spctl`; its log is under `apps/desktop/.desktop-build/packaging-runs/`. `stage.ts` copies the result into `packages/experimental/cua-macos/native/bin` with `cua-helper.json`. The record binds the helper to the exact tracked sources of the checkout (including `apps/desktop/scripts`), so stage and package from the same clean commit; the packaging check also compares the helper's team with `DSH_DESKTOP_MACOS_TEAM_ID`.

On Windows, publish the helper with the .NET 10 SDK on `PATH` before packaging:

```powershell
pnpm --dir packages/experimental/cua-windows run build:native:x64
```

Unsigned builds do not require the helper; without it, computer use reports that the helper is missing when it starts. To try computer use in an unsigned macOS build, build an ad-hoc signed helper for the host architecture first with `pnpm --dir packages/experimental/cua-macos run build:native`; an ad-hoc helper must be granted the permissions again after every rebuild.

The native DeepSeek welcome window never opens; the app starts in the main window, where the Copera sign-in overlay handles sign-in and opens the system browser. The "Manage dsh Command" menu item is not offered in v1, so the Desktop installs no terminal command; use the npm `copera-code` command instead.

## Before any build

Both platforms build from a full clone of `Copera-ai/copera-code` on branch `master`:

```sh
git clone https://github.com/Copera-ai/copera-code.git
cd copera-code
git checkout master
corepack enable            # provides pnpm 11.28.5 from package.json "packageManager"
node --version             # must satisfy ^24.22.3 || >=26.13.1
pnpm install --frozen-lockfile
```

Packaging runs its own complete build (`pnpm run build --profile copera`), so no separate build step is needed. It downloads Electron, Node runtime assets, and npm packages; it needs access to npmjs.org, GitHub release assets, and nodejs.org.

`package-target.ts` packages only for the host it runs on: macOS targets need a macOS host (`mac-arm64` needs Apple Silicon; `mac-x64` needs Intel or Apple Silicon with Rosetta), and `win-x64` needs Windows on x64. Linux is not a Desktop target.

Validate configuration and tools without building, signing, or contacting Apple by adding `--check`, for example `pnpm run package:desktop:mac:arm64:unsigned --check`.

## Unsigned build on a Mac

Requirements: macOS on Apple Silicon, Xcode Command Line Tools (`xcode-select --install`), Node and pnpm as above. No `.env.macos`, Apple account, or certificate is needed; unsigned macOS packaging ignores `.env.macos` and every inherited release variable.

```sh
pnpm run package:desktop:mac:arm64:unsigned
```

For an Intel Mac use `pnpm run package:desktop:mac:x64:unsigned`. Add `--dir` to stop at the unpacked application.

The command ends by printing `DMG:` and the absolute path:

- DMG: `apps/desktop/.desktop-build/targets/mac-arm64/unsigned-artifacts/copera-code-<version>-mac-arm64-unsigned.dmg`
- Application: `apps/desktop/.desktop-build/targets/mac-arm64/unsigned-artifacts/mac-arm64/Copera Code.app`
- Stage logs: `apps/desktop/.desktop-build/packaging-runs/<run>/events.jsonl`

Electron carries an ad-hoc signature, so the app runs on the machine that built it. To open it:

1. Open the DMG and drag `Copera Code` to `/Applications` (or any folder).
2. Open it. A copy built on the same Mac usually opens directly. A copy that arrived from another machine (download, AirDrop, chat) carries the quarantine flag, and macOS refuses it with "Copera Code cannot be opened" or "is damaged".
3. In that case open System Settings → Privacy & Security, scroll to the message about Copera Code, click Open Anyway, and confirm with your password. On macOS 15 and later, right-click → Open no longer bypasses Gatekeeper.
4. Alternatively remove the quarantine flag in Terminal: `xattr -dr com.apple.quarantine "/Applications/Copera Code.app"`.

## Unsigned build on Windows x64

Requirements: Windows on x64, Node and pnpm as above, Git, PowerShell 7 (`pwsh`) on `PATH`, `tar`, Python (set `PYTHON` when it is not on `PATH`), and the Visual Studio C++ Build Tools with a Windows SDK. The toolchain preflight checks them.

Without a [machine preset](#where-the-settings-come-from), Windows builds read `apps/desktop/.env.windows`. If the file is missing, copy the template for an unsigned build. Keep an existing file intact.

```powershell
Copy-Item apps/desktop/.env.windows.example apps/desktop/.env.windows
pnpm run package:desktop:win:x64:unsigned
```

Output:

- Installer: `apps/desktop/.desktop-build/targets/win-x64/unsigned-artifacts/copera-code-<version>-win-x64-unsigned.exe`
- Unpacked application: `apps/desktop/.desktop-build/targets/win-x64/unsigned-artifacts/win-unpacked/Copera Code.exe`
- Stage logs: `apps/desktop/.desktop-build/packaging-runs/<run>/events.jsonl`

Run the installer. SmartScreen shows "Windows protected your PC" for an unsigned installer: click More info, then Run anyway. The installer is per-user (no administrator rights) and installs under `%LOCALAPPDATA%\Programs\Copera Code` by default.

## Signing happens during packaging

There is no separate step that signs an existing build. `pnpm run package:desktop:<target>` prepares the runtime, signs every embedded binary, runs electron-builder, signs the application and installer, notarizes on macOS, and runs smoke checks, in one command:

| Target | Command | Required host |
|---|---|---|
| macOS Apple Silicon | `pnpm run package:desktop:mac:arm64` | macOS on Apple Silicon |
| macOS Intel | `pnpm run package:desktop:mac:x64` | macOS on Intel, or Apple Silicon with Rosetta |
| Windows x64 | `pnpm run package:desktop:win:x64` | Windows on x64 |

Signed output goes to `apps/desktop/.desktop-build/targets/<target>/artifacts/`. macOS produces `copera-code-<version>-mac-<arch>.dmg`, `.zip`, and `.zip.blockmap`; Windows produces `copera-code-<version>-win-x64.exe`.

## Where the settings come from

Release settings are never read from the shell environment: `desktop-package-environment.mjs` drops ambient `DSH_DESKTOP_*` release settings (including `DSH_DESKTOP_UPDATES` and `DSH_DESKTOP_APP_ID`), `APPLE_*`, `CSC_*`, and `WIN_CSC_*`. They come from one of two places:

- **Dotenv file (default):** `apps/desktop/.env.macos` or `apps/desktop/.env.windows`, copied from [`.env.macos.example`](../../apps/desktop/.env.macos.example) or [`.env.windows.example`](../../apps/desktop/.env.windows.example). Git ignores both files. Values are UTF-8, not shell-expanded, and relative paths resolve from `apps/desktop`. Quote values containing `#` or spaces. A name the template does not list stops packaging.
- **Machine preset:** set `DSH_PACKAGING_CONFIG_DIR` to an absolute directory and `DSH_PACKAGING_PRESET` to `test` or `production`. Public settings come from `<dir>/presets/<preset>.env`, which must set `DSH_DESKTOP_AUTO_UPDATE_ENV` to the preset name; signed builds add `<dir>/secrets/macos-signing.env` or `<dir>/secrets/windows-signing.env`. With a preset, a missing file fails the build; there is no fallback to the dotenv file.

Validate the configuration without signing, unlocking a token, or contacting Apple:

```sh
pnpm --dir apps/desktop run check:package
```

## macOS

Requirements:

- An Apple Developer Program membership and a **Developer ID Application** certificate with its private key, exported as a local `.p12` file.
- Xcode Command Line Tools on the signing Mac (`codesign`, `notarytool`).
- Credentials for Apple's notary service.

| Variable | Rule |
|---|---|
| `DSH_DESKTOP_MACOS_SIGNING_IDENTITY` | Certificate name without the `Developer ID Application:` prefix, for example `Example Company (TEAMID1234)`. |
| `DSH_DESKTOP_MACOS_TEAM_ID` | Apple Team ID: 10 uppercase letters or digits. |
| `CSC_LINK` | Path to the local `.p12`. URLs and Base64 values are rejected. |
| `CSC_KEY_PASSWORD` | The `.p12` export password, not an Apple account password. Must be present; an explicit empty value means an unencrypted `.p12`. |

Notarization takes exactly one of three credential sets; leave the others unset:

| Strategy | Variables |
|---|---|
| App Store Connect API key | `APPLE_API_KEY` (path to a readable `.p8`), `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` |
| Apple ID | `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` |
| Keychain profile | `APPLE_KEYCHAIN_PROFILE`, optional `APPLE_KEYCHAIN` (path to a readable keychain) |

Packaging creates a private temporary keychain, imports the `.p12`, signs a probe, uses that keychain for all signing, and deletes it afterwards; the login keychain needs no setup. Optional tuning variables are `DSH_DESKTOP_MACOS_SIGNATURE_CACHE_DIR`, `DSH_DESKTOP_MACOS_PACK_CONCURRENCY`, `DSH_DESKTOP_MACOS_ZIP_COMPRESSION_LEVEL`, `DSH_DESKTOP_MACOS_DOWNLOAD_PROXY`, and `DSH_DESKTOP_MACOS_NOTARIZATION_PROXY`. `package-target.ts` also accepts `--skip-notarization` for a signed macOS build without notarization; such a build is not distributable.

Before packaging, stage the notarized Computer Use helper as described in [Computer use](#computer-use); it uses the same variables.

Check a signed application separately (needs the two `DSH_DESKTOP_MACOS_*` identity variables):

```sh
pnpm --dir apps/desktop run verify:mac-signature -- "apps/desktop/.desktop-build/targets/mac-arm64/artifacts/mac-arm64/Copera Code.app"
```

## Windows

Use Windows x64 with the [Windows build tools](#unsigned-build-on-windows-x64). Publish the [Computer Use helper](#computer-use) with .NET 10 before checking a signed build. Configure one provider in `apps/desktop/.env.windows` or the machine preset’s `secrets/windows-signing.env`. The same provider signs the runtimes, Computer Use helper, app, NSIS tools, uninstaller and installer.

If `--check` rejects `DSH_DESKTOP_WINDOWS_SIGNING_PROVIDER`, check the file path in the error. A public `presets/<preset>.env` cannot contain signing fields. Use `secrets/windows-signing.env` for that machine or clear `DSH_PACKAGING_PRESET` in the current shell to select `.env.windows`. For a local file, check that the template and loader are from the same checkout. Retype the key using plain ASCII if needed. The loader ignores whitespace, byte-order marks and zero-width spaces around names. It rejects hidden characters inside a name and distinct spellings that resolve to the same key.

From the repository root, `pnpm exec vitest run apps/desktop/tests/desktop-package-environment.spec.ts -t "Windows template"` exercises the checked-in template using temporary settings and inert files. This test runs without your signing files, Azure login or token.

### Azure Artifact Signing

Use the same x64 Windows SDK SignTool, [Artifact Signing client](https://learn.microsoft.com/en-us/azure/artifact-signing/how-to-signing-integrations) and Azure CLI login as the Copera Windows app. Keep the DLL beside its companion files. Copy the actual path values of `SIGNTOOL_PATH` and `AZURE_SIGNING_DLIB_PATH` from that setup into the two path settings below. The paths shown are examples. Leave `DSH_DESKTOP_WINDOWS_CER_FILE`, `DSH_DESKTOP_WINDOWS_KEY_CONTAINER` and `DSH_DESKTOP_WINDOWS_TOKEN_PIN` empty.

```dotenv
DSH_DESKTOP_WINDOWS_SIGNING_PROVIDER=azure
DSH_DESKTOP_WINDOWS_SIGNTOOL="C:\Program Files (x86)\Windows Kits\10\bin\10.0.26100.0\x64\signtool.exe"
DSH_DESKTOP_WINDOWS_AZURE_DLIB="C:\Program Files (x86)\Microsoft\ArtifactSigningClientTools\bin\Azure.CodeSigning.Dlib.dll"
```

The [public metadata](../../apps/desktop/config/windows-packaging/azure-signing.json) selects Copera’s East US `copera-public` profile and Azure CLI credentials. Use `az login` as the Windows packaging user with the Artifact Signing Certificate Profile Signer role on that profile. Keep credentials in the CLI cache. Never put tokens or client secrets in the settings file.

`pnpm run package:desktop:win:x64 --check` checks local paths, CLI availability, toolchain and helper without requesting signatures. The full command without `--check` signs a private probe before compiling. [Signing and verification](../../apps/desktop/windows-signing/README.md#signing-configuration) must succeed before packaging can produce a release record. Confirm the app, helper and installer publisher against the approved Copera profile on Windows using the [verification steps](release-signing-handoff.md#windows-signed).

### SafeNet EV token

Omit `DSH_DESKTOP_WINDOWS_SIGNING_PROVIDER` or set it to `safenet`. Leave `DSH_DESKTOP_WINDOWS_AZURE_DLIB` empty. Install the SafeNet client and keep the EV token attached and unlocked throughout signing.

| Variable | Rule |
|---|---|
| `DSH_DESKTOP_WINDOWS_CER_FILE` | Public leaf certificate file: a non-CA Code Signing certificate whose `CN`, `O`, and `C` are each present and single-valued (the installer's `publisherName` is derived from them). |
| `DSH_DESKTOP_WINDOWS_SIGNTOOL` | Path to the SafeNet-compatible `signtool.exe`. |
| `DSH_DESKTOP_WINDOWS_KEY_CONTAINER` | SafeNet private-key container name; no quotes or line breaks. |
| `DSH_DESKTOP_WINDOWS_TOKEN_PIN` | SafeNet Token Password; no `]`, quotes, or line breaks. Stored in plaintext in the settings file, so restrict that file's access. |

### Shared Windows settings

Optional tuning variables are `DSH_DESKTOP_WINDOWS_SIGNATURE_CACHE_DIR`, `DSH_DESKTOP_WINDOWS_SIGNATURE_CACHE_CONCURRENCY`, `DSH_DESKTOP_WINDOWS_PACK_CONCURRENCY`, and `DSH_DESKTOP_WINDOWS_COMPRESSION_LEVEL`. `DSH_DESKTOP_WINDOWS_SIGN_TARGET`, `DSH_DESKTOP_WINDOWS_SIGN_APPEND`, and `DSH_DESKTOP_PACKAGING_RUN_DIR` are set by the packaging scripts for the signing process; do not set them. Both providers sign serially with SHA-256 and a timestamp. A failure stops the run.

## Open decisions

- Signing machines for macOS and Windows are not assigned; the holder of the Copera signing keys runs the first signed release from [release-signing-handoff.md](release-signing-handoff.md). The upstream packaging workflows are disabled in the fork (see [upstream-sync.md](upstream-sync.md#upstream-workflows-in-the-fork)) and Copera Code has no packaging workflow of its own; builds run by hand on the machines above.
- The `Copera` publisher name in package metadata stands in until the legal entity name for installers is confirmed.
