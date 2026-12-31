# Global Media API

All paths below are relative to `/api/media`. Send a Firebase bearer token
with the `admin: true` claim. The library uses the taxonomy database and is
available without selecting a workspace. The same workspace access rules as
the taxonomy API apply to specimen identifications.

| Method | Path | Success response |
| --- | --- | --- |
| GET | `/assets` | `200` with `{ assets, pagination }` |
| POST | `/assets` | `201` with the full asset |
| GET | `/assets/:assetId` | `200` with the full asset |
| PATCH | `/assets/:assetId` | `200` with the full updated asset |
| DELETE | `/assets/:assetId` | `204` with an empty body |
| POST | `/assets/:assetId/files` | `201` with the registered file |
| PATCH | `/assets/:assetId/files/:fileId` | `200` with the updated registered file |
| DELETE | `/assets/:assetId/files/:fileId` | `204` with an empty body |
| POST | `/assets/:assetId/associations/:type` | `201` with the association |
| PATCH | `/assets/:assetId/associations/:type/:associationId` | `200` with the updated association |
| DELETE | `/assets/:assetId/associations/:type/:associationId` | `204` with an empty body |

Errors use `{ "error": "message" }`. Invalid fields, query parameters,
identifiers, or requested relationships return `400`. If an addressed
asset, file, or association does not exist, the response is `404`.
Duplicate registrations, restrictive dependencies, and database lock
conflicts return `409`. A missing or invalid token returns `401`.
A verified non-admin account receives `403`.

## Asset registration and detail

The database assigns a numeric identity and the server generates a permanent
UUID. Route parameters use the numeric identity. The UUID is stable across
metadata, file, and association edits. Creation records the authenticated UID
on the asset and on each new file or association. Administrative IDs, UUID,
attribution UID, and timestamps are server-managed. All BIGINT identifiers and
file sizes are returned as strings. HTTP responses use ISO 8601 timestamps.
Send large integers as decimal strings.
Safe JSON integers are also accepted. PATCH changes only supplied fields.
Explicit null clears a nullable field.

To register a metadata-only asset, send `{ "title": "Antenna in profile" }`.
The default `media_type` is `StillImage`. Every new asset has
`public_use_status: "pending"`. Stored `approved` and `restricted` values are
readable and filterable. Public-use status is read-only in this API.

POST can also register file metadata and attach existing scientific entities
in one transaction. All changes roll back if any record fails validation or
conflicts with an existing record.

```json
{
  "title": "Antenna in profile",
  "subject_part": "antenna",
  "subject_orientation": "lateral",
  "creator": "Photographer name",
  "metadata_json": { "focus_stack": true },
  "files": [
    {
      "repository_key": "hosting_public",
      "storage_key": "media/example.jpg",
      "file_role": "web",
      "original_filename": "DSC_0192.JPG"
    }
  ],
  "associations": [
    { "type": "specimen", "specimen_reference_id": "22" },
    { "type": "character_state", "character_state_id": "41", "caption": "Detail", "display_order": 1 },
    { "type": "taxon", "scientific_name": "Myriophora", "taxon_rank": "genus" }
  ]
}
```

| Full asset fields | Contract |
| --- | --- |
| `id`, `uuid`, `created_by_uid`, `created_at`, `updated_at`, `public_use_status` | Read-only. Legacy attribution may be null. |
| `title`, `media_type` | Nonempty strings up to 255 and 64 characters. POST requires only `title`. |
| `description`, `rights_statement`, `source_reference` | Nullable SQL text with a 65,535-byte UTF-8 limit. |
| `media_subtype`, `subject_part`, `subject_orientation`, `subject_sex`, `imaging_method` | Nullable text limited to 64, 128, 64, 32, and 128 characters, respectively. |
| `creator`, `rights_holder`, `license_uri`, `credit_line`, `source_url`, `external_media_id` | Nullable text limited to 255, 255, 512, 512, 2,048, and 512 characters, respectively. |
| `date_created` | Nullable date in `YYYY-MM-DD` form. |
| `metadata_json` | Nullable JSON object on writes. Responses decode the stored JSON. |
| `derived_from_asset_id` | Nullable asset ID. The parent must exist. Self-derivation and indirect cycles return `400`. |
| `files`, `specimens`, `characters`, `character_states`, `descriptions`, `taxa` | Arrays, including when empty. Only POST accepts inline `files` and `associations`. |

File records are ordered by file ID. Association arrays are ordered by
`display_order` and then by their association IDs.

## Search and pagination

For example, `GET /assets?q=antenna&media_type=StillImage&limit=25&page=1`.
Omit `q` or leave it blank to browse. Assets with no files or associations
appear in browse and may match through their own metadata.

