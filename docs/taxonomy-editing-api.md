All routes below are relative to `/api/taxonomy`. They require a Firebase bearer
token with `admin: true` and use the taxonomy database. Each mutation runs in a
transaction and responds only after commit. Existing read routes remain available.

Species, specimens, characters/states, and attributed specimen observations are
global entities. Workspaces select active species/characters and provide the
originating/editing context for globally discoverable descriptions; a workspace
is not a visibility boundary. Specimens have no workspace ownership. Keys remain
products built from exact descriptions and their synthesized character observations.

| Method | Route | Body |
| --- | --- | --- |
| POST | `/workspaces` | `name` required; `description` and `visibility` optional |
| PATCH | `/workspaces/:id` | Any workspace fields above |
| DELETE | `/workspaces/:id` | None |
| POST | `/species` | `genus` required; `gbif_taxon_key`, `col_xr_taxon_key`, `specific_epithet`, `species_status`, `working_name`, `notes` optional |
| DELETE | `/species/:id` | None |
| POST | `/workspaces/:id/species` | `species_id` required; `display_order` optional |
| DELETE | `/workspaces/:id/species/:speciesId` | None |
| POST | `/characters` | `name` required; `description`, `anatomical_region`, `data_type`, `unit`, `visibility` optional |
| GET | `/characters/search?q=...` | Global library search; query must contain 2–200 characters |
| GET | `/characters/:id` | Global definition with ordered states |
| GET | `/characters/:id/usage` | Aggregate character and state usage counts |
| POST | `/characters/with-states` | Character fields, optional `states` definitions and optional `workspace_id`; atomic creation |
| PATCH | `/characters/:id` | Any character fields above |
| DELETE | `/characters/:id` | None |
| POST | `/characters/:id/states` | `name` required; `description`, `display_order` optional |
| DELETE | `/characters/:id/states/:stateId` | None |
| POST | `/workspaces/:id/characters` | `character_id` required; `display_order` optional |
| GET | `/workspaces/:workspaceId/character-library` | Paginated global character definitions with workspace membership and specimen observation counts |
| POST | `/workspaces/:workspaceId/characters/bulk` | `character_ids`: existing global character IDs to add as workspace memberships |
| DELETE | `/workspaces/:id/characters/:characterId` | None |
| PATCH | `/workspaces/:id/characters` | `character_ids`: all current character IDs, in desired order |
| POST | `/descriptions` | `workspace_id`, `species_id` required; description fields below optional |
| PATCH | `/descriptions/:id` | Description fields listed below, including workspace/species and interpretation fields |
| DELETE | `/descriptions/:id` | None |
| PUT | `/descriptions/:id/observations/:characterId` | Full categorical or numeric observation, as below |
| DELETE | `/descriptions/:id/observations/:characterId` | None |

Creates return `201` with the new record or membership. PATCH and observation
PUT return `200` with the updated record; deletes return `204`. Observation
responses include `state_ids`, `numeric_min`, `numeric_max`, and `notes`.
All IDs are strings in responses. Pass large IDs as JSON strings to preserve
precision; positive safe JSON integers are also accepted as input.

Defaults and validation:

- Workspace and character visibility default to `private`. The API accepts
  `private`, `shared`, and `public`. Workspace `owner_uid` and character
  `created_by_uid` are assigned from the verified Firebase UID at creation.
  Supplying either field on its resource's POST or PATCH returns `400`.
  Description `prepared_by_uid` defaults to the caller UID and accepts explicit
  attribution, including null, on create and PATCH. Workspace access remains
  admin-wide.
- Species default to `published` and require a nonblank `specific_epithet`.
  `work_in_progress` species without a specific epithet require a nonblank
  `working_name`; a provisional epithet may also distinguish a WIP taxon. Creating a species
  does not attach it to a workspace automatically.
  The optional external identifiers are independent: `gbif_taxon_key` is the
  legacy numeric GBIF Backbone key (positive unsigned BIGINT, serialized as a
  string), while `col_xr_taxon_key` is a nullable string of at most 64 characters
  for Catalogue of Life Extended Release (COL XR). Alphanumeric values such as
  `Q2M4` are accepted; numeric JSON values are rejected for COL XR. Neither field
  is required, and either or both may be null, including for working taxa.
  Each identifier has its own schema unique constraint. Duplicate non-null values
  return controlled `409`; invalid types/lengths return `400`. Multiple nulls are
  permitted. One identifier never fills or overwrites the other.
  There is currently no global species PATCH endpoint; this change adds none.
- Characters default to `categorical`; the other type is `numeric_range`.
  Only categorical characters have states; only numeric characters have units.
  A character's type cannot change while it has states or observations. Units
  cannot change while observations exist, to avoid silently reinterpreting data.
  Characters/states are global reusable scientific definitions. Membership is
  only a workspace working set. Reuse definitions that agree; create a distinct
  global character for substantively different interpretations.
- Descriptions default to `sex_scope: "general"`; `female` and `male` are also
  accepted. `basis` accepts `publication`, `new_observations`, `mixed`, or null.
  The species must already belong to the workspace. Multiple descriptions of the
  same workspace/species/sex are legitimate competing interpretations and receive
  distinct IDs; matching that combination never causes `409`.
  POST and PATCH accept `workspace_id`, `species_id`, `sex_scope`, `basis`,
  `interpretation_label`, `interpretation_type`, `attribution_text`,
  `derived_from_description_id`, `diagnosis`, `remarks`, and `prepared_by_uid`.
  `title` is an alias for `interpretation_label`. When both are supplied their
  values must match.
  Interpretation type accepts `published`, `new_interpretation` (default),
  `alternative`, or `synthesis`, independently of basis. Labels/attribution are
  nullable strings up to 255 characters. A supplied non-null derivation ID must
  exist and refer to the same species, otherwise `400`. PATCH can change workspace
  or species, subject to destination membership and derivation validation.
  Moving to a workspace missing existing synthesized characters returns `409`;
  changing species while other same-species interpretations derive from this
  description returns `409` if it would invalidate those derivations.
- Membership and state `display_order` defaults to zero and accepts unsigned
  32-bit integers. Reordering requires every current workspace character exactly
  once; it assigns consecutive order values beginning at zero. It neither adds
  nor removes memberships. An empty array is valid for an empty workspace.
- PATCH changes only supplied fields. Explicit null clears nullable fields;
  required names, enums, and IDs cannot be null. Empty bodies and unsupported
  fields return `400`. Text length, enum, ID, and numeric precision constraints
  are validated before writes. Names must be nonblank.

Categorical observation replacement:

```http
PUT /api/taxonomy/descriptions/1/observations/1
Content-Type: application/json

{"state_ids":["1","2"],"evidence_basis":"taxonomic_judgment","notes":"Both states observed"}
```

The character must belong to the description's workspace, and every state must
belong to the character. Duplicate state IDs are deduplicated. The entire state
set is replaced atomically; `state_ids: []` records an unknown/unscored
observation. Numeric fields are rejected on categorical observations.

Numeric observation replacement:

