# Changelog

All notable changes to `@refhub/cli` are documented in this file.

Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); this
project uses [Semantic Versioning](https://semver.org/). History prior to
1.5.0 was not tracked in this file.

## [Unreleased]

## [4.0.0] - 2026-12-28

### Removed
- **Node 18 and 20 are no longer supported:** the CLI needs **Node 22.12 or newer** (`engines`). Both are past end of life (April 2025 and April 2026). On Node 18 or 20, stay on 3.x: `npm install -g @refhub/cli@3`.

### Changed
- **Dependencies:**
  - `commander` 12 → 15 (Dependabot #47), which needs Node 22.12;
  - `chalk` 5 → 6 (#49), which needs Node 22;
  - `@types/node` 20 → 26 (#46).
- **Output is unchanged:** every command's help (91 commands and subcommands), the errors and the exit codes match 3.2.1, except that commander 15 wraps a few help lines one word differently.
- **CI runs on Node 22** (it ran on 20).
- **README:** a note at the top for older Node, and a Node compatibility chart (Node 18–26: each version's support status, and which CLI to install).


## [3.2.1] - 2026-12-28

### Added
- **Dependabot** (`.github/dependabot.yml`): npm updates once a month, minor and patch grouped into one PR, majors on their own. Security fixes open immediately once alerts are on in the repository settings.

### Changed
- **Database types synced with refhub.io** (`npm run types:sync`): `api_keys.oauth_client_id` and the `oauth_clients` and `oauth_requests` tables from refhub's OAuth server (refhub.io #513). Types only; the CLI's behaviour doesn't change.
- **Database types synced again:** `merge_vault_copies()` from refhub.io #540 (find_duplicates in a vault). Types only.
- **Dependencies:** `tsx` 4.21 → 4.23 (Dependabot #45; dev only: `npm run dev` and the smoke test).

## [3.2.0] - 2026-12-27

### Added
- **`refhub tags apply`** (API 3.22.0, refhub-io/.netlify#143; part of refhub-io/.netlify#102): adds and removes tags on up to 50 items in one go, all or nothing. Tags come as ids (`--add`, `--remove`) or names (`--add-name`, repeatable; a name the vault lacks is created).
- **`refhub sections arrange --file <arrangement.json>`**: the owner's sections in one go, all or nothing. It makes, renames, orders and fills sections, and removes some.
- Client methods `applyTags` and `arrangeSections`, with drift-check sample calls.

### Changed
- `refhub.api` is now `>=3.22.0 <4`; `api-openapi.json` is re-pinned from API 3.22.0.

## [3.1.0] - 2026-12-27

### Added
- **`items search` without `--vault` searches all your papers** (API 3.21.0, refhub-io/.netlify#140; part of refhub-io/.netlify#102). It uses `GET /api/v1/search`: your library, your vaults and vaults shared with you, with the vaults each paper is in. A key limited to some vaults searches only those (`meta.scope` says which).
  - Pages by cursor: `--cursor <meta.next_cursor>`. In `--table` mode the next cursor goes to stderr as `{ "hint": "more_results", ... }`, and a `vaults` column names each paper's vaults.
  - `--cursor` with `--vault`, or `--page` without it, is a usage error.
  - New client method `searchLibrary`.

### Changed
- `refhub.api` is now `>=3.21.0 <4`, since `items search` uses a route added in 3.21.0. `api-openapi.json` re-pinned from API 3.21.0, and `src/generated/database.ts` synced with refhub.io (the library functions take a vault scope).
- `items search --help`: `--q` says "newest first" instead of "best first". Since API 3.21.0 the vault search matches every word and lists newest first, as the web app's vault view does.

## [3.0.5] - 2026-12-26

### Fixed
- Docs: `RELEASE.md` describes the drift check as it is since 3.0.4 (`api-openapi.json`, sample calls in `scripts/api-calls.mjs`, adding one for each new client method); `AGENTS.md`'s search example used `--query`, which doesn't exist: it's `--q`.

## [3.0.4] - 2026-12-26

### Changed
- **The API drift check checks fields, not just routes** (refhub-io/.netlify#101). `scripts/route-drift.mjs` now reads the API's OpenAPI description (`GET /api/v1/openapi.json`, pinned as `api-openapi.json`; `api-routes.json` is gone).
  - Every method of the client is called with sample arguments (`scripts/api-calls.mjs`) against a fake fetch, and every request it would send is validated.
  - The route must be there and not deprecated; body fields must be ones the route takes, of the right type; query params must be ones the route declares; path ids must match. The API version must be in `refhub.api`.
  - A test fails when a client method has no sample call, so new methods can't slip past.
  - `npm run routes:check` / `routes:pin` and the daily `api-drift` workflow (now `npm ci` first) use it. Ajv and ajv-formats are dev dependencies only.

## [3.0.3] - 2026-12-26

### Changed
- `items search --help` says what each filter matches: `--author` is part of an author's name, in any case or word order (API 3.17.1, refhub-io/.netlify#133), and `--q` is a word search over title, abstract, venue, authors and keywords. Before, `--author` had no description and `--q` said "full-text search".

## [3.0.2] - 2026-12-26

### Fixed
- **Number options are checked before anything is sent.** `--page`, `--limit` (audit, inbox, items list/search, discover, relations scan) must be a positive whole number, and `--position` (sections) a whole number; anything else stops the command with a clear message. `parseInt` used to send `NaN` or `null`, which API 3.15.0 refuses (and earlier versions silently ignored). `items search --year` uses the same parser as `items add/update` ("must be a whole year"), and `--year ""` searches without a year instead of sending an empty one.
- **`items changes` gets every changed item.** API 3.16.0 pages the changes feed (up to 1,000 a page, `meta.total`); the client follows the pages. An older API, which sends everything at once without a total, is asked once.
- `src/generated/database.ts` synced with refhub.io's generated types (`npm run types:sync`); CI's database-types check had drifted.

## [3.0.1] - 2026-12-23

### Added
- API drift check (refhub-io/refhub.io#445). `package.json` declares the API versions the CLI supports (`"refhub": { "api": ">=3.7.0 <4" }`), and `api-routes.json` pins the API's route list (`GET /api/v1/routes`, API 3.7.0+).
  - A test checks every route `src/client.ts` calls against the pinned list, and fails on a missing or deprecated route or an unsupported API version.
  - The daily `API drift` workflow runs the same check against the live API and opens (or comments on) an issue when something the CLI uses changed.
  - `npm run routes:check` runs the check against the pinned list, and `npm run routes:pin` re-pins the live list.
- `src/generated/database.ts` synced from refhub.io (it had fallen behind, which failed the Database types check).
- Nothing changes for users: commands, options and output are as in 3.0.0.

## [3.0.0] - 2026-12-19

### Changed
- Version 3.0.0, to match refhub 3.0. Nothing breaks: commands, options and output are the same as in 1.11.0.
- README: `vaults create` and `vaults update` take `--abstract`, and `vaults shares add` takes `--name`.

## [1.11.0] - 2026-12-14

### Added
- **`refhub import url --title <title>`.** The API takes a title for a URL import and doesn't fetch the page, so without one the item is titled with the URL's host name.

- **API errors print their `details`.** The CLI kept only `retry_after_seconds` from the API's `error.details` and dropped the rest, so a `409 duplicate_doi` didn't say which item, an `invalid_relation_type` didn't list the allowed types, and `413 pdf_too_large` didn't give the Drive link. Errors now print `details` when the API sends it (`RefHubError.details`).

### Changed
- `src/generated/database.ts` synced with refhub.io's generated types (`npm run types:sync`): they now have the API rate-limit table and function (refhub-io/refhub.io#420). Nothing in the CLI uses them.
- **`import bibtex`'s result type has `duplicates`**: entries already in the vault, skipped by API 2.18.0+ (refhub-io/.netlify#93), which also answers `import doi` for a DOI already there with `409 duplicate_doi`. The README says so.

### Removed
- **`docs/superpowers/` is no longer in the repo**: the CLI's original design spec and implementation plan (April 2026), long since shipped and superseded by the README. They're git-ignored, so local copies stay.

## [1.10.2] - 2026-12-13

### Fixed
- **`refhub import bibtex` works.** It sent the BibTeX as `bibtex`, but the API reads `content`, so every BibTeX import failed with `400 invalid_body`. It now sends `content`, which every API version accepts.
- **The import commands' result types match the API's responses.** `import bibtex` returns `{ created, errors, skipped_fields }` (the type said `{ created, skipped }`), and `import doi` and `import url` return the paper itself (the type said `{ item }`). Output is unchanged: the commands print what the API returns.

### Changed
- **`import url`'s help no longer promises an Open Graph scrape.** The API doesn't fetch the page; the item is titled with the URL's host name.
- **The README documents `--tags` on the import commands.** It needs the API at 2.17.11 or later, which applies `tag_ids` on import (earlier versions ignored it).

## [1.10.1] - 2026-12-13

### Changed
- **The API's records are typed from refhub.io's generated database types** (refhub-io/refhub.io#267). `Vault`, `Item`, `Section`, `Tag`, `Relation` and `InboxItem` were hand-written; they're now each a database row from `src/generated/database.ts` (a verbatim copy of refhub.io's `types.ts`), picking the columns the API selects plus what it adds (`item_count`, `tag_ids`, `drive_pdf_url`). Their fields now say which can be null (a paper's `year`, `doi`, `authors`, a vault's `description`), where the hand-written types said they might be absent. Commands and output are unchanged.
- `npm run types:sync` refreshes the copy; a new CI job, "Database types", fails when it differs from refhub.io's (not a required check, so a refhub.io migration doesn't block CLI pull requests).

## [1.10.0] - 2026-12-05

### Added
- `refhub pdf download --vault <id> --item <id> --output <path> [--force]` downloads a vault item's PDF from your linked Google Drive (#14). It needs API 2.11.0 or later (`GET /vaults/:vaultId/items/:itemId/pdf/content`, refhub-io/.netlify#67). The file streams through the API, which redirects to a one-minute link; no Google token is handed out (#14 had planned to fetch from Drive directly with one). It's your own copy, the one whose link is the item's `drive_pdf_url`. The PDF goes to a temporary file next to `--output` and is renamed when complete, so a failed download leaves nothing behind; an existing file is only replaced with `--force`. Prints `{ data: { path, bytes, filename } }`.

### Security
- `vitest` 1 → 4.1 (development only), and `npm audit fix` for the rest. This clears all nine `npm audit` findings (three critical, four high): `vitest`, `vite`, `vite-node`, `esbuild`, `tinypool`, `cross-spawn`, `nanoid`, `postcss` and `source-map-js`. All were in development tooling (`npm audit --omit=dev` already reported none), so nothing in the published package changed for it. vitest 4.1 rather than 5: 5 needs Node 22.12+ and Node 22's types, while the CLI supports Node 18+ and type-checks against Node 20.

## [1.9.0] - 2026-12-03

### Changed
- `--table` shows a single record, from `get`, `create`, `update` and the like, as a two-column key/value table instead of falling back to JSON (#24). Lists are unchanged, and JSON output, the default, is unchanged.

### Fixed
- A rate-limited `export` reports `retry_after_seconds`, like every other command (#24). Both request paths now read errors the same way.
- Every id in a request path is URL-encoded, not only in the two PDF calls. An id containing `/`, `?` or `#` can't change which route is called.

### Internal
- One error path for every command (#24). A command called wrongly throws a `UsageError`, which `run()` prints as `{ error: { code, message } }` with exit code 2, exactly as the 20 inline error writes did. One `action()` wrapper replaces the API-key and error-handling boilerplate in all 54 commands, and only resolves the API key when a command needs it, so each command keeps its order of checks. Output and exit codes are unchanged for every usage error, with and without an API key.
- Tests for `discover`, the one command that had none.

## [1.8.1] - 2026-12-02

### Fixed
- `relations list`, `create` and `update` refuse an unknown `--type` before calling the API, and list the allowed types: `cites`, `extends`, `builds_on`, `contradicts`, `reviews` and `related` (#25). The value used to go to the API as typed.
- The `Tag` and `Relation` types match what the API returns. They declared fields it never sends (`Tag.vault_id`, `Tag.updated_at`, `Relation.vault_id`, `Relation.updated_at`), and lacked `Tag.depth` and `Relation.created_by`.

### Changed
- `inbox list --limit` is sent as `per_page`, the API's paging parameter for every list since API 2.9.0 (refhub-io/.netlify#47). An older API ignores it and returns its default of 50.

## [1.8.0] - 2026-11-27

### Added
- `--author <name>` on `items add` and `items update`: one author per flag, repeatable, with commas kept, so `--author "Smith, John"` is one author (#23).

### Changed
- `--authors` splits on `;` when the value contains one (`"Smith, John; Doe, Jane"`). Without a `;` it still splits on commas, as before, and prints an `authors_split_on_commas` hint (#23).
- One empty-value rule for item flags (#23). On `items update`, an empty value clears an optional field. `--doi ""`, `--year ""`, `--authors ""` and `--tags ""` used to be ignored or send invalid data and now clear, like `--url ""` and `--notes ""` already did. `--title ""` is rejected, because every item needs a title. On `items add`, empty optional values are left out instead of being sent as empty strings.
- `--year` must be a whole year; anything else is a usage error instead of being sent as `NaN`.

### Fixed
- `dist/` is no longer tracked in git. The committed build was stale (it had no `inbox` command), so running the CLI from a fresh clone gave an outdated CLI. A new `prepare` script builds on `npm install`, so clones and git installs get a current build. npm releases are unaffected; CI has always built them fresh.
- `npm run smoke` now deletes its test vault when a step fails. Before, any failure exited before cleanup and left a `smoke-test-*` vault in the live account.

## [1.7.0] - 2026-09-13

### Added
- `refhub inbox list/capture/accept/reject/merge/postpone/delete` — capture papers into a staging queue and file them into a vault later, matching the new `.netlify` `/api/v1/inbox` route family. Unlike every other command group, inbox items are account-scoped, not vault-scoped, until `accept` files one. `capture` has three subcommands (`doi`/`bibtex`/`manual`); `bibtex` is bulk, one inbox item per entry. `reject`/`merge`/`delete` require `--confirm` — none of the three can be undone.
- `--page`/`--limit` on `inbox list` — the backend paginates (default 50, max 200) and the command was silently truncating queues past the first page until this was added.
- `InboxItem` type.

## [1.6.0] - 2026-09-08

### Added
- `refhub sections list/create/update/delete` — manage curated vault sections. List needs viewer access; create/update/delete require vault owner access.
- `--section <sectionId>`/`--unset-section`/`--featured`/`--unfeature`/`--featured-note <text>` on `items update`. These are vault-local curation fields; the backend requires vault owner access to set any of them, distinct from the editor-level access needed for the rest of `items update`.
- `refhub relations scan --vault <id> [--item <itemId>] [--dry-run] [--limit <n>]` — scans each item's Semantic Scholar references/citations, matches them against sibling vault items by DOI or exact title, and creates `cites` relations for new matches. Pure client-side orchestration on the existing `discover`/relations building blocks, mirroring `enrich`'s pattern — no new backend route.
- `Section` type, and `section_id`/`section_position`/`featured`/`featured_note` fields on `Item`.
- `refhub vaults archive <vaultId> --confirm` — permanently archives a vault via the new `POST /vaults/:vaultId/archive` backend route. There is no unarchive command; this cannot be undone.
- `archived_at` on the `Vault` type, and surfaced in `vaults list`/`vaults get` output.

## [1.5.0] - 2026-07-08

### Added
- `--url` and `--pdf-url` flags on `items add`/`items update`, matching the
  full publication field set the API already accepts.
- `bin/refhub.js` as a dedicated CLI entry point.
- `drive_pdf_url` on the exported `Item` type, matching what `items
  get`/`items list`/`items update` now return.

### Changed
- `refhub pdf upload` always uses the resumable Drive upload flow now,
  regardless of file size — the raw-bytes upload path (and its ~6 MiB
  practical ceiling) is gone, matching the backend's resumable-only pivot.
- Renamed the PDF upload result's `pdfUrl` field to `driveUrl` internally,
  to stop colliding in name with the unrelated `pdf_url` publication field.
- `--url` on `items update` now clears the field on an empty string
  (`!== undefined` check), matching `--notes`/`--pdf-url` behavior instead
  of a truthy check.
- Build script simplified to plain `tsc` — the post-build shebang/chmod
  hack that manually patched `dist/index.js` is gone. The shebang now
  lives in `bin/refhub.js`, which dynamically imports the compiled
  `dist/index.js`. Verified via a real `npm uninstall -g` /
  `npm install -g .` cycle that the global install resolves correctly.

### Fixed
- `dist/` is rebuilt to match the resumable-only source (it had drifted
  out of sync with `src/` after earlier fixes landed).
- README no longer claims there's "no route to read a stored Drive PDF
  URL back" — `drive_pdf_url` is now exposed on `items get`/`items
  list`/the refreshed row from `items update`.