| Parameter | Behavior |
| --- | --- |
| `q` | Case-insensitive literal substring, up to 255 characters. Matches asset title, description, creator, rights holder, credit line, subject part, orientation, source reference, and imaging method. It also matches file and original filenames, storage keys, external file IDs, curated taxon names and IDs, specimen identity and occurrence IDs, workspace specimen identifications, character and state names, and description species and labels. |
| `page`, `limit` | Positive integers. Defaults are page 1 and 25 per page. `limit` accepts 1–100. |
| `sort` | `updated_desc` (default), `created_desc`, `title_asc`, or `title_desc`. A numeric ID tie-breaker gives a stable order. |
| `media_type`, `media_subtype`, `subject_part`, `subject_orientation`, `public_use_status` | Exact asset metadata filters. |
| `association_type` | `specimen`, `character`, `character_state`, `description`, or `taxon`. |
| `availability_status` | At least one file has the specified stored status. |
| `specimen_reference_id`, `character_id`, `character_state_id`, `description_id` | Exact associated entity IDs. |
| `gbif_occurrence_key` | Exact GBIF occurrence ID of an associated voucher. |
| `species_id`, `gbif_taxon_key`, `col_xr_key` | Exact direct taxon metadata or curated species identifiers from a direct taxon link, a linked description, or a linked specimen's workspace identification. When supplied together they must match the same record. `col_xr_key` is case-sensitive. |

Filters combine with AND. Each asset appears at most once. Counts and pagination
use assets. For a page beyond the last result, `assets` is empty and
`pagination` still describes the whole matching set. An empty set has
`total_pages: 0`. Search reads local curated taxonomy and media records.

```json
{
  "assets": [
    {
      "id": "101",
      "uuid": "bf6dfffa-02cd-463a-ae30-5dcb14c466b7",
      "title": "Antenna in profile",
      "media_type": "StillImage",
      "media_subtype": null,
      "subject_part": "antenna",
      "subject_orientation": "lateral",
      "public_use_status": "pending",
      "created_at": "2026-12-30T20:00:00.000Z",
      "updated_at": "2026-12-30T20:00:00.000Z",
      "file_count": 1,
      "association_counts": { "specimen": 1, "character": 0, "character_state": 1, "description": 0, "taxon": 1 },
      "match_reasons": [
        {
          "type": "specimen_identification",
          "association_id": "22",
          "workspace_id": "13",
          "workspace_name": "Example revision",
          "species_id": "31",
          "species_name": "Myriophora kungae"
        }
      ]
    }
  ],
  "pagination": { "page": 1, "limit": 25, "total": 1, "total_pages": 1 }
}
```

`match_reasons` describes text matches. It is empty when `q` is blank or
omitted. Several rows or workspaces can contribute reasons for a single asset.

| Reason type | Additional fields |
| --- | --- |
| `asset_metadata` | None |
| `original_filename`, `file_metadata` | `file_id`, `label` |
| `specimen`, `character`, `character_state`, `taxon` | `association_id`, `label` (nullable for an unlabeled specimen) |
| `specimen_identification` | `association_id` (voucher ID), `workspace_id`, `workspace_name`, `species_id`, `species_name` |
| `description` | `association_id`, `label` (nullable interpretation label), `workspace_id`, `workspace_name`, `species_id`, `species_name` |

## File records and previews

POST requires `repository_key` and `storage_key`. PATCH can update either
together with other supplied metadata. The API preserves registered spelling
and filename strings. The backend defines the repository keys.

| Repository key | Registration and preview |
| --- | --- |
| `hosting_public` | Relative to `MEDIA_PUBLIC_DIRECTORY`, which is `/home/johnhash/public_html/images` in production. It supports `media/example.jpg` in the managed folder and a legacy key such as `DSC_0192.JPG` directly under the same root. The preview resolver encodes path segments and joins them to `MEDIA_PUBLIC_BASE_URL` (`https://johnhash.me/images/` in production). A missing or invalid base URL yields a null preview. Registration does not need filesystem access. |
| `dropbox_archive` | Relative to the application repository root, `Phorid_Images/`. Use keys such as `incoming/brian_genus_gallery/example.jpg` or `originals/example.tif`. Optional Dropbox IDs and revisions stay with the registered file. The preview is null. |
| `external_url` | A complete HTTP or HTTPS URL without embedded credentials. The stored URL is returned as the preview. The backend does not request it. |

Relative repository keys reject absolute paths, backslashes, control characters,
empty segments, and traversal segments, including nested percent-encoded
forms. The hosting URL resolver repeats path validation for legacy records.

| File fields | Contract |
| --- | --- |
| `id`, `media_asset_id`, `created_by_uid`, `created_at`, `updated_at` | Read-only identity and audit fields. |
| `repository_key`, `storage_key` | Registered location. Storage keys allow up to 2,048 characters. |
| `file_role` | `original` (default), `web`, `thumbnail`, or `other`. |
| `filename`, `original_filename`, `external_file_id`, `external_revision`, `mime_type` | Nullable text limited to 512, 512, 512, 255, and 128 characters, respectively. |
| `width_px`, `height_px` | Nullable unsigned 32-bit integers. |
| `size_bytes` | Nullable unsigned BIGINT, returned as a string. |
| `sha256` | Nullable 64-digit hexadecimal checksum. Writes normalize hex to lowercase. |
| `availability_status` | Read-only. One of `unverified`, `available`, `missing`, or `unreachable`. |
| `last_checked_at`, `last_verified_at` | Read-only nullable timestamps. |
| `preview_url` | Read-only nullable URL. It denotes the registered preview location independently of availability and public-use status. |