```http
PUT /api/taxonomy/descriptions/1/observations/2
Content-Type: application/json

{"numeric_min":1.5,"numeric_max":1.8,"notes":"Measured in mm"}
```

Numeric fields accept finite JSON numbers fitting `DECIMAL(12,6)` (up to six
decimal places, absolute value at most `999999.999999`) or null. At least one
bound field must be supplied; omitted bounds become null. When both are known,
`numeric_min <= numeric_max` is required. Both bounds null records an unknown
range. State IDs are rejected on numeric observations. The unit is defined by
the character.

PUT creates or replaces the observation for this description and character,
keeping its existing ID when present. Omitted `notes` becomes null. DELETE
removes the observation and its categorical state associations; missing data
continues to mean unknown, never absent. Observations remain specific to their
description, workspace, and sex scope.
These observations are synthesized taxonomic judgments. They accept `evidence_basis`:
`unspecified`, `specimen`, `publication`, `mixed`, or `taxonomic_judgment`.
Omitting it retains the existing value on PUT, or defaults to `unspecified` on
creation. Evidence links never automatically change this field or the score.
PUT retains the observation ID and its evidence links; DELETE cascades those
links according to the schema.

Specimen evidence endpoints:

| Method | Route | Body / behavior |
| --- | --- | --- |
| POST | `/specimen-references` | `reference_type` required; optional workspace identification below |
| GET | `/specimen-references/search?q=...` | Global curated search; empty query lists recent records |
| GET | `/specimen-references/duplicates?catalog_number=...&institution_code=...&collection_code=...` | Likely manual duplicates; institution and collection optional |
| GET | `/lookup/gbif/specimens?q=...&source=cache` | One fuzzy/exact lookup; `source=live_gbif` explicitly searches current GBIF |
| POST | `/specimen-references/import` | `gbif_occurrence_key`; optional `workspace_id` with species ID or accepted suggestion |
| POST | `/species/import` | `col_xr_taxon_key`; same species resolver/reuse transaction, without workspace membership |
| GET | `/specimen-references/:id` | Global voucher with optional workspace identification and cached GBIF taxonomy |
| PATCH | `/specimen-references/:id` | Supplied specimen fields only |
| DELETE | `/specimen-references/:id` | `204`; description associations and observations without the caller's attribution restrict deletion with `409` |
| POST | `/descriptions/:id/specimens` | `specimen_reference_id` required; `reported_material_examined`, `directly_examined`, `notes` optional |
| PATCH | `/descriptions/:id/specimens/:specimenId` | Update either examination flag or `notes` |
| DELETE | `/descriptions/:id/specimens/:specimenId` | Unlink; schema cascades reporting/evidence links, preserving independent specimen assertions |
| POST | `/descriptions/:id/specimens/:specimenId/publications` | `publication_id` required |
| DELETE | `/descriptions/:id/specimens/:specimenId/publications/:publicationId` | Remove reporting publication association |
| POST | `/specimen-references/:specimenId/observations` | `character_id` and categorical `state_ids` or numeric bounds, plus attribution below |
| PATCH | `/specimen-observations/:id` | Correct the exact assertion as its recorder. Character, voucher and recorder UID are immutable. Evidence-linked changes return `409`. |
| DELETE | `/specimen-observations/:id` | Remove the exact assertion as its recorder. Evidence-linked deletion returns `409`. |
| POST | `/descriptions/:id/publications` | `publication_id` required, `notes` optional; explicit description association |
| DELETE | `/descriptions/:id/publications/:publicationId` | Remove association; `409` while synthesis uses it as publication evidence |
| PUT | `/descriptions/:descriptionId/observations/:characterId/specimen-evidence` | Full replacement: `{"specimen_observation_ids":["1","2"]}` |
| PUT | `/descriptions/:descriptionId/observations/:characterId/publication-evidence` | Full replacement: `{"publication_ids":["1","2"]}` |

These routes are admin-only and follow the same `201` create, `200` read/update,
`204` delete, `400` invalid input, `404` missing resource, and controlled `409`
relationship/duplicate conflict conventions. Specimen-evidence and publication-evidence
relationship mismatches return `400`; missing resources return `404`. Replacement
operations are transactional, deduplicate IDs, and accept empty arrays to clear links.

Writable global specimen reference fields: `reference_type` (`gbif`, `local`,
`publication`), nullable `gbif_occurrence_key`, `publication_id`, `institution_code`
(64 characters), `collection_code` (64), `catalog_number` (128), `specimen_label` (255), and `notes` (TEXT).
Institution, collection, and catalog number are separate optional identity
components: for example `LACM`, `ENT`, and `12345`. Each may independently be null.
`specimen_label` is free-text descriptive metadata, not a substitute for collection
code. GBIF/cache and live imports store collection code directly and do not stuff
identity components into the label. The label stays empty unless explicitly supplied.
Manual POST, PATCH, and occurrence import accept nullable `collection_code` up to
64 characters; invalid types or excess length return `400`. Omitting it preserves
existing client behavior: POST defaults to null, and PATCH leaves the current value
unchanged. Explicit null clears the code. Search, detail, write responses, and
nested description/provenance specimen metadata include the field as string/null.
Publication IDs must exist when supplied; duplicate GBIF occurrence keys return
`409`. IDs and occurrence keys serialize as strings. Deleting an unassociated
specimen cascades its raw observations; a specimen still associated with a
description cannot be deleted.

A global specimen is a physical voucher. Curated species metadata appears
under `workspace_identification.species` in contextual voucher responses.
Registry search and detail return `workspace_identification: null` without a
workspace or when that workspace has yet to identify the voucher. Cached
GBIF names are available through `external_taxonomy`. Metadata PATCH rejects
`species_id` with `400`. Creation and occurrence import require `workspace_id`
when accepting a `species_id`.

Workspace identification endpoints (all Firebase-admin authenticated):

| Method | Path | Behavior |
|---|---|---|
| GET | `/workspaces/:workspaceId/specimens/:specimenId/identification` | Current row including nested species, or JSON null if unidentified; missing workspace/specimen is `404` |
| GET | `/workspaces/:workspaceId/specimens/:specimenId/identification-suggestion` | Read-only proposal or alternatives for specimen reuse. Missing workspace or specimen returns `404`. |
| PUT | `/workspaces/:workspaceId/specimens/:specimenId/identification` | Exactly one of `species_id` or `col_xr_taxon_key`, with optional nullable `notes`. Returns the current identification with `200`. |

PUT validates the workspace and global specimen. It accepts a published or WIP
global species ID. An explicitly selected COL XR species key is revalidated
against the accepted species and imported or reused in the same transaction.
It locks the workspace and specimen, inserts or updates the single composite-key
row, sets `identified_by_uid` from the authenticated Firebase UID, and ensures
`workspace_species(workspace_id,species_id)` in the same transaction. Client-supplied
attribution is rejected. Omitted notes preserve an existing row's notes; explicit
null clears them. Updating retains creation time and advances update time. No
history versions or automatic removal of previous species membership are created.
Repeated PUT is safe; concurrent edits follow existing controlled `409` retry
semantics.
Removing workspace species membership while an identification uses it returns
`409`. All existing admin-wide authorization conventions still apply.

