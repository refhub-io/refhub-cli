# refhub cli

> command-line execution layer for the [refhub.io](https://refhub.io) API.  
> manage vaults, papers, tags, and relations — scriptable, pipeable, agent-ready.

[![npm](https://img.shields.io/npm/v/@refhub/cli?style=flat-square)](https://www.npmjs.com/package/@refhub/cli)

> **cli 4.0 needs node 22.12 or newer.** on node 18 or 20, install the last 3.x release instead:
> `npm install -g @refhub/cli@3`. see [node compatibility](#-node-compatibility).

---

## // install

```bash
npm install -g @refhub/cli
```

**requires** node ≥ 22.12. on older node, use `npm install -g @refhub/cli@3`.

### // node compatibility

| node | node's own support | cli to use | install |
|---|---|---|---|
| 26 | active lts (until apr 2029) | 4.x | `npm install -g @refhub/cli` |
| 24 | active lts (until apr 2028) | 4.x | `npm install -g @refhub/cli` |
| 22.12+ | maintenance lts (until apr 2027) | 4.x | `npm install -g @refhub/cli` |
| 22.0–22.11 | maintenance lts | 3.x | `npm install -g @refhub/cli@3` |
| 20 | end of life (apr 2026) | 3.x | `npm install -g @refhub/cli@3` |
| 18 | end of life (apr 2025) | 3.x | `npm install -g @refhub/cli@3` |

3.x gets no new features. check your version with `node --version`.

### install from source

```bash
git clone https://github.com/refhub-io/refhub-cli
cd refhub-cli
npm install
npm run build
npm link
```

---

## // auth

The CLI uses a refhub API key for normal agent/runtime work:

**API key** — required for all vault/item/tag/relation/import/export/audit commands:
```bash
export REFHUB_API_KEY=your_key_here
# or pass inline:
refhub --api-key <key> vaults list
```
Resolution order: `--api-key` flag → `REFHUB_API_KEY` env → exit 3.

Session JWTs are no longer required for CLI enrichment or item PDF upload. Browser/account setup flows still use refhub web auth: API key creation/revocation and Google Drive connect/disconnect.

---

## // usage

```
refhub [--api-key <key>] [--table] <command> [subcommand] [options]
```

| flag | behavior |
|------|----------|
| `--api-key` | override `REFHUB_API_KEY` |
| `--table` | human-readable table output (default: json) |
| `--version` | print version |
| `--help` | available on every command and subcommand |

output to stdout is always json by default — pipe-friendly:

```bash
refhub vaults list | jq .data
refhub items search --vault <id> --q "attention" | jq '.data[].title'
```

errors always go to stderr as json, regardless of `--table`.

---

## // commands

### vaults

```bash
refhub vaults list
refhub vaults get <vaultId>
refhub vaults create --name <n> [--description] [--abstract] [--color] [--visibility] [--category]
refhub vaults update <vaultId> [--name] [--description] [--abstract] [--color] [--category]
refhub vaults delete <vaultId> --confirm
refhub vaults archive <vaultId> --confirm
refhub vaults visibility <vaultId> --visibility <private|protected|public> [--slug]

# shares
refhub vaults shares list <vaultId>
refhub vaults shares add <vaultId> --email <e> [--name <n>] --role <viewer|editor>
refhub vaults shares update <vaultId> <shareId> --role <viewer|editor>
refhub vaults shares remove <vaultId> <shareId>
```

### items

```bash
refhub items list --vault <id> [--page] [--limit]
refhub items get --vault <id> <itemId>
refhub items add --vault <id> --title <t> [--author "Smith, John" ...] [--authors "Smith, John; Doe, Jane"] [--year] [--doi] [--url] [--pdf-url] [--tags <id,id>] [--notes]
refhub items update --vault <id> <itemId> [--title] [--author ... | --authors] [--year] [--doi] [--url] [--pdf-url] [--tags <id,id>] [--notes] [--section <sectionId> | --unset-section] [--featured | --unfeature] [--featured-note <text>]
refhub items delete --vault <id> <itemId> --confirm
refhub items upsert --vault <id> --file <items.json> [--idempotency-key]
refhub items preview --vault <id> --file <items.json>
refhub items search [--vault <id>] --q <query> [--author] [--year] [--doi] [--tag] [--limit] [--page (with --vault) | --cursor (without)]
refhub items stats --vault <id>
refhub items changes --vault <id> --since <ISO>
```

`--tags` on update is a **full replacement**, not an append. a warning is printed to stderr.

`--pdf-url` sets the frontend's `publisher_pdf` field (a link to a publisher-hosted PDF). it is distinct from the frontend's `drive_pdf` field (the Google Drive-hosted copy created by `refhub pdf upload`, see below) — the Drive copy is readable back afterward too, as `drive_pdf_url` on item reads (see the `pdf` command below).

authors: repeat `--author` once per author (commas are kept, so `--author "Smith, John"` is one author), or pass them all to `--authors` separated by `;`. Without a `;`, `--authors` still splits on commas, as before, and prints a hint.

search: without `--vault`, `items search` searches every paper you can read (your library, your vaults and vaults shared with you; `GET /api/v1/search`). Each paper lists the vaults it is in (`vaults`, `copies`). Pages come by cursor: pass the answer's `meta.next_cursor` to `--cursor` (in `--table` mode it is printed to stderr). A key limited to some vaults searches only those, and `meta.scope` lists them. With `--vault`, it searches that vault and pages with `--page`. Both match every word of `--q` and list newest first, as the web app does.

empty values: on `items update`, an empty value clears that field (`--doi ""`, `--year ""`, `--authors ""`, `--tags ""` and so on); `--title` can't be empty. On `items add`, an empty optional value is simply left out.

`--section`/`--unset-section`/`--featured`/`--unfeature`/`--featured-note` are vault-local curation fields — grouping and highlighting items for display on public vault pages. **Setting any of them requires vault owner access**, even for an api key with `vaults:write` scope held by a non-owner editor share — the backend runs a second, owner-level access check for these specific fields, separate from the editor-level check for everything else `items update` can change.

### sections

Curated sections group a vault's items for display on public vault pages. Listing needs only viewer access; create/update/delete require **owner** access (`vaults:admin` scope, and the caller must own the vault — an editor share cannot manage sections even with `vaults:admin`).

```bash
refhub sections list --vault <id>
refhub sections create --vault <id> --name <n> [--description] [--position]
refhub sections update --vault <id> <sectionId> [--name] [--description] [--position]
refhub sections delete --vault <id> <sectionId>
refhub sections arrange --vault <id> --file <arrangement.json>
```

deleting a section unfiles its items (`section_id` is cleared) rather than deleting them.

`sections arrange` does it all in one go, all or nothing (API 3.22.0+): the file is `{ "sections": [{ "section_id"?, "name", "description"?, "item_ids"? }], "remove_section_ids"?: [...] }`. Sections are listed in their new order; one without `section_id` is created. With `item_ids`, those items are filed there in that order and the section's other items leave it; without, its items stay. Sections not listed keep their order after these. With sections to remove, `sections` can be left out.

### tags

```bash
refhub tags list --vault <id>
refhub tags create --vault <id> --name <n> [--color] [--parent]
refhub tags update --vault <id> <tagId> [--name] [--color] [--parent]
refhub tags delete --vault <id> <tagId>
refhub tags attach --vault <id> --item <itemId> --tags <id,id>
refhub tags detach --vault <id> --item <itemId> --tags <id,id>
refhub tags apply --vault <id> --items <id,id> [--add <id,id>] [--add-name <name> ...] [--remove <id,id>]
```

`tags apply` tags up to 50 items in one go, all or nothing (API 3.22.0+). `--add-name` matches the vault's tag in any case; a name the vault lacks is created. It answers with what changed (`links_added`, `links_removed`, `created`).

### relations

```bash
refhub relations list --vault <id> [--type]
refhub relations create --vault <id> --pub <pubId> --related <pubId> [--type <cites|extends|builds_on|contradicts|reviews|related>]
refhub relations update --vault <id> <relationId> --type <...>
refhub relations delete --vault <id> <relationId>
```

`refhub relations scan` is client-side orchestration on top of the existing `discover`/manual-relation building blocks — there is no dedicated backend route for it, same as `enrich`. For each vault item with a DOI, it looks up the item's Semantic Scholar paper id, fetches its references and citations, and matches each returned paper against sibling items already in the same vault (DOI match first, falling back to an exact, case-insensitive title match), mirroring the refhub frontend's own relationship-suggestion matching. Every match becomes a `cites` relation — item → reference for references, matched-paper → item for citations — skipping any pair that already has a relation between them.

```bash
refhub relations scan --vault <id> [--item <itemId>] [--dry-run] [--limit <n>]
```

- omit `--item` to scan every item in the vault that has a DOI
- `--dry-run` reports what would be created without writing anything
- `--limit` caps references/citations fetched per item from Semantic Scholar (1–25, same as `discover references`/`discover citations`)
- rate-limited client-side to roughly 1 item/s (each item makes 3 Semantic Scholar requests); backend cache/rate-limit/stale fallback also applies
- only ever proposes `relation_type: "cites"` — there's no basis in citation-graph data alone for `extends`/`contradicts`/etc., those remain manual via `relations create`/`update`

### inbox

capture papers now, file them into a vault later. unlike every other command group, inbox items have no `--vault` — they belong to the account until `accept` files one.

```bash
refhub inbox list [--page <n>] [--limit <n>]
refhub inbox capture doi <doi>
refhub inbox capture bibtex (--bibtex <string> | --file <path>)   # bulk -- one inbox item per entry
refhub inbox capture manual --title <title>
refhub inbox accept <itemId> --vault <id> [--tags <id,id>]
refhub inbox reject <itemId> --confirm
refhub inbox merge <itemId> --confirm
refhub inbox postpone <itemId>
refhub inbox delete <itemId> --confirm
```

- `list` is paginated server-side (default 50 per page, max 200) — pass `--page`/`--limit` to see more than the first page.
- `merge` files the item as a duplicate of whatever match the backend already found for it (`duplicate_of_publication_id`) — it does not accept a `--vault`/target of your own choosing.
- `reject`/`merge`/`delete` require `--confirm`: none of the three can be undone. `accept` and `postpone` don't need it — accept files real data rather than discarding it, and postpone only reorders the queue.
- `capture bibtex` inserts entries one at a time server-side with no idempotency key — if one entry fails partway through a large batch, earlier entries in that batch are already created. Check `inbox list` before retrying the same content to avoid duplicates (tracked for a real fix as `.netlify#40`).

### import

```bash
refhub import doi --vault <id> --doi <doi> [--tags <id,id>]
refhub import bibtex --vault <id> (--bibtex <string> | --file <path>) [--tags <id,id>]
refhub import url --vault <id> --url <url> [--title <title>] [--tags <id,id>]
```

`--tags` tags every paper the import creates; each tag must belong to the vault, or nothing is imported. It needs the API at 2.17.11 or later: earlier versions ignore it. `import url` doesn't fetch the page: pass `--title`, or the item is titled with the URL's host name. From API 2.18.0, imports don't duplicate a paper the vault already has: `import doi` fails with `409 duplicate_doi` naming the existing item, and `import bibtex` skips such entries and lists them in `duplicates`. `import bibtex` prints `{ created, duplicates, errors, skipped_fields }`: an entry that fails is listed in `errors` while the rest are still created, and `skipped_fields` lists the BibTeX fields refhub has no place for.

### export

```bash
refhub export --vault <id> [--format json|bibtex]
```

### audit

```bash
refhub audit --vault <id> [--since <ISO>] [--until <ISO>] [--limit] [--page]
```


### discover

Semantic Scholar discovery/enrichment through API-key routes (`vaults:read`).

```bash
refhub discover search --query "visual analytics" [--limit 10]
refhub discover lookup (--doi <doi> | --title <title>)
refhub discover recommendations --paper <paperId-or-DOI:id> [--limit]
refhub discover related --paper <paperId-or-DOI:id> [--limit]
refhub discover references --paper <paperId-or-DOI:id> [--limit]
refhub discover citations --paper <paperId-or-DOI:id> [--limit]
refhub discover cited-by --paper <paperId-or-DOI:id> [--limit]
refhub discover add --vault <id> --file <semantic-scholar-results.json> [--idempotency-key]
```

`discover add` expects a JSON array of normalized Semantic Scholar paper objects, such as the `.data` returned by `discover search/recommendations/references/citations`, and upserts them into the target vault. Open-access PDF URLs are mapped to `pdf_url` where present.

### enrich

Enriches incomplete publication metadata by looking up each item's DOI against Semantic Scholar and patching missing fields (title, authors, year, abstract). Requires only the refhub API key (`vaults:read` for lookup plus `vaults:write` when patching items).

```bash
refhub enrich --vault <id> [--item <itemId>] [--dry-run]
```

- omit `--item` to process all items in the vault that have a DOI and missing fields
- `--dry-run` shows what would be updated without writing anything
- rate-limited client-side to 1 req/s; backend cache/rate-limit/stale fallback also applies

### pdf

Uploads a PDF file to the user's linked Google Drive and links it to a vault item, or downloads it again. Requires only the refhub API key (`vaults:write`) after Google Drive has been connected in the refhub web account UI.

```bash
refhub pdf upload --vault <vaultId> --item <itemId> --file <path/to/file.pdf>
```

- all PDF uploads use the resumable Drive flow, regardless of file size — there is no raw-body upload route anymore: `POST /api/v1/vaults/:vaultId/items/:itemId/pdf/session`, direct `PUT` of the PDF bytes to the returned Google Drive `upload_url`, then `POST /api/v1/vaults/:vaultId/items/:itemId/pdf/complete`
- max file size: 26 MB by default, matching the backend Google Drive upload limit
- on success the response body carries the resulting Google Drive URL directly: `{ data: { stored: true, provider: "google_drive", fileId, driveUrl, folderId, folderName } }`. Deliberately named differently from `pdf_url` (the publisher-hosted link set via `--pdf-url`, see above) since they are unrelated fields.
- the stored Drive link is also readable afterward as `drive_pdf_url` on `items get`/`items list`/vault reads, and in the refreshed row returned by `items update` — it's the same value the frontend calls `drive_pdf`.

Downloads a vault item's PDF from your linked Google Drive (API 2.11.0+, `vaults:read`):

```bash
refhub pdf download --vault <vaultId> --item <itemId> --output <path/to/file.pdf> [--force]
```

- it's your own copy: the PDF in your Drive whose link is the item's `drive_pdf_url`. Another member's PDF in a shared vault lives in their Drive and isn't available.
- the file streams through the refhub API (`GET /api/v1/vaults/:vaultId/items/:itemId/pdf/content`, which redirects to a one-minute download link); no Google token is ever handed out.
- an existing file at `--output` is only replaced with `--force`. The PDF is written to a temporary file next to it and renamed when complete, so a failed download leaves nothing behind.
- prints `{ data: { path, bytes, filename } }`, where `filename` is the file's name in Drive.
- errors: `pdf_not_found` (no PDF of yours for the item), `google_drive_not_linked`, `pdf_too_large` (over 20 MB, the most the API can stream; open it from `drive_pdf_url` instead), `output_exists`.

---

## // exit codes

| code | meaning |
|------|---------|
| `0` | success |
| `1` | API error (4xx/5xx) |
| `2` | bad arguments |
| `3` | auth error (missing or invalid key) |

---

## // error shape

all errors are written to stderr as json:

```json
{
  "error": {
    "code": "missing_scope",
    "message": "key lacks vaults:write scope",
    "request_id": "req_abc123"
  }
}
```

rate-limited responses (429) include `retry_after_seconds`.

---

## // guardrails

- `vaults delete` and `items delete` require `--confirm` — hard deletes, no undo
- `vaults archive` requires `--confirm` — permanent read-only lockdown, no undo, no unarchive command exists
- `inbox reject`, `inbox merge`, and `inbox delete` require `--confirm` — none of the three can be undone
- `items upsert` without `--idempotency-key` emits a `partial_write_risk` warning before exiting 1 on failure
- `items update --tags` warns that the tags list is a full replacement

---

## // dev

```bash
npm run dev      # run via tsx (no build step)
npm test         # vitest unit tests
npm run smoke    # live end-to-end sequence (requires REFHUB_API_KEY)
npm run build    # tsc → dist/
```

smoke test covers: `list_vaults` → `create_vault` → `tag_crud` → `relation_crud` → `export` → `delete_vault`.

### releases

Releases are published from GitHub Actions via npm Trusted Publishing. See [RELEASE.md](./RELEASE.md) for the version bump, tag, and publish procedure.

---

## // stack

| layer | tool |
|-------|------|
| runtime | node ≥ 18 |
| language | typescript 5.x |
| cli framework | commander |
| output | chalk • cli-table3 |
| tests | vitest |
| build | tsc + tsx |