New file registrations start as `unverified`, with null check timestamps.
Changes to the repository, path, external file ID, or revision reset those
fields. Other metadata corrections preserve any recorded verification state.
A registered missing file remains visible in detail and browse results.

A repository location may be registered once across the library. Dropbox paths
are compared case-insensitively and original spelling is retained. Hosting
keys and external URL strings use exact spelling. Duplicate locations return
`409` with the existing asset and file IDs. Identical checksums are allowed.
The API serializes location writes using a MariaDB advisory lock on the
taxonomy database server. There is no unique location constraint in the
schema. Direct SQL, writers that skip the lock, or writers on separate database
servers can still introduce duplicates.

To register a legacy file, supply its existing repository key and location
and any metadata known about it. Leave unknown values null or omit them.
Filenames are useful for discovery. Scientific identification is recorded
explicitly through associations.

## Scientific associations

An asset can be linked to any number of existing entities. All association
records include `media_asset_id`, `caption`, `display_order`, `created_by_uid`,
`created_at`, and `updated_at`. Caption is nullable text. Display order is an
unsigned 32-bit integer and defaults to zero. The four composite-key
association types accept the required target ID on POST and permit caption
and display order updates on PATCH. Their route `:associationId` is the
target ID. For `taxon`, `:associationId` is the row ID in `taxon_media`.

| Type | POST target or identity | Additional fields in replies |
| --- | --- | --- |
| `specimen` | `specimen_reference_id` | `reference_type`, `gbif_occurrence_key`, `publication_id`, `institution_code`, `collection_code`, `catalog_number`, `specimen_label`, `voucher_identity`, `workspace_identifications` |
| `character` | `character_id` | `character_name` |
| `character_state` | `character_state_id` | `state_name`, parent `character_id` and `character_name` |
| `description` | `description_id` | `workspace_id`, `workspace_name`, `species_id`, `species_name`, `interpretation_label`, `sex_scope` |
| `taxon` | `scientific_name` and `taxon_rank` | `id`, `gbif_taxon_key`, `col_xr_key`, `species_id`, `notes` |

The response also returns the fields in the POST column. `voucher_identity`
joins the available institution, collection, and catalog components and can
be empty. Each `workspace_identifications` entry contains
`workspace_id`, `workspace_name`, `specimen_reference_id`, `species_id`,
`species_name`, `identified_by_uid`, `notes`, `created_at`, and `updated_at`.
Competing identifications are returned separately.

A taxon link accepts any nonempty rank (up to 32 characters) and recorded
scientific name (up to 255). It accepts nullable `gbif_taxon_key`,
`col_xr_key` (up to 128 characters), `species_id`, and `notes` in
addition to caption and display order. These fields can be corrected with
PATCH. A local `species_id` requires rank `species` and the canonical curated
species name or its binomial if the label also has a working-name qualifier.
A supplied external identifier must agree with a known identifier on the
selected local species. Identifiers are stored as supplied metadata. The
recorded name is preserved when local taxonomy changes. Duplicate identifiers
within an asset and obvious name/rank duplicates involving a name-only
association return `409`.

For example, `POST /assets/101/associations/character_state` with
`{ "character_state_id": "41", "caption": "Ventral detail" }` attaches
that exact state. `PATCH /assets/101/associations/character_state/41`
with `{ "display_order": 2 }` reorders it. Specimen, character, state,
description, and taxon links are independent of one another. Media links
do not create specimens, taxonomic records, identifications, memberships,
or scientific observations. Description regeneration preserves its links.

## Deletion behavior

Delete file references or associations individually. File deletion removes a
metadata row only. Association deletion removes the link and leaves the asset
and target entity intact. An asset with a file, association, or derived asset
returns `409` until those relationships are removed. Taxonomy deletions also
return `409` when media links protect the entity or records the database would
otherwise cascade through.

## Phase 2B integration

- Use the global browse endpoint for discovery and fetch detail when opening an asset.
- Keep the numeric asset ID and stable UUID available for reference. Keep the context
  type with each selected association ID so edits target the correct junction row.
- Use inline registration from contextual screens when the scientific target is
  already known. Use the same library for assets without an initial target.
- Show workspace names alongside specimen identifications and show recorded direct
  taxon names separately. Display the file's location, availability, preview URL,
  and the asset's public-use status as independent fields.
- Use a placeholder for assets without a usable preview. Treat filename matches
  as discovery context. Use the curated association picker for identification.
