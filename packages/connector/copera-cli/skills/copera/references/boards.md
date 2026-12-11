# Boards, tables, and rows

A board holds tables; a table has typed columns; rows hold one value per column. Always read the table's column definitions before writing a row: column IDs, option IDs, and member IDs come from the workspace, never from guesses.

## Discover

- `copera boards list --query "<name>" --json`
- `copera tables list --board <board> --json`
- `copera tables get <table> --board <board> --json` returns the columns with their IDs, types, and the options of select columns.
- `copera workspace members --query "<name>" --json` returns user IDs for person columns.

## Read rows

- `copera rows list --board <board> --table <table> --json`, with `--query "<text>"`, `--sort <columnId>:asc`, `--limit <n>`, and `--filter @filter.json`.
- A filter is `{"match": "and", "conditions": [{"column_id": "<id>", "operator": "<op>", "value": <v>}]}`. Operators: text `equals`, `contains`, `starts_with`, `is_empty`; number `gt`, `gte`, `lt`, `lte`; select `equals`, `includes`; date `before`, `after`, `between`, `today`, `last_7_days`, `current_month`. `is_empty` and `is_not_empty` take no value; `between` takes `[startISO, endISO]`.
- Across tables: `copera rows query --data @query.json` with `{"mode": "preview", "tables": [{"boardId": "<board>", "tableId": "<table>", "filter": {...}}]}`; the result has `totalCount`, `perTable`, and preview rows.
- `copera rows get <row> --board <board> --table <table> --json`.

## Write rows

- Create: `copera rows create --board <board> --table <table> --data @row.json --json` with `{"columns": [{"columnId": "<id>", "value": "Maria"}, {"columnId": "<select>", "value": "<optionId>"}, {"columnId": "<person>", "value": ["<userId>"]}]}`. Match the value form the table reports for each column type.
- Update: `copera rows update <row> --board <board> --table <table> --data @row.json --json` with only the columns that change.
- Many rows: `copera rows bulk --help`.
- Comment: `copera rows comment --help`.

## Boards and tables

- `copera boards create --help`, `copera tables create --help`, and `copera tables columns --help` create structure. Create boards or tables only when the person asks for them.
- `copera tables export --help` exports a table view to a file.
