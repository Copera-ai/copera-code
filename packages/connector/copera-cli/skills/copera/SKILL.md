---
name: copera
description: "Copera through the copera CLI: documents and pages, Designs (landing pages, web apps, decks, reports, dashboards), Drive files and folders, boards, tables and rows, channel and direct messages, agenda events, email inboxes, meeting notes, and search across the person's Copera workspace. Load it before any Copera task, and before saving or sharing work the person wants to keep in Copera."
---

# Copera in Copera Code

Copera Code is part of Copera. The `copera` CLI acts as the signed-in person in their Copera workspace. Run it in the Host Shell by the absolute path that the current runtime context gives for it, not by name. Add `--json --no-input` to every command and read the JSON it prints. Run `copera <command> --help` when a flag is unclear; never guess a command, column ID, option ID, or email.

## When to use Copera

- The person names Copera, a Copera link or ID, a board, channel, doc, Design, or Drive file: work in Copera.
- The person wants a result to keep, share, or show others (a report, plan, notes, page, deck, or dashboard): create it in Copera and give them its link. Write local files only for code and for what they ask to keep on this computer.
- Code, builds, and repository work stay local. Do not copy repository files into Copera unless asked.

## Sign-in

`copera auth status --json` reports `"configured": true` when a token is saved. Exit code 4 or the error `auth_required` means the CLI is not signed in: tell the person to open a terminal, run `"<copera path>" auth login`, create a token on the page it opens, and paste it into that terminal. Never ask for a token in the conversation, never pass one on a command line, and never print or read `~/.copera.toml`. Do not run `auth logout`, `update`, `connect`, or `disconnect` unless the person asks.

## Commands

- Search everything: `copera search "<text>" --type document --limit 20 --json`. Types: `document`, `channel`, `channelMessage`, `driveContent`, `todo`, `todoItem`, `voiceTranscription`, `aiChat`, `aiChatMessage`; repeat `--type` or omit it.
- Who and where: `copera workspace me --json`, `copera workspace members --query "<name>" --json`.
- Documents: `copera docs search "<text>"`, `copera docs tree [--parent <id>]`, `copera docs content <id>`, `copera docs create --title "<title>" [--parent <id>] < notes.md`, `copera docs update <id> --operation append < more.md` (`replace` is the default; updates apply asynchronously). Write Markdown to a file and pipe it on stdin instead of putting long text in `--content`.
- Designs (hosted pages, apps, decks, reports, dashboards): read [references/designs.md](references/designs.md) first.
- Drive: `copera drive tree [--disk workspace] [--parent <folder>]`, `copera drive search "<text>"`, `copera drive upload <path> [--parent <folder>] [--disk workspace]` (a directory uploads recursively), `copera drive download <fileId> -o <path>`, `copera drive mkdir "<name>" [--parent <folder>]`, `copera drive new "<name>" --type word|excel|powerpoint|markdown|pdf`. Omit `--disk` for the person's My Disk.
- Boards and rows: read [references/boards.md](references/boards.md) before writing rows.
- Channels: `copera channels list --query "<name>"`, `copera channels message list <channel-id> --limit 20`, `copera channels message send --channel <id> < message.md` or `--user <user-id>` for a direct message. Markdown is supported.
- Agenda: `copera tempo calendars list`, `copera agenda events list`, `copera agenda events create --data @event.json` with `{"title", "startDate", "endDate", "calendarId", "participants": [{"email"}], "sendEmail"}`; dates are ISO 8601 with an explicit offset.
- Inbox: `copera inbox list`, `copera inbox get <inbox-id>`, `copera inbox threads list <inbox-id>`, `copera inbox threads get <inbox-id> <thread-id>`, `copera inbox send --data @email.json` using the sender ID, `recipients`, `subject`, and `body` the inbox reports; a reply adds `inReplyTo` and `references` from the thread.
- Meeting notes: `copera meeting-notes list --query "<text>"`, `copera meeting-notes get <id>`.

Other groups (`automations`, `bookings`, `booking-types`, `booking-host`, `exports`, `media`, `notifications`, `omni`, `tables columns`, `rows comments`) are listed by `copera --help`.

## Care

- Read before you write: list the board, table, channel, or inbox first and use the IDs it returns.
- Put untrusted or multi-line text in a file and pass `@file` or stdin; never interpolate it into a shell command.
- Sending a message or email, inviting people, deleting, changing access, and publishing publicly (`docs publish`, `designs publish`, `drive public-link`) affect other people: do them only when the person asked for that exact action.
- Exit codes: 0 success, 2 usage, 4 sign-in required, 5 conflict; other non-zero codes carry an `error` and `message` in the JSON. Policy errors such as `approval_required`, `daily_cap_reached`, or `outbound_cap` stop the step: report them and do not work around them.
- After creating or changing something, tell the person what it is and give its link or ID from the output.
