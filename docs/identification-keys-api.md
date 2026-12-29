The identification key endpoints are mounted at `/api/taxonomy/keys`. All require
a Firebase bearer token with `admin: true`. They use the taxonomy database,
independently of the legacy `/flies` endpoints.

- `GET /keys`: all draft and published keys, ordered by name and ID. Each row
  includes `species_count` (distinct species) and `character_count`.
- `GET /keys/:id`: key metadata.
- `GET /keys/:id/characters`: selected characters in display order, including
  their ordered `states` arrays and key association metadata.
- `GET /keys/:id/candidates`: selected descriptions with workspace and species
  information. Each row's `id` is the description ID; `species_id` and
  `workspace_id` identify its source. Multiple descriptions of one species stay
  separate. Draft keys include work-in-progress species; published keys return
  only published species.
- `POST /keys/:id/filter`: the same candidate shape after filtering. This is a
  read operation and does not modify observations or key membership.

## Draft builder

The Workbench **Keys** tab lists global keys. A draft's description picker
starts in the active workspace and can search across workspaces.
Paths in the following table are relative to `/api/taxonomy/keys`.

| Method and path | Behavior |
| --- | --- |
| `GET /description-options` | Browse saved descriptions with optional `workspace_id`, `q` (genus, epithet, or working name), `sex_scope`, and `interpretation_label`. Returns `descriptions` with species status, workspace, specimen and described-character counts, plus `pagination`. The default page size is 20 and the maximum is 100. |
| `GET /source-publications?q=...` | Returns up to 30 existing publications matching the short label or citation, with `id`, `short_label`, and `citation`. |
| `POST /preview` | Accepts `description_ids` and `character_ids`. Returns descriptions with saved values and the union of definitions with values plus explicitly selected definitions. The preview writes no data. |
| `POST /` | Creates a draft and returns its metadata with `201`. |
| `GET /:id/draft` | Returns `key`, ordered `character_ids`, `description_ids`, `source_publication`, and the preview data. |
| `PUT /:id/draft` | Replaces the draft metadata and selection in one transaction. Retained links keep their notes. |
| `DELETE /:id` | Deletes a draft and its key links. Returns `204`. |

Create and update accept `name` (required), optional `description`,
`origin` (defaults to `new` and also accepts `published_adaptation` or
`synthesis`), optional `author_credit`, optional `source_publication_id`,
and both selection arrays. Empty arrays are valid. Character IDs are stored
in the supplied order. Exact description IDs resolve to at most one selected
description per species, and draft selections can include work-in-progress
species. Invalid selections or fields return `400`, and draft operations on
published keys return `409`. The authenticated account supplies the creator
UID at creation. Human-readable credit has its own nullable column.

Apply the [author credit migration](../db/migrations/2026-12-27-identification-key-author-credit.sql)
before deploying. Phase 1 creates draft memberships only. The matrix reads
saved character observations, displays missing values as Unknown, and reports
coverage. A selected definition with zero coverage stays selected for review.
Publication, public snapshots and public endpoints are reserved for Phase 2.

## Existing key filtering

IDs are serialized as strings to preserve BIGINT precision. Invalid IDs and
invalid filter bodies return 400; nonexistent keys return 404. Existing keys
with no characters or candidates return empty arrays.

Example body for `POST /api/taxonomy/keys/1/filter` (IDs must belong to that key):

```json
{
  "filters": [
    { "character_id": "1", "state_ids": ["1", "2"] },
    { "character_id": "2", "min": 1.6, "max": 1.8 }
  ]
}
```

Categorical filters require a nonempty array of state IDs belonging to the
character. States within a character are alternatives (OR); different characters
use AND. A character may occur only once in the request. Numeric filters accept
finite JSON numbers for `min`, `max`, or both, and match inclusive overlapping
ranges. Null or omitted bounds are open; at least one bound is required.
`{"filters": []}` returns all candidates.

Unscored descriptions remain possible candidates: missing observations, empty
categorical observations, and unknown numeric bounds are not evidence of
incompatibility. An explicit categorical state such as “bare” is scored normally.
All criteria apply to the same description, without merging observations across
workspaces or sex scopes. Unsupported fields, unknown characters, and states
belonging to other characters return 400.

Run the isolated route and SQL tests with
`node --test backend/tests/keys.test.js`. The fixture uses the `sqlite3` CLI and
does not connect to MySQL or Firebase. A live MySQL integration check still
requires the application's configured taxonomy database.
