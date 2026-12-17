# Signing handoff (Copera Code)

This page is a task brief for the person who holds the Copera signing keys (the Apple **Account Holder** of the Copera LLC team, and the authorized Windows signing operator) and for the coding agent working with them. It says what to build, how to sign it, how to check it, and what to hand back. The reference for every variable and command is [signing.md](signing.md); this page does not repeat it, and where the two disagree, signing.md wins.

## Where things stand

- Branch: `master` on `Copera-ai/copera-code`. Build from its tip.
- **macOS:** validated end to end on an Apple Silicon Mac with an unsigned build (macOS 27, Node 24.22.3, pnpm 11.28.5): the unsigned package builds, `pack-npm` and `verify-pack` pass, browser OAuth sign-in works, a real access-token refresh after one hour works without a new sign-in, the revoked token is refused by the API, `~/.dsh` is untouched, and the app only talks to `127.0.0.1` and `api.copera.ai` / `app.copera.ai`. Gates passed: `typecheck`, `lint`, Copera package specs, `apps/desktop/tests`, `build:desktop`, `check:i18n`, `doc-sync`. Signing and notarization were **not** run: no Developer ID Application certificate with a private key was available.
- **Computer use:** ships in both Desktop targets. Its helper is signed separately before packaging on macOS (extra commands below) and by packaging on Windows after one extra build command. The ad-hoc helper builds locally as `Copera Code Computer Use.app` (`ai.copera.code.computer-use`); an unsigned package containing it and a signed run have not been verified yet.
- The signed Windows x64 installer still needs verification on a Windows x64 host. Complete the [signature and smoke checks](#windows-signed) before release.

## Your tasks

1. Signed, notarized macOS Apple Silicon build (`mac-arm64`). Build `mac-x64` too only if the release owner asks for Intel support.
2. Signed Windows x64 installer (`win-x64`), plus the Windows smoke checks.
3. Upload each signed target through the Copera admin (see [Upload](#upload)) once the release owner approves the build.

Auto-update is always on in signed builds and needs no setting (see [signing.md → Auto-update](signing.md#auto-update)).
4. Hand back the artifacts and a short report (see [Hand back](#hand-back)).

Do not change application code to get a build through. If a check fails, stop and report it with the log path; fixes go through a pull request into `master`.

## Setup on both machines

Follow [Before any build](signing.md#before-any-build): clone, `git checkout master`, `corepack enable`, `pnpm install --frozen-lockfile`. Record the commit you build (`git rev-parse HEAD`).

Settings go in `apps/desktop/.env.macos` or `apps/desktop/.env.windows`, copied from the `.example` next to them. Git ignores both files. Packaging settings are never read from the shell environment. A file copied from an earlier template may still say `DSH_DESKTOP_UPDATES=off`; packaging ignores it and every update setting.

## macOS (signed and notarized)

**Certificate.** A **Developer ID Application** certificate of the Copera LLC team with its private key, exported as a local `.p12`. The team already has two of them (they expire 2027-02-01). Use one whose private key you still hold, or create a new one; only the Account Holder can. The "Developer ID Application Managed" (cloud) certificates do not work: packaging signs every embedded binary with `codesign` and needs a local key.

**Notarization.** Pick exactly one credential set (see the table in [signing.md → macOS](signing.md#macos)). An App Store Connect API key, or a `notarytool` keychain profile stored with `xcrun notarytool store-credentials <profile> --apple-id <apple-id> --team-id <team-id>`. Check that the profile works with `xcrun notarytool history --keychain-profile <profile>`.

**Settings** in `apps/desktop/.env.macos`:

| Variable | Value |
|---|---|
| `DSH_DESKTOP_MACOS_SIGNING_IDENTITY` | `Copera LLC (<team-id>)`, the certificate name without the `Developer ID Application:` prefix |
| `DSH_DESKTOP_MACOS_TEAM_ID` | the Copera LLC team ID |
| `CSC_LINK` | local path to the `.p12` |
| `CSC_KEY_PASSWORD` | the `.p12` export password |
| `APPLE_KEYCHAIN_PROFILE` (or the API-key or Apple ID set) | the notarization credential |

Leave `DSH_DESKTOP_APP_ID` unset.

**Build.** First the Computer Use helper, signed with the same certificate and notarized with the same credential (see [signing.md → Computer use](signing.md#computer-use)); it builds and notarizes both architectures, so it contacts Apple twice. Then the app, which checks that the staged helper matches this commit and your team ID:

```sh
pnpm --dir apps/desktop run check:package          # validates settings; no signing, no Apple contact
rm -rf dist/cua-helper packages/experimental/cua-macos/native/bin packages/experimental/cua-macos/cua-helper.json && mkdir -p dist
pnpm exec tsx scripts/cua-helper/package.ts --out dist/cua-helper
mkdir dist/cua-helper/extracted && tar -xzf dist/cua-helper/cua-helper.tgz -C dist/cua-helper/extracted
pnpm exec tsx scripts/cua-helper/stage.ts --from dist/cua-helper/extracted
pnpm run package:desktop:mac:arm64 --check          # tool and config preflight, including the staged helper
pnpm run package:desktop:mac:arm64
```

Output: `apps/desktop/.desktop-build/targets/mac-arm64/artifacts/` (`copera-code-<version>-mac-arm64.dmg`, `.zip`, `.zip.blockmap`, `stable-mac.yml`, `mac-arm64-release.json`).

**Verify:**

```sh
APP="apps/desktop/.desktop-build/targets/mac-arm64/artifacts/mac-arm64/Copera Code.app"
DMG=$(ls apps/desktop/.desktop-build/targets/mac-arm64/artifacts/copera-code-*-mac-arm64.dmg)
pnpm --dir apps/desktop run verify:mac-signature -- "$APP"
codesign --verify --deep --strict --verbose=2 "$APP"
codesign -dvv "$APP" 2>&1 | grep -E 'Authority=Developer ID Application|TeamIdentifier|Runtime'
spctl -a -t exec -vv "$APP"                         # expect: accepted, source=Notarized Developer ID
xcrun stapler validate "$DMG"
spctl -a -t open --context context:primary-signature -vv "$DMG"
shasum -a 256 "$DMG"
HELPER=$(ls -d "$APP"/Contents/Resources/app.asar.unpacked/dsh/node_modules/@deepseek-ai/dsh-cua-macos/native/bin/darwin-arm64/*/"Copera Code Computer Use.app")
codesign --verify --strict --verbose=2 "$HELPER"
codesign -dvv "$HELPER" 2>&1 | grep -E 'Identifier=|Authority=Developer ID Application|TeamIdentifier|Runtime'   # expect ai.copera.code.computer-use and the app's team
spctl -a -t exec -vv "$HELPER"                      # expect: accepted, source=Notarized Developer ID
xcrun stapler validate "$HELPER"
```

Then copy the DMG to another Mac (or download it, so it carries the quarantine flag), install it, and open it. It must open **without** the "Open Anyway" step. Sign in with Copera and send one message.

**Computer use (macOS).** In the installed app, open the computer use permission page and request Accessibility and Screen Recording. The system prompts and System Settings → Privacy & Security must name **Copera Code Computer Use** with the Copera icon, never "DSH Computer Use". After granting both, ask the agent to read the window title of an app you approve (for example TextEdit); it must ask for access to that app first. `~/Library/Application Support/Copera Code/Computer Use/` then holds the helper copy. Record the results in the hand-back.

## Windows (signed)

Use Windows x64 with PowerShell 7, Git, Python, tar, the Visual Studio C++ Build Tools, Windows SDK and .NET 10 SDK. Follow [Windows signing setup](signing.md#windows) to select Azure Artifact Signing with the Copera profile or the SafeNet EV token.

Build the helper before checking the configuration. The last command sends real signing requests.

```powershell
pnpm --dir packages/experimental/cua-windows run build:native:x64
pnpm run package:desktop:win:x64 --check
pnpm run package:desktop:win:x64
```

Output: `apps/desktop/.desktop-build/targets/win-x64/artifacts/` (`copera-code-<version>-win-x64.exe`, `.exe.blockmap`, `stable.yml`, `win-x64-release.json`).

Verify the installer, app and Computer Use helper before installing. Use the same SignTool path as in the signing file.

```powershell
$tool = '<absolute path to signtool.exe>'
$artifacts = 'apps/desktop/.desktop-build/targets/win-x64/artifacts'
$exe = Get-Item "$artifacts/copera-code-*-win-x64.exe"
$app = "$artifacts/win-unpacked"
$helper = "$app/resources/app.asar.unpacked/dsh/node_modules/@deepseek-ai/dsh-cua-windows/native/bin/win-x64/dsh-cua-windows.exe"
foreach ($file in @($exe.FullName, "$app/Copera Code.exe", $helper)) {
    & $tool verify /pa /all /tw /v $file
    if ($LASTEXITCODE -ne 0) { throw "Signature or timestamp verification failed for $file" }
    Get-AuthenticodeSignature -LiteralPath $file | Format-List Status, SignerCertificate, TimeStamperCertificate
}
Get-Content "$app/resources/app-update.yml"
Get-FileHash -Algorithm SHA256 $exe.FullName
```

Require `Valid`, a timestamp and the approved publisher on all three files. Check that the embedded `publisherName` matches their `CN`, `O` and `C`, the channel is `stable` and the feed points to `https://desktop.copera.io/copera-code/win-x64/`. Azure leaf thumbprints can change on renewal.

**Smoke checks (first Windows run).** Install the signed installer as a normal user and record pass or fail for each line:

| # | Check | Expected |
|---|---|---|
| W1 | SmartScreen | Record any "Windows protected your PC" prompt and the displayed publisher |
| W2 | Installer | Copera branding and "Copera Code" texts; per-user install, no administrator prompt, default folder `%LOCALAPPDATA%\Programs\Copera Code` |
| W3 | Start menu and icons | "Copera Code" shortcut; exe, taskbar and tray icons are Copera's; tray tooltip and menu say Copera Code |
| W4 | First launch | Opens the main window with the Copera sign-in; no DeepSeek welcome window |
| W5 | Sign-in and chat | Browser OAuth sign-in completes; data home is `%USERPROFILE%\.copera-code`; a chat message gets a reply |
| W6 | URL scheme | `reg query HKCU\Software\Classes\copera-code` exists after first launch; `start copera-code://open` focuses the app |
| W7 | Updater, no CLI | A "Check for Updates…" item that reports the installed version as current (or offers a newer upload); no "Manage dsh Command…" item; no `copera-code` on the user `PATH`; no `resources\runtime\cli` folder; `resources` contains `LICENSE`, `THIRD_PARTY_NOTICES.md` and `OFL-Inter.txt` |
| W8 | Language, theme, close | Switching language and light/dark theme works; record what closing the window does (tray or exit); no text says "DeepSeek Harness" |
| W9 | Electron data folder | Record the real folder; expected `%APPDATA%\copera-code`. If it differs, report it so signing.md can be corrected |
| W10 | Uninstall | Settings → Apps → Copera Code → Uninstall. Then `HKCU\Software\Classes\copera-code` is gone, `%USERPROFILE%\.copera-code` **remains**, and `%USERPROFILE%\.dsh` is untouched. Record which Electron folders were removed |
| W11 | Network | While signed in, the app's connections (`Get-NetTCPConnection -OwningProcess <pid>`) go only to loopback and to `api.copera.ai` / `app.copera.ai` |
| W12 | Product lock | Put a `cordis.patch.yml` in `%USERPROFILE%\.copera-code` that enables a forbidden row, for example `llm-pi-ai`. The app must refuse to start, and the dialog must show `Copera Code product lock: …`. Delete the file afterwards; create it only if it did not exist. If the packaging smoke test itself refuses with a product-lock error, that is a false positive: report it |
| W13 | Computer use | `Get-AuthenticodeSignature "$env:LOCALAPPDATA\Programs\Copera Code\resources\app.asar.unpacked\dsh\node_modules\@deepseek-ai\dsh-cua-windows\native\bin\win-x64\dsh-cua-windows.exe"` is `Valid` with the Copera certificate. Ask the agent to read the window title of an app you approve (for example Notepad): it asks for access first, then answers; Task Manager shows the helper as "Copera Code Computer Use" |

## Upload

Upload a target only after its verify and smoke checks pass and the release owner approves it. Uploading replaces the channel file, so every installed Copera Code on that target is offered the build within about 10 minutes.

Through the Copera admin, upload the target's files from its artifacts directory into the folder `copera-code/<target>/` of `desktop.copera.io`, the channel file last:

| Target | Folder | Files, in this order |
|---|---|---|
| `mac-arm64` | `copera-code/mac-arm64/` | `copera-code-<version>-mac-arm64.zip`, `.zip.blockmap`, `.dmg`, then `stable-mac.yml` |
| `win-x64` | `copera-code/win-x64/` | `copera-code-<version>-win-x64.exe`, `.exe.blockmap`, then `stable.yml` |

Upload the files unchanged: the channel file names the update by a relative URL, so it must sit in the same folder as the files it names. Then check the feed:

```sh
curl -fsS https://desktop.copera.io/copera-code/mac-arm64/stable-mac.yml
curl -fsS https://desktop.copera.io/copera-code/win-x64/stable.yml
```

Each must show the new `version` and the file name of this build.

## Rules

- Never commit `.env.macos`, `.env.windows`, `.p12`, `.cer`, `.p8`, or any password or PIN. Never paste them into chat, issues or logs.
- Do not run `npm publish`. Do not run the upstream `upload:*` commands (they target Tencent COS). Never put Copera Code files in the `latest/` folder of `desktop.copera.io`; it belongs to the Copera Electron app.
- Do not commit or push without the release owner's go-ahead. If you change a file that came from upstream DeepSeek Harness, add a `COPERA:` marker and a line in [upstream-edits.md](upstream-edits.md).
- Test against production (`api.copera.ai`) with your own Copera account.

## Hand back

Send to the release owner:

- the built commit SHA;
- the artifacts (`.dmg`, `.zip`, `.exe`) with their SHA-256;
- the `curl` output of each feed after the upload, or the reason a target was not uploaded;
- the output of the verify commands above, with no secrets;
- the W1–W13 table filled in, and the macOS computer use check;
- any failure, with its stage log `apps/desktop/.desktop-build/packaging-runs/<run>/events.jsonl`.