Creation/import accepts `workspace_id`, `species_id`, and `identification_notes`
for an explicit workspace interpretation. These fields are consumed by the
workflow and never stored on the global voucher. The UI permits importing only
the global voucher instead. Without a workspace there is no identification and
no membership. Both published and WIP species are valid. Workspace identifications
never change raw specimen observations or historical interpretation/evidence links.

External identity remains independent of the research cache. The small, durable
taxonomy database directly stores the legacy GBIF Backbone key in
`species.gbif_taxon_key`, the COL XR string identifier in `species.col_xr_taxon_key`,
and GBIF occurrence keys in `specimen_references.gbif_occurrence_key`. The latter keeps
its existing optional/null, positive-ID validation and uniqueness behavior during
reassignment. `johnhash_phorid_research` is a rebuildable GBIF snapshot/cache;
curated taxonomy records never depend on its internal row IDs or foreign keys.
Existing Phorid.net/GBIF integrations continue using `gbif_taxon_key` unchanged.
Species lookup/import may populate one or both taxonomic identifiers through the
explicit adapter below. Existing legacy GBIF endpoints retain their behavior.

For example, `POST /api/taxonomy/species` may receive:

```json
{
  "genus": "Testphora",
  "specific_epithet": "example",
  "gbif_taxon_key": "1234567",
  "col_xr_taxon_key": "Q2M4"
}
```

Both identifiers serialize as strings or null in species creation responses,
workspace species and specimen identifications, description species, and key
candidate/filter results.

The two examination flags accept JSON booleans, default to false, and are
independent. `reported_material_examined: true` means reported as material examined
for this interpretation, often in literature; it does not mean individually scored
or personally examined. `directly_examined: true` means examined in connection
with this work. Both may be true. Neither flag creates observations. Reporting
publication links require an existing description-specimen association and an
existing publication, without implying character scoring.

Specimen observations are independent attributed assertions. POST always creates
a new ID; multiple assertions of the same specimen and character are allowed.
For example:

```json
{
  "character_id": "1",
  "state_ids": ["2"],
  "observation_basis": "publication",
  "attribution_text": "Smith's interpretation of this specimen",
  "source_publication_id": "1"
}
```

Optional fields are `observation_basis` (`direct_exam`, `publication`, `other`),
`observed_by_uid` (nullable, 128 characters), `attribution_text` (nullable, 255),
`source_publication_id` (nullable existing publication), and `notes` (nullable TEXT).
Default basis is `direct_exam`. The API records the verified Firebase UID for
new direct-examination and Other assertions. Other requires a nonblank
`attribution_text` naming the original source. A valid legacy API request can
still create a publication assertion. If its UID is omitted or null, the record
remains unattributed. A supplied non-null UID must match the authenticated UID
for every basis, or the API returns `403`.

PATCH and DELETE require the stored UID to match the authenticated UID. Historical
records with a missing UID and records belonging to a different researcher return
`403`. PATCH preserves omitted fields and clears the publication reference when
the basis changes to direct examination. Changing the recorder UID returns `403`.
Edits that change any value, reported precision, or provenance field, including notes, and deletions
return `409` while the assertion is linked as species description evidence. A
PATCH with the same field values and state set leaves the assertion intact.

Categorical assertions require state IDs belonging to the character and reject
numeric fields (including explicit null numeric fields). Numeric assertions require
`numeric_min` and/or `numeric_max` on creation, use `DECIMAL(12,6)` bounds,
and reject `state_ids`. [Decimal string input](#numeric-values-and-reported-decimal-places)
preserves reported precision. PATCH retains omitted bounds and their precision
and validates the resulting full range.
Categorical PATCH replaces the complete state set when `state_ids` is supplied.
An empty state set or null numeric bounds represent unknown. Raw observations need
no workspace membership because they are assertions about specimens, independent
of descriptions. Character types/units cannot be changed while either raw or
synthesized observations exist; states in use by either layer cannot be removed.

Specimen-evidence replacement requires an existing synthesized observation, each
exact specimen observation, matching character IDs, and an existing
`description_specimens` association for each underlying specimen. Publication-evidence
replacement requires existing publications already associated with this description
through `description_publications`. Use the explicit description-publication POST
route to establish membership. Neither replacement changes states, numeric values,
attribution, or evidence basis in either observation layer. Competing observations
are never merged or auto-selected.

`GET /descriptions/:id` includes the description’s own `species` and its evidence.

- Interpretation label/type, attribution, and string/null derivation ID.
- Each `specimen_references` entry contains voucher metadata, boolean examination
  flags, `association_notes`, and `material_examined_publications` with reporting
  provenance. Specimen references in description and raw observation responses
  represent global evidence. The description’s species describes the taxon
  interpreted by that description.
- On each `character_observations` entry, `evidence_basis`, `publication_evidence`,
  and `specimen_evidence` arrays. Each linked specimen assertion retains its ID,
  values/states, character, specimen reference, basis, observer UID, attribution,
  source publication, notes, and link metadata.

The existing workspace species read also includes interpretation fields on each
description. Competing descriptions and assertions remain separate objects. Keys
continue selecting exact descriptions and filtering only synthesized observations.

Removal rules and errors:

- `DELETE /workspaces/:id` uses the schema's cascades to remove workspace species
  and character memberships, descriptions, observations, observation states,
  and description publication/specimen associations. Global species, characters,
  states, publications, specimens, and keys remain. A key referencing any affected
  description blocks deletion with `409` and rolls back the entire operation.
- `DELETE /species/:id` cascades species membership and descriptions across all
  workspaces, including observations and description evidence associations.
  Workspaces and reusable characters/evidence remain. A key referencing any
  affected description blocks deletion with `409` and rolls back the operation.
  Workspace specimen identifications referencing the species also block deletion
  with `409` and a JSON error naming the relationship.
- `DELETE /characters/:id` cascades character states and workspace character
  memberships. Existing character observations or key character selections
  restrict deletion and return `409`; those references are never removed to
  force deletion.
- `DELETE /descriptions/:id` cascades observations, observation states, and
  publication/specimen associations. Global species, workspace memberships,
  publications and specimens remain. A key selecting the description restricts
  deletion and returns `409`.
- All four resource deletes return `204` with no body on success, `404` when the
  target does not exist, or `400` for an invalid ID. Restricted deletion returns
  a resource-specific JSON `{ "error": "..." }` message with `409`; raw database
  errors are not returned. These routes use the existing database constraints,
  without adding cascades or manually deleting restrictive references.
- Removing species membership deletes that workspace's descriptions and their
  observations/publication/specimen associations through database cascades. The
  global species and other workspaces' descriptions remain. If any description
  is selected by an identification key, removal returns `409` without changes.
- Removing workspace character membership returns `409` while descriptions in
  that workspace have observations for it. Remove those observations first.
  Removing membership does not delete the reusable global character or states.
- Removing a state returns `409` while an observation uses it. Setting the
  categorical states of an observation replaces only that observation's values.
- Missing resources/memberships return `404`. State deletion checks the parent
  character. Wrong observation state ownership, missing workspace character
  membership, and invalid bodies return `400`.
- Duplicate GBIF taxon/occurrence keys, COL XR taxon keys, memberships, and state names within a
  character return `409`. Repeated workspace/species/sex descriptions and repeated
  specimen/character assertions are allowed. Referential conflicts and
  database deadlock/lock timeout errors also return `409`; the edit rolls back.
  Unexpected failures propagate to the application's `500` error handler.

Review of the existing protections against the authoritative SQL schema:

| Protection | Resulting behavior |
| --- | --- |
| Description species membership | Already checked before insertion; missing workspace or membership returns controlled `404` |
| Competing workspace/species/sex descriptions | Allowed with distinct IDs; no unique constraint or matching-combination conflict |
| Observation character membership | Already checked through `workspace_characters`; unassigned character returns `400` |
| Observation type separation | Already checked; categorical/numeric field mixing returns `400` |
| Categorical state ownership | Already checked; another character's state returns `400`, nonexistent state returns `404` |
| Numeric bound order | Already checked; `numeric_min > numeric_max` returns `400` |
| Exact character reorder | Already checked; duplicate, missing, or additional IDs return `400`, valid reorder returns `200` transactionally |
| DELETE relationship conflicts | Already mapped to controlled `409`; resource-specific errors added for the four resource deletes |
| Ownership/attribution | Authenticated creator and default UIDs already present; explicit admin ownership/preparer attribution intentionally retained |

Run `npm test --prefix backend` for the editing and key suites. The isolated SQL
fixtures require Python 3 (editing suite) and the `sqlite3` CLI (key suite). They
exercise actual SQL, foreign keys, and transaction rollback without connecting
to MySQL or Firebase. MySQL-specific locking, concurrency, and deployment
credentials still require live integration verification.
The editing fixture's foreign-key actions are checked against
`db/schema/johnhash_phorid_taxonomy.sql` to detect cascade/restriction drift.

The Species manager at `/admin/taxonomy/species` provides a workspace table and an
Add species modal. The table shows scientific/working names, status, both external
IDs, and description counts. Removing a species calls the workspace membership
DELETE endpoint, never global species DELETE. Its confirmation explains that
existing workspace descriptions/observations cascade; descriptions selected by
keys still block removal. Global species and specimens remain available.

Two species-entry workflows:

1. **Find in GBIF / Catalogue of Life.** Searches curated global records and COL XR
   with a 350 ms debounce and canceled stale requests. Labels distinguish known
   local species, species already in the workspace, and external results. Names,
   genus/epithet, rank/status, IDs and accepted-name information are displayed.
   Accepted Phoridae species can be imported; synonyms/higher ranks are displayed
   but cannot be imported as species in this workflow. Import resolves/revalidates
   the selection server-side, reuses a global record by external ID, and attaches it.
2. **Create working taxon manually.** A searchable GENUS picker normally supplies
   a standardized Phoridae genus string. “Enter genus manually” permits new or
   provisional strings; the API does not invent “Unknown” or require a genus ID.
   Genus, optional specific epithet/code name, status and notes are supported.
   Before creation, a curated search offers likely matches with “Use existing
   species”; a researcher can explicitly choose a separate record. Names are not
   unique identifiers. Successful creation is followed by workspace membership.
   If attachment fails, the UI retains the created ID and retries only attachment.
   A fresh manual record may have both external IDs null.

Added admin-only endpoints (paths relative to `/api/taxonomy`):

| Method | Path | Request / response |
| --- | --- | --- |
| GET | `/species/search?q=...` | First 30 curated global species matching name/code/identifier terms; returns a species array with string IDs |
| GET | `/lookup/gbif/taxa?q=...&rank=SPECIES` | Normalized COL XR search; `rank` may be `SPECIES` (default) or `GENUS`; returns `{results: [...], limit: 30}` |
| POST | `/workspaces/:id/species/import` | `{ "col_xr_taxon_key": "FQL6" }`; returns `200` with `{species, workspace_id, created, already_in_workspace}` |

Queries require 2–200 characters. Curated search treats wildcard characters
literally and combines up to eight terms across genus, epithet, code and external
IDs. Results are limited to 30; refine the query for more specific matches. This
is discovery, not an exhaustive global inventory or a name uniqueness constraint.

The normalized external result shape is independent of upstream response details:

```json
{
  "col_xr_taxon_key": "FQL6",
  "gbif_taxon_key": null,
  "scientific_name": "Apocephalus (Apocephalus) gemellus",
  "canonical_name": "Apocephalus (Apocephalus) gemellus",
  "rank": "SPECIES",
  "taxonomic_status": "ACCEPTED",
  "family": "Phoridae",
  "genus": "Apocephalus",
  "specific_epithet": "gemellus",
  "accepted_name": null,
  "accepted_col_xr_taxon_key": null,
  "importable": true,
  "local_species_id": null
}
```

Search checks current COL IDs against curated records and includes local IDs and
already-stored legacy keys when available. The UI compares those IDs with loaded
workspace membership for availability labels; these labels do not authorize edits.
Legacy-only local records may only be recognized during final import resolution.
Search never labels a numeric internal ChecklistBank key as a legacy GBIF key.

External APIs used by the adapter:

- Interactive species/genus search: ChecklistBank
  `GET https://api.checklistbank.org/dataset/3LXR/nameusage/search`, with rank and
  a 30-result cap. `3LXR` selects the current Extended Release. Phoridae family
  classification is checked before returning results; ambiguous/unclassified or
  non-Phoridae results are excluded, not presented as ordinary choices.
- Final identity: `GET https://api.gbif.org/v2/species/match`, using
  `checklistKey=7ddf754f-d193-4cc9-b351-99906754a03b` and
  `scientificNameID=col:<selected ID>`. Only exact, accepted, species-rank Phoridae
  results with the same ID, genus and epithet are importable. A release/matching
  mismatch returns `400` rather than silently changing the selected taxon.
- Optional legacy identity: v2 name matching against GBIF Backbone checklist
  `d7dddbf4-2cf0-4f39-9b2a-bb099caae36c`, followed by a COL match using
  `scientificNameID=gbif:<legacy key>`. The legacy key is used only for an exact
  Phoridae species match that maps back to the selected COL ID. Unavailable or
  inconsistent legacy mapping leaves it null; that does not block valid import.

Each external HTTP request has a 10-second timeout. Search/final-resolution
failures return controlled `502` or `504`; invalid query/rank/import selections
return `400`, missing workspaces `404`, and identity/concurrency conflicts `409`.
Only fixed documented service hosts are called; React never consumes raw external
payloads or scrapes GBIF pages. No research-cache row IDs or cross-database FKs
are introduced.

External import finishes HTTP reads before beginning its database transaction.
It locks the destination workspace, matches curated species by either verified
external identifier, and inserts only if neither exists. Existing curated names
are retained; missing verified identifiers may be filled without replacing a
conflicting non-null value. Identifiers resolving to different local records
return `409` for review, never an automatic merge. Existing membership is reused.
Schema unique constraints and duplicate-insert recovery protect global reuse;
concurrent lock/deadlock conflicts return `409` and a repeat request is safe.
Manual name-only creation deliberately has no automatic merge or uniqueness rule.

The old species POST and workspace species POST/DELETE routes remain available.
Duplicate direct membership POST still returns `409`; the UI verifies current
membership before treating such a conflict as an already-completed add.

Authorization remains the existing Firebase admin claim. Workspace owner_uid and
`visibility=private` do not provide owner/collaborator restrictions. All admins can
currently curate any workspace; collaborator editing permissions remain a backend
gap. No browser filtering is used or described as a security mechanism.

The Workbench can create and edit workspace names and descriptions. Creation
selects the new workspace and refreshes the workspace list. All six Workbench
sections require a valid selection, including when opened by direct URL. The
selection is stored per signed-in user and checked against the workspace list.

The normal Specimens tab at `/admin/taxonomy/specimens` is headed **Specimens in
[workspace name]**. It shows global vouchers currently interpreted in that
workspace, not vouchers owned by it. Inclusion is inferred exclusively from a row
in `workspace_specimen_identifications` for the selected workspace. There is no
separate `workspace_specimens` table. A specimen imported in USA does not appear
in Canada's normal list until Canada records its own identification. Switching
workspaces refreshes the list while preserving the search text. Once a workspace
is selected, **Add specimen** can search the global registry.

`GET /workspaces/:workspaceId/specimens?q=...` is the normal list endpoint.
Its SQL joins global `specimen_references` to the selected workspace's
`workspace_specimen_identifications` and identified `species`. Search applies
inside that set, matching voucher identity, labels, occurrence/record IDs and
that workspace's scientific/working species name and cached GBIF names. Up to 30
results include `workspace_identification` with nested species metadata,
`observation_count`, and batched `external_taxonomy` from the local research snapshot. No per-voucher
requests or live GBIF calls are made. Empty q lists recent identified vouchers;
invalid q/IDs return `400`, missing workspaces `404`. Admin authentication applies.

The Add specimen dialog searches the GLOBAL Phorid.net registry in parallel with
the local GBIF snapshot; explicit current GBIF search and manual creation remain
available. `GET /specimen-references/search?q=...&workspace_id=...` returns up to
30 global registry matches, including vouchers with no identification in the
selected workspace. Search matches institution and collection codes, catalog
number, label, internal ID, occurrence key, and cached GBIF scientific and
accepted names. Terms also match scientific and working names of specimens'
identifications in every accessible workspace, including vouchers with no
cached record or GBIF occurrence key. Each voucher appears once, even if
several identifications match. The optional `workspace_id` supplies the
current identification shown with each result. The optional `species_id` filter
requires `workspace_id` and restricts results to identifications of that species
in that workspace. `GET /specimen-references/:id` accepts the same optional workspace
context for its identification. Registry search uses cached names when available
and retains voucher and workspace matching during cache outages.

Existing global results show **Already in Phorid.net**, their current-workspace
status, and cached GBIF accepted name when available. **Use specimen in this
workspace** opens that same global voucher's workspace interpretation editor.
The editor preserves a current workspace identification. When the current
workspace has no identification, the suggestion endpoint groups identifications
from accessible workspaces by global species ID. One distinct species is
preselected with its source workspace names. Multiple species are shown as
alternatives with no preselection. If there are no workspace identifications,
the endpoint resolves the GBIF occurrence from cache or live GBIF. It suggests a
matched global species or a verified accepted COL XR species. The response has
`source` (`workspace`, `conflict`, or `gbif`), `species` (null for a conflict), and
`alternatives` with species and source workspace IDs and names. An external
species awaiting import has no local `id`. The endpoint returns JSON null if the
current workspace has an identification or there is no reliable suggestion.
Researchers can override proposals and choose when to save.

Saving calls the identification PUT, reuses the voucher, ensures species
membership, and makes it appear in the normal workspace list. Existing identified
results show **Already in this workspace** and offer **Open existing specimen**.
The global section combines registry results with known cache and live GBIF hits
by verified specimen ID or exact GBIF occurrence key. Distinct occurrence keys
stay separate. The finder supplies `existing_specimen_id` and the saved voucher
as `existing_specimen` for exact matches, along with `workspace_identification`
for the optional `workspace_id`. Searches and opening a result leave the
workspace identification decision to the researcher.

The external finder searches `johnhash_phorid_research.gbif_occurrence_phoridae`.
Exact numeric occurrence keys use the snapshot's `gbifid`; ordinary text terms
match identity, names, locality and collector fields. Live search is explicit
through `/lookup/gbif/specimens?q=...&source=live_gbif`; cache is the default source.
Both sources return normalized candidates. Redundant leading institution and/or
collection tokens are conservatively removed from catalog numbers. Ambiguous
strings and leading zeroes are preserved. Labels remain separate free text.
Candidate taxonomy suggestions match existing species by COL XR identifier, then
legacy GBIF Backbone identifier, then a unique exact published scientific name.
A source name is external information, never absolute taxonomic truth.

Occurrence import is one backend workflow:

```json
{
  "gbif_occurrence_key": "3417795479",
  "workspace_id": "2",
  "accept_gbif_identification": true,
  "identification_notes": "Reviewed voucher morphology"
}
```

Alternatively supply `species_id` to accept a matched global species or override
the external suggestion with another published/WIP species. The acceptance flag
and explicit species ID are mutually exclusive. Without `workspace_id`, omit both
identification choices to import/reuse only the global voucher. The UI defaults
to recording an identification when a workspace is selected, but permits omitting
it. This is not an optional membership operation: if an identification is saved,
species membership is mandatory and automatic.

Remote occurrence/COL reads finish before transaction locks. Accepting a missing
global species resolves an unambiguous accepted COL species using the existing
resolver, without a separate Import species click. Fuzzy/ambiguous or unavailable
resolution returns a controlled error and leaves all database state unchanged.
The transaction creates/reuses the global species, creates/reuses ONE global
voucher by occurrence key, saves the chosen workspace interpretation and ensures
membership. Any database failure rolls back all four changes. Retries reuse
species/voucher/membership and update the single workspace identification. An
explicit repeat import can update the selected workspace's interpretation.
Refreshing GBIF reads only external taxonomy. Import returns `200` with
`{specimen, created}`. The `created` flag describes whether the voucher was added.

Manual `POST /specimen-references` uses `reference_type=local`, optional voucher
fields, and optional `workspace_id` plus `species_id` and `identification_notes`.
Without workspace it requires no species. With a workspace identification,
creation, interpretation and membership commit atomically. Catalog-based manual
duplicate checks remain warnings, not uniqueness constraints or automatic merges.
The UI allows inspecting existing records or explicitly creating a separate voucher.

The drawer separates **Voucher identity**, **External GBIF taxonomy**, and
**Workspace interpretation**. GBIF institution/collection/catalog/occurrence identity
is read-only. Metadata PATCH rejects source identity or GBIF reference-type
transitions with `409`; local/manual identity, labels and voucher notes remain
editable. A future correction model may preserve source and local values separately.
Identification notes are edited separately through PUT for the selected workspace.

`GET /specimen-references/:id/external-taxonomy?source=cache` reads only the local
snapshot and returns `{source, taxonomy}`; missing snapshot data is null. The drawer
labels it **GBIF accepted name — local snapshot**. **Check current GBIF** explicitly
requests `source=live_gbif`. The response includes external scientific and accepted
names and relevant legacy GBIF/COL identifiers. These routes perform no curated
writes. Lists batch their cache reads and never perform live GBIF calls; research
cache outages do not hide global voucher records. External live changes never
silently rewrite workspace identifications or global evidence.

The Character Manager at `/admin/taxonomy/characters` uses the shared Workbench
workspace context. Its table shows the selected global definitions, anatomical
regions, data types, ordered categorical states or numeric units, and membership
order. Removal changes only workspace membership: the global definition, states,
and other workspaces remain. Existing description observations in that workspace
continue to block removal with controlled `409` errors.

Global character search matches name, anatomical region, and description using
escaped, parameterized query terms, returning at most 30 records with ordered
states, type, unit, and visibility. It includes all visibility values under the
existing admin authorization. The create form uses this search for suggestions
and can reuse a suggestion through the single-character membership POST.
Duplicate single-character membership returns `409`; the form verifies membership
before treating it as success.
`GET /characters/:id` returns the same full global definition and states, or `404`.

**Browse existing characters** opens the global library without a search term.
`GET /workspaces/:workspaceId/character-library` uses the same admin authorization
and accepts these query parameters.

| Query parameter | Behavior |
| --- | --- |
| `q` | Optional text up to 200 characters. Matches the name, anatomical region, or description. |
| `filter` | `all` (default) shows global characters. `available` shows characters outside the current workspace. `observed` also requires an observation on a specimen identified in the workspace. |
| `region` | Optional exact anatomical region. |
| `source_workspace_id` | Optional workspace whose current character memberships restrict the results. This filter reflects usage. |
| `page`, `page_size` | One-based page and a size from 1 to 100. Defaults are 1 and 20. |

The response contains `characters` ordered by name and exact ID, filter options
in `regions` and `source_workspaces`, and `pagination: {page, page_size,
total_characters}`. Each character includes ordered states, `in_workspace`,
and `observed_specimen_count`. The count uses distinct specimen IDs across the
entire current workspace, independent of Data Entry pagination, species, and
recorder filters. Observations belong to global specimen and character IDs,
so a shared specimen's observations contribute to the count. Invalid inputs
return `400` and an unknown current workspace returns `404`.

Selections persist across pages and filters. **Add selected characters** sends
`{"character_ids":["12","34"]}` to
`POST /workspaces/:workspaceId/characters/bulk`. It validates every ID before
inserting memberships in one transaction. Repeated IDs and existing memberships
are handled safely. The `200` response returns `workspace_id`,
`added_character_ids`, and `existing_character_ids`. A missing definition
returns `404` and rolls back the operation. Reuse writes only
`workspace_characters` memberships.

`POST /characters/with-states` creates a character, its states, and optionally its
workspace membership in one transaction. It accepts the existing character fields
plus optional `workspace_id` and `states: [{name, description?}]`. State array order
becomes consecutive `display_order` values from zero. At most 200 state definitions
are accepted; names are required and schema uniqueness still applies. Numeric
characters reject nonempty state arrays; categorical characters reject units.
The creator comes from the authenticated Firebase UID. The response is `201` with
the character and ordered states, using string IDs. Invalid input returns `400`,
a missing workspace returns `404`, and duplicate states/relationship conflicts
return controlled `409`. A failure rolls back character, states, and membership
together. Existing simple character and state creation endpoints are unchanged.

`GET /characters/:id/usage` returns numeric `workspace_count`,
`specimen_observation_count`, `description_observation_count`, and `key_count`, plus
`states: [{id, specimen_observation_count, description_observation_count}]`.
Counts use SQL aggregates, not observation record lists. Keys are counted once
across explicit key-character selections and keys selecting descriptions with an
observation for the character. Missing characters return `404`. These reads and
atomic creation require the same Firebase admin claim as existing taxonomy APIs.

The editor loads the current definition and usage before showing editable fields.
Any existing membership, observation, or key use triggers the shared global
character warning and requires acknowledgement before changes. Shared definition
edits can affect many observations, descriptions, and keys. Existing PATCH type
and unit protections remain in force. Existing state names/definitions/order are
preserved by this first editor; it can append states and delete unused states.
State usage is inspected before deletion; used states are disabled in the UI and
the backend still rechecks both observation layers and preserves FK conflicts.
Concurrent conflicts are displayed as controlled errors, never bypassed.

“Create a new interpretation” copies the source name, description, region, data
type, unit, visibility, and ordered state definitions into an editable creation
form. Saving uses the atomic creation endpoint and allocates new global character
and state IDs. It never updates the source or transfers its observations. Reuse is
preferred when scientific definitions agree; copying is the preferred starting
point when meanings, boundaries, or state systems substantially differ. No new
character-derivation schema relationship is introduced. The admin-wide ownership
and visibility authorization gap described above is unchanged.

## Specimen scoring matrix

`GET /api/taxonomy/workspaces/:workspaceId/specimen-matrix` uses the existing
admin authorization. `/admin/taxonomy/data-entry` uses this GET for specimen
scoring. The matrix reads only the curated taxonomy database.

**Discover existing characters** opens the shared library with the `observed`
filter. After a bulk add, Data Entry reloads the matrix with the current
workspace and species filter. Existing observations appear under the newly
assigned definitions through their original specimen and character IDs.

| Query parameter | Behavior |
| --- | --- |
| `species_id` | Optional exact species ID from the selected workspace's interpretation. Omit for all species. A valid ID with no matching identifications returns an empty specimen page. |
| `page` | One-based specimen page, default `1`. Accepted range is `1`–`4294967295`. |
| `page_size` | Specimens per page, default `25`. Accepted range is `1`–`100`. |

Invalid parameters return `400` and an unknown workspace returns `404`. The
response has the following fields.

| Field | Contents |
| --- | --- |
| `workspace` | Workspace `id` and `name`. |
| `species` | All workspace species options, each with `id`, `genus`, `specific_epithet`, `working_name`, and `species_status`. Includes WIP taxa and species with zero identified specimens. |
| `specimens` | Serialized global vouchers for this page, with `workspace_identification` containing the workspace, specimen and species IDs, nested species summary, identifying user's UID, notes, and timestamps. |
| `characters` | All selected character definitions with workspace `display_order` and ordered `states`. Numeric units belong to the definitions. |
| `observations` | Sparse specimen assertions for the returned specimen and character IDs. Each includes `id`, `specimen_reference_id`, `character_id`, `state_ids`, nullable numeric bounds and their decimal-place fields, basis, attribution, observer UID, source publication ID and record, notes, timestamps, and the boolean `evidence_linked`. Assertions are ordered by ID. |
| `pagination` | `page`, `page_size`, and `total_specimens` for the selected workspace and species filter. Pages beyond the last return empty `specimens` and `observations` arrays. |

BIGINT IDs are strings throughout. Rows come from
`workspace_specimen_identifications` and are ordered by specimen ID. Columns
come from `workspace_characters` and are ordered by membership `display_order`,
then character name and ID. Duplicate character names are valid and each
definition and its states remain associated with its own ID.

SQL reads definitions, state links, source publications, and observations in
batches without per-row or per-cell requests. Observations are matched by the
exact specimen and character IDs from `specimen_observations`; categorical state
IDs come from `specimen_observation_states`. Two workspaces that use the same
pair can display the same evidence. Each assertion keeps its own observation ID
and provenance, and a multi-state assertion has one `state_ids` array. An empty
cell has no assertion in the response and is marked unscored. Assertions with
unknown values still count toward populated cells, once per occupied cell.
The API makes no GBIF cache or live requests for this view.

Pagination applies to specimens. All selected characters and all assertions for
the returned cells are included on each page. Payload size can therefore grow
with the number of selected characters or independent assertions per cell.
Pagination uses the current workspace data, and concurrent changes to
identifications can shift which specimens appear on subsequent pages.

The Data Entry editor uses `POST /api/taxonomy/specimen-references/:specimenId/observations`
to add an independent assertion and `PATCH /api/taxonomy/specimen-observations/:id`
to correct a specific assertion. Categorical entry requires at least one state
from the selected character. New numeric scores use equal bounds for a single
measurement or independently reported bounds for a range. Leave one endpoint
blank to record a one-sided range.

Session defaults initialize new editors and remain in the client. The editors
support direct examination and Other with non-literature attribution. Publication
is visible as a disabled choice pending integration with the global Phorid.net
bibliography. Existing publication observations remain inspectable, and the
existing publication API and evidence relationships remain available. The
editor sends no publication reference for a new score.

After a successful response, the client updates the exact assertion on its
current page and recalculates totals without reloading the workspace. Filters
and the source visibility control act on previews. The drawer exposes all
assertions for the cell. If the request fails, the form retains its values for
retry. A POST always creates a fresh assertion, so a retry after losing a
successful server response can create another assertion. A confirmed correction
targets the same observation ID.

Delete observation requires confirmation because the assertion is shared by every
workspace that uses its specimen and character. The drawer calls
`DELETE /api/taxonomy/specimen-observations/:id` and removes that exact assertion
from the current page after `204`. The specimen, character, workspace
identifications, and competing assertions are preserved. The deleted assertion's
state links are removed by the existing foreign key. An authorization or
evidence conflict leaves the observation visible and shows the error in the drawer.

### Numeric values and reported decimal places

Send specimen bounds as JSON strings to report precision. For example, this
request records a range displayed as `3.0–3.50`.

```json
{"character_id":"2","numeric_min":"3.0","numeric_max":"3.50"}
```

Decimal strings may have a sign and up to six fractional digits. The API rejects
empty strings, scientific notation in strings, and values outside
`-999999.999999` to `999999.999999`. It validates the text before binding a
decimal string for storage. JSON numbers remain valid for clients without
reported precision. A changed bound submitted as a JSON number stores null
precision, and an unchanged bound echoed as a JSON number keeps its stored
precision. An explicit null clears that bound and its precision. An omitted
bound keeps both its value and precision. Submit a decimal string to correct
precision even when the numerical value stays the same.

Responses retain `numeric_min` and `numeric_max` as JSON numbers or null and add
`numeric_min_decimal_places` and `numeric_max_decimal_places` as integers from
`0` through `6` or null. This includes creation, correction, matrix results, and
specimen evidence nested in description reads. The precision fields are derived
by the server and are read-only in request bodies.

The matrix, assertion drawer, and reopened editor format each endpoint using its
own reported precision. Equal values with equal precision display as a single
measurement. Equal values with different precision display both endpoints, for
example `3.0–3.00`. A missing bound has no precision. Present bounds with unknown
precision display the numeric value without padding. Saving an unchanged
measurement or editing only attribution or notes retains the saved precision.

### Deployment order

1. Manually apply the [specimen precision migration](../db/migrations/2026-12-14-specimen-observation-precision.sql)
   once to the development `johnhash_phorid_taxonomy` database. It adds two
   nullable columns and two checks. Existing values and records stay in place,
   with null decimal-place metadata. There is no backfill or data reset.
2. Deploy and restart the backend after the migration succeeds. The existing
   frontend's numeric requests still work during this step.
3. Deploy the frontend build. Save a measurement such as `3.00` and a range such
   as `3.0–3.50`, then reload the matrix and reopen each editor to verify the saved
   representations.

## Specimen-based species description synthesis

Paths below are relative to `/api/taxonomy`. All routes require the existing
admin claim. IDs in responses are strings. Candidate and preview requests read
the curated taxonomy database and make no external requests.

| Method and path | Result |
| --- | --- |
| `GET /workspaces/:workspaceId/species/:speciesId/synthesis-candidates` | Workspace and species metadata, currently identified `specimens`, workspace `characters` with states and units, and all eligible `observations` with recorder, source publication, basis, and precision. Observations identify their specimen and character by ID. |
| `POST /workspaces/:workspaceId/species/:speciesId/synthesis-preview` | Read-only calculation for the supplied selection. Returns `status: "preview"` and `can_save`. |
| `POST /workspaces/:workspaceId/species/:speciesId/descriptions` | Creates a new description from that selection, even when a description already uses the same sex scope. Returns `201` with `description` and `synthesis` (`status: "saved"`). |
| `PUT /workspaces/:workspaceId/species/:speciesId/descriptions/:descriptionId/synthesis` | Explicitly regenerates that description with the supplied selection. Returns `200` with the same response shape. |
| `GET /workspaces/:workspaceId/descriptions?species_id=...` | Lists descriptions by ID with metadata, `prepared_by_uid`, `specimens_examined_count`, and `scored_characters_count`. A scored character has at least one stored state or numeric endpoint. Omit `species_id` for the whole workspace. |
| `GET /descriptions/:id` | Reads the saved interpretation label, material examined, values, exact supporting assertions, and reported numeric precision. Coverage and categorical frequencies come from the linked evidence. |
| `PATCH /descriptions/:id` | The Workbench sends `interpretation_label`, `sex_scope`, and `remarks` to edit metadata independently of synthesis. |
| `POST /descriptions/:id/duplicate` | Clones a saved description and its relationships. Accepts an empty body or an optional `interpretation_label`. Returns `201` with the new description record. |
| `DELETE /descriptions/:id` | Deletes the description and its owned relationships. Returns `409` when an identification key references it. |

### Selecting evidence and previewing

Send unique `specimen_reference_ids` and `character_ids`. An optional `evidence`
array contains overrides keyed by the specimen and character pair. Set
`specimen_observation_id` to one exact eligible assertion ID or to `null` to
exclude the pair. An omitted pair uses its sole eligible assertion by default.
An omitted pair with no assertions is unscored. An omitted pair with competing
assertions appears in `unresolved_competing_assertions` and must be resolved
before saving. Exclusion does not remove the specimen from the material
examined. A selected assertion with no recorded value can retain its evidence
link while contributing no score. Empty selection arrays are allowed.

The following example uses illustrative IDs. It selects one competing assertion
for specimen `21` and excludes specimen `22` from character `34`.

```json
{
  "specimen_reference_ids": ["21", "22"],
  "character_ids": ["34"],
  "evidence": [
    {"specimen_reference_id": "21", "character_id": "34", "specimen_observation_id": "101"},
    {"specimen_reference_id": "22", "character_id": "34", "specimen_observation_id": null}
  ]
}
```

Example preview excerpt for a selected assertion spanning `3.0–3.50 mm`.

```json
{
  "status": "preview",
  "can_save": true,
  "selected_specimen_ids": ["21", "22"],
  "characters": [{
    "character": {"id": "34", "name": "Body length", "data_type": "numeric_range", "unit": "mm", "states": []},
    "evidence": [{"specimen_observation_id": "101", "specimen_reference_id": "21"}],
    "selected_specimen_count": 2,
    "scored_specimen_count": 1,
    "included_specimen_ids": ["21"],
    "excluded_specimen_ids": ["22"],
    "unscored_specimen_ids": [],
    "unresolved_specimen_ids": [],
    "numeric_min": 3,
    "numeric_max": 3.5,
    "numeric_min_decimal_places": 1,
    "numeric_max_decimal_places": 2,
    "numeric_coverage": {"scored_specimen_count": 1, "missing_minimum_count": 0, "missing_maximum_count": 0, "incomplete": false},
    "display": "3.0–3.50 mm"
  }],
  "unscored_character_ids": [],
  "unresolved_competing_assertions": [],
  "invalid_numeric_ranges": []
}
```

Preview also includes the workspace and species. Each unresolved entry includes
its `specimen_reference_id`, `character_id`, and competing
`specimen_observation_ids`. Categorical results include `state_ids`,
`has_overlapping_states`, and `state_frequencies`. Each frequency includes
`state_id`, `state_name`, `specimen_count`, and a `qualifier` of `usually`,
`sometimes`, or null. Saved categorical observations expose the derived counts
and display through `categorical_summary`. The separately returned saved
`states` are the persisted interpretation, including any manual edits.

### Calculation and saved evidence

- Numeric synthesis uses the lowest known minimum and highest known maximum,
  with the character unit. It preserves zero and each extreme's reported decimal
  places. For equal candidates at one end, unknown precision takes precedence.
  Otherwise the fewest reported decimal places win. Equal synthesized endpoints
  with the same precision display as a single measurement. An endpoint remains
  null if no selected assertion reports it. Counts of scored specimens missing
  either endpoint distinguish incomplete ranges from ranges with complete bounds.
  If known extremes cross, preview reports `invalid_numeric_ranges` and save
  returns `409`. The caller can resolve the evidence selection and preview again.
- Categorical synthesis retains all supported states, ordered by descending
  specimen count, then state display order, then ID. A single state displays
  on its own. Equal frequencies or no unique majority display alternatives. One
  state with over half the scored specimens displays as “usually”, with
  “sometimes” for the others. Multi-state assertions count once per specimen and
  once per supported state. Overlap suppresses the frequency qualifiers. The
  qualifiers summarize the selected evidence and carry no population estimate.
- Save recalculates from current eligible records under transaction locks.
  Optional save metadata includes `interpretation_label`, `sex_scope`,
  `interpretation_type`, `attribution_text`, `diagnosis`, and `remarks`.
  The authenticated writer becomes `prepared_by_uid`. A newly
  synthesized description defaults to interpretation type `synthesis`.
  Description basis is `new_observations` for specimen-based work and `mixed`
  when selected assertions or existing description metadata include publication
  evidence.
- Regeneration replaces the selected material, character observations, and
  specimen evidence. It preserves omitted description metadata and retains notes
  and publication links on retained material and character rows. Existing links
  removed by the new selection are deleted by the existing relationship rules.
  The saved values and references remain stable when workspace identifications
  or available evidence later change. Preview exclusion choices are not stored
  as a separate decision log. Saved reads report the evidence actually linked.
- Duplication copies saved scores, decimal places, state links, material,
  publication associations, and exact specimen evidence into a new record.
  It sets `derived_from_description_id` to the source and `prepared_by_uid` to
  the authenticated caller. Linked vouchers, publications and specimen assertions
  are shared. An omitted label copies the source label.
  `POST /descriptions/15/duplicate` with
  `{"interpretation_label":"Alternative interpretation"}` creates an
  independently editable description derived from `15`. The existing
  `title` alias remains supported for synthesis, duplication, and responses.
  If a request supplies both fields, their values must match.

The Workbench at `/admin/taxonomy/descriptions` requests candidates and
previews only in the synthesis editor. A new draft starts with all eligible
specimens and characters. In regeneration, the editor initializes from the
saved material and character rows, sends exact saved assertion IDs for
eligible links, and sends explicit exclusions for unlinked selected pairs
on specimens in the saved material until the researcher chooses evidence.
When the researcher adds a specimen absent from the saved material, omitted
pairs use the API defaults, including a sole eligible assertion, an unscored
pair, or a competition to resolve. The researcher can override any pair.
The editor requires unavailable specimens or characters to be deselected
before previewing or saving. If a
saved evidence link cannot be reused, the researcher must choose a current
assertion or exclude the pair. The read view follows the saved links after
reidentification. The Workbench displays **Specimens contributing** as the
number of specimens contributing a value out of the selected or saved material.
**Proposed synthesis** distinguishes absent observations, available
observations awaiting selection, competing observations, and excluded
characters. **Review observations** shows the recorded value first,
with the recorder, basis, source, notes, and observation ID underneath.
Saved details count supporting observations and identify material without a
linked observation. Historical reasons for omission are unavailable.

Invalid selections or mismatched observation relationships return `400`.
Unknown workspaces, species outside the workspace, and an explicit regeneration
target outside the requested context return `404`. Unresolved competitions or
invalid numeric evidence block saves with `409`. Existing corrections and
deletions of evidence-linked specimen observations retain their protections.

### Synthesis deployment

1. Verify that the development taxonomy database already has the specimen
   observation precision columns. If it lacks them, apply the earlier specimen
   migration first.
2. Manually apply the [description observation precision migration](../db/migrations/2026-12-23-description-observation-precision.sql).
   It adds two nullable fields to `character_observations`. Existing saved
   bounds retain unknown precision. The Workbench uses `interpretation_label`.
3. Deploy and restart the backend. Use the candidate, preview, and saved read
   endpoints to verify a specimen-based synthesis. Identification keys continue
   to use the stored description-level observations.
