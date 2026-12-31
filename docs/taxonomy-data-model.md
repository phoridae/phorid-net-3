- The evidence chain is specimen/publication evidence → attributed specimen
  observations → species description (taxonomic hypothesis/interpretation) →
  description-level synthesized character observations → identification key.
- A specimen and a publication are evidence; neither is itself a taxonomic score.
- Specimens are global physical vouchers. Taxonomic identification is a workspace
  interpretation, never a single global Phorid.net truth. A voucher can be
  Myriophora kungae in one workspace and Myriophora sp. JH-04 in another.
- `workspace_specimen_identifications` holds ONE CURRENT interpretation for each
  `(workspace_id, specimen_reference_id)`: species, identifying Firebase user,
  notes, and timestamps. PUT creates or replaces the current interpretation;
  there is no identification-history model. The same global voucher is reused.
- Identification implies workspace species membership. The API saves both in one
  transaction, reuses membership, and never removes the old species automatically
  after reassignment. Removing a species membership while identifications refer
  to it is rejected. Published and WIP species are both valid identifications.
- `specimen_references` stores voucher identity and metadata. The sole curated
  identification is the current row for a voucher in a specific workspace.
  A voucher can exist before any workspace identifies it.
- GBIF/cache scientific and accepted names, GBIF Backbone keys, and COL XR keys
  are external reference data. Accepting an import suggestion explicitly records
  an interpretation only in the selected workspace. A GBIF refresh never writes
  a workspace interpretation. With no workspace, import creates/reuses only the
  global voucher and does not import a species or create membership.
- GBIF institution, collection, catalog number, and occurrence key are read-only
  source identity in the normal workflow. Local/manual identity remains editable.
  Voucher labels/notes are local descriptive metadata; identification notes are
  stored separately with the workspace interpretation. A future correction model
  may preserve source and locally corrected values separately.
- Working/code-name species are valid assignments: for example, Apocephalus sp.
  AZ-17 has genus Apocephalus, specific_epithet NULL, species_status
  work_in_progress, and working_name AZ-17. A formal published name is not required.
- The Species manager has two entry workflows: import an accepted Phoridae
  species from GBIF/COL XR, or create a manual/working global taxon. Both then
  select the global species in the active workspace; membership is not ownership.
- COL XR is the preferred current external taxonomy. Import revalidates an exact
  COL identity, reuses a curated record by external identifier, and creates only
  missing workspace membership. A legacy GBIF key is optional and is retained
  only when known or verified by an identifier round trip; absence is not an error.
- Manual genus entry normally uses a standardized COL genus search, with explicit
  manual/provisional genus fallback for new or unresolved genera. No genus ID is
  required or stored. A WIP taxon without an epithet requires a nonblank working
  name; neither external identifier is required. Likely curated matches are offered
  for reuse without imposing name-string uniqueness.
- Changing a workspace identification affects only that workspace. Global raw
  observations, states, synthesis, publications, description/specimen links,
  evidence and provenance remain unchanged. Historical descriptions may disagree
  with any workspace's current identification. Species deletion is restricted by
  workspace identifications and identification keys that reference its descriptions.
- A specimen observation is an attributed assertion about an individual specimen.
  Multiple taxonomists may record different observations of the same specimen
  and character. Those competing assertions coexist with their own IDs,
  observation basis, attribution, source publication, and categorical/numeric values.
- Species descriptions are globally discoverable taxonomic hypotheses/interpretations
  with an originating/editing workspace. Workspaces are working contexts, not
  visibility boundaries; specimens never acquire workspace ownership.
  Multiple descriptions of the same species, sex scope, and workspace are expected
  and valid. There is no canonical/preferred-description flag or uniqueness rule
  on that combination.
- Interpretation labels/types and attribution distinguish alternative descriptions.
  The API exposes the existing `interpretation_label` as the optional human-readable
  `title`.
  Interpretation type is independent of basis: an alternative interpretation may
  be based entirely on publications. A derived description references an existing
  description of the same species.
- Descriptions are mutable, not authoritative/final.
- A description's species must be assigned to its workspace through workspace_species.
- character_observations are the explicit description-level synthesized taxonomic
  interpretation. They are not raw specimen observations. A description has at
  most one synthesized observation for a given character, which must belong to
  the description's workspace.
- Synthesized observations may link exact specimen observation IDs and publication
  evidence. Evidence links do not automatically calculate or overwrite synthesis.
- description_specimens links specimens to interpretations. reported_material_examined
  means reported as material examined, often in literature; it does not imply
  personal examination or individual character scoring. directly_examined records
  direct examination in connection with the work. Both flags may be true, and a
  linked specimen may have zero specimen observations.
- description_specimen_publications identifies publications reporting the linked
  specimen as material examined for that interpretation. This is separate from
  specimen-level character scoring and its source publication.
- character_observation_specimen_evidence links a synthesized observation to exact
  attributed specimen assertions of the same character, from specimens already
  associated with that description. Competing assertions are never collapsed.
- character_observation_publications links synthesis to publications. The API
  requires explicit description_publications membership before attaching them;
  it never creates hidden evidence associations.
- Characters and states are global reusable definitions. Specimen observations
  are global attributed evidence. Workspaces choose which species and characters
  a researcher actively works with; they may reuse the same global entities.
- Workspace character membership is only a working-set relationship, not scientific
  ownership. Reuse a character when its definition and states agree with the
  researcher's interpretation. Substantively different meanings, boundaries, or
  state systems should use a distinct global character and distinct states.
- The Workbench character library browses definitions by exact ID and uses existing
  memberships to filter by workspace. Observation discovery joins workspace
  specimen identifications to global specimen observations and counts distinct
  specimens per character over the full workspace. Bulk reuse inserts memberships
  while retaining the exact definitions, observations, and saved descriptions.
- Editing a shared character can affect observations, descriptions, and keys in
  many workspaces. The Character Manager shows usage counts and requires an
  acknowledgement before shared edits. Copying through “Create a new
  interpretation” is the preferred starting point for alternative definitions;
  the copy has fresh character/state IDs and leaves the original evidence intact.
  No derivation relationship is added to the schema. Existing state definitions
  are preserved in the editor; used states cannot be deleted.
- Identification keys are independent of workspaces.
- A key selects exact species_descriptions, not merely species. Alternative
  descriptions remain separate candidates. Filtering continues to use only
  their synthesized character_observations, never raw specimen observations.
- Keys may use descriptions from multiple workspaces.
- The draft builder uses the selected workspace to start description discovery.
  It saves at most one exact description per global species in a draft.
  Identification character selection and order belong to `key_characters`.
  The preview reads saved values, and a definition with zero coverage stays
  selected for review. Key author credit is separate from the creator UID.
- Draft keys may contain work-in-progress species.
- Published keys may contain only published species.
- Missing observation means unscored/unknown, NOT absent.
- A species may exhibit multiple states for one categorical character.
- Within one character, multiple compatible states are alternatives.
- Across selected characters, filtering uses intersection/AND logic.
- Publications/specimens for a key are derived from its selected descriptions.
- The SQL schema is authoritative for enums, uniqueness and FK/cascade behavior.
  The API does not add cascades to bypass restrictive relationships.
- The taxonomy database stores parallel, durable external taxonomic identifiers
  directly: species.gbif_taxon_key is the legacy numeric GBIF Backbone identifier;
  species.col_xr_taxon_key is the newer Catalogue of Life Extended Release (COL XR)
  identifier and may be alphanumeric (for example Q2M4). They are independent:
  neither replaces, derives, or overwrites the other. Either may be NULL, and
  working/undescribed taxa may have neither. Existing Phorid.net integrations
  continue using the legacy GBIF key; future lookup/import workflows may populate
  one or both identifiers. The Species manager's lookup/import adapter provides
  one explicit way to populate them; storing an identifier does not itself fetch
  or refresh external data.
- For specimen identity,
  specimen_references.gbif_occurrence_key identifies the GBIF occurrence.
  johnhash_phorid_research is a rebuildable/cacheable GBIF snapshot, not the
  authoritative identity link. Durable curated taxonomy records do not depend
  on its internal primary keys or cross-database foreign keys.
- The normal Specimens tab is workspace-scoped: it includes global vouchers
  having an identification row in `workspace_specimen_identifications` for the
  selected workspace. No `workspace_specimens` table exists and this working set
  is interpretation, not ownership. All Workbench sections require a valid
  workspace selection. The normal specimen list searches within that workspace.
- Add specimen searches and reuses the GLOBAL Phorid.net specimen registry,
  including vouchers not interpreted in the current workspace, alongside the
  local GBIF snapshot and explicit current-GBIF fallback. Identifications in any
  accessible workspace contribute searchable scientific and working names,
  including for curated vouchers with no GBIF data. The result's identification
  status comes from the selected workspace. Existing vouchers are reused by
  recording a workspace identification, which ensures species
  membership without duplicating the physical voucher. The same global voucher
  can participate in multiple workspaces with different identifications. GBIF
  occurrence keys remain durable external IDs; cache row IDs are not identities.
- When recording an identification during import, existing taxonomy suggestions
  match by COL XR, legacy GBIF identifier, then unambiguous exact scientific name.
  Missing accepted species can be resolved/imported as part of the final specimen
  import transaction. The user can override the suggestion with a published/WIP
  species, omit identification, or import globally without selecting a workspace.
- Occurrence import is idempotent by GBIF occurrence key. Likely manual duplicates
  based on institution/collection/catalog metadata are warnings, not a new uniqueness rule.
- Specimen identity has separate, independently nullable components:
  `institution_code` identifies the institution (for example LACM),
  `collection_code` identifies the collection (for example ENT), and
  `catalog_number` identifies the collection's catalog record (for example 12345).
  Institution and collection codes allow 64 characters; catalog numbers allow 128.
  GBIF/cache imports store collection code directly in the taxonomy specimen row.
  `specimen_label` is free-text descriptive metadata, not a substitute for structured
  collection code, and is not automatically assembled from these components.
  Displays join available components cleanly, for example `LACM ENT 12345`.
- Likely manual duplicate checks compare case-insensitive, trimmed values for all
  supplied identity components. Without collection code, institution/catalog
  matching remains available and includes records with null collection codes.
  Omitting collection code on POST leaves it null; omitting it on PATCH preserves
  its existing value. Explicit null clears local identity metadata without changing identifications or evidence.
- Current API authorization is admin-wide. Workspace creation records the
  authenticated Firebase UID as `owner_uid` and defaults `visibility` to
  `private`. All taxonomy admins can access and edit workspaces.

## Specimen scoring matrix

Data Entry assembles an editable matrix from the selected workspace and global
specimen evidence.

- Each row is a global `specimen_references` voucher with a record in
  `workspace_specimen_identifications` for this workspace. The voucher's
  formatted identity and the workspace's scientific or working species name are
  shown separately. The same voucher may have different species labels in two
  workspaces. The species filter uses the workspace identification's `species_id`
  and offers all `workspace_species` members, including work-in-progress taxa and
  species with no identified vouchers. External GBIF names play no role.
- Each column is a `workspace_characters` member with its global definition and
  states or numeric unit. Columns follow workspace `display_order`, then global
  character name and ID. Different definitions may use the same name and have
  different states or boundaries. Each keeps its own character ID, shown in the
  heading when names repeat, and its scores stay associated with that ID.
- A cell displays `specimen_observations` for the exact pair of global
  `specimen_reference_id` and `character_id`. Categorical values come from
  `specimen_observation_states`. A global assertion can appear in any workspace
  that includes both IDs, regardless of the specimen's species label there.
  Description-level `character_observations` do not supply specimen scores.
- One assertion can record several categorical states. Several independent
  assertions in the same cell retain separate observation IDs, values, and
  provenance, including any disagreements. Each occupied cell counts once in
  the totals for the displayed page.
- A dash means no specimen observation has been recorded. Absence and zero
  require recorded values. An assertion with an empty state set or two null
  numeric bounds records an unknown value and still occupies the cell. A single
  recorded bound is labeled as a minimum or maximum and the other stays unknown.

Each numeric specimen observation stores exact `DECIMAL(12,6)` bounds and their
reported decimal places separately. For example, `3`, `3.0`, and `3.00` have the
same numeric value and their own decimal-place metadata `0`, `1`, and `2`.
`numeric_min_decimal_places` and `numeric_max_decimal_places` apply to their
respective endpoints. A single measurement stores the same value and precision
for both bounds. A range can store different precision at each end, even when
its numeric bounds are equal. A missing bound always has null metadata. Null
metadata on a present bound means the reported precision is unknown. The
migration leaves existing data in this state without inferring a scale.
Specimen precision travels with the individual assertion across workspaces and
is protected as part of its scientific content.

## Species description synthesis

Specimen-based synthesis starts from a species in the active workspace. It uses
global vouchers currently identified as that species, workspace character
memberships, and exact global specimen observation IDs. Preview resolves a single
assertion for a specimen and character by default. A researcher selects one exact
assertion or excludes the pair when assertions compete. A specimen can remain in
the material examined with no score for a particular character. Selecting material
alone does not assert personal examination or a literature report.

Saved `character_observations` contain the selected interpretation's numeric
bounds and decimal places or categorical states. The numeric endpoints are the
lowest known minimum and highest known maximum. Equal endpoint candidates have
unknown precision if any tied candidate has unknown precision. Otherwise the
lowest reported decimal-place count wins the tie. Each end has its own precision.
An assertion with a missing endpoint can contribute its other endpoint. Coverage
reports whether contributing assertions lacked bounds. Crossed known endpoints
from one-sided evidence require a revised selection before saving.

Categorical summaries count distinct scored specimens and distinct specimen
support for each state. An assertion with several states contributes once to the
denominator and once to each supported state. Qualifiers are derived from the
selected evidence. Overlapping support uses a list of alternatives without
exclusive frequency qualifiers. These counts describe the evidence for the
interpretation, not the frequency of a state in a population.

Species descriptions continue to support multiple interpretations in the same
workspace, species, and sex scope. Creation and explicit regeneration save the
selected material, values, and evidence links in a single transaction. Adding
vouchers, characters, or specimen assertions does not revise a saved description.
A later reidentification changes eligibility for regeneration. Historical reads
still follow the saved voucher and assertion links. Reads derive evidence counts
from those links and display the stored synthesized values.

The Workbench starts a new description with the eligible material and workspace
characters selected. Regeneration starts with the saved material and character
rows and their exact linked assertions. Specimens newly added to the description
use their sole eligible assertions by default, with competing assertions
requiring a choice. New evidence for previously included material requires
intentional selection. Preview and saved views report how many specimens
contribute a value for each character, out of all selected or saved material.
The Workbench labels the saved character-value count **Characters described**
and shows supporting observation counts beside the saved values.
The saved relationships are the record of included evidence. The schema has no
separate exclusion history.

Duplication creates an independent interpretation linked to its source by
`derived_from_description_id`. It copies saved observations, precision, material
examined, publication associations, and evidence links. Both descriptions refer
to the original global scientific entities. The new description records the
authenticated preparer.

Adding a score creates a new assertion. Correcting a score updates the exact
observation ID and requires the authenticated account that recorded it.
Historical observations without an attributed UID remain readable. An assertion
linked as species description evidence is protected from edits to its values,
source, attribution, or notes, and from deletion. Record a separate assertion
for a correction to linked evidence.

The Data Entry session defaults to direct examination. A researcher can use
Other for a non-literature source such as correspondence, a collection record,
or an observation supplied by another researcher. Each new editor starts with
the session basis and can override it. The authenticated recorder's UID is stored
in `observed_by_uid`. For Other, `attribution_text` identifies the original source
separately. The schema has one UID field and historical uses of that field can
refer to the attributed observer. Historical records keep their stored UID and
original provenance. Other-source entry requires a textual attribution.

Publication entry is deferred until integration with the global Phorid.net
bibliography. Existing publication assertions keep their source publication and
other provenance and can be inspected in Data Entry. Publication-derived specimen
assertions describe specific vouchers. General species-level literature belongs
with species descriptions and the planned literature digitization workflow.

The matrix can preview all observations, the current account's observations,
or other identified recorders' observations. Unattributed records can be inspected
from any cell where they exist, including when filtered out of the preview. The
page shows possible cells, occupied cells, unscored cells, and independent assertion
count using all observations on the page. Changing a display filter or the source
visibility toggle affects the presentation only.

## Global media library

The seven media tables share the taxonomy database and have global scope.
An asset may exist with zero files and zero scientific associations. Workspace
context enters through linked descriptions or the current identifications of
linked specimens.

| Table | Identity and relationships |
| --- | --- |
| `media_assets` | Permanent numeric ID and unique server-generated UUID. Stores descriptive, technical, rights, and attribution metadata, public-use status, and an optional reference to a parent asset. |
| `media_files` | Registers one representation and its repository-relative key or external URL, role, filenames, technical metadata, and recorded availability. Several files can refer to the same asset. |
| `specimen_media` | Composite key links an asset to a global specimen voucher. Each workspace can continue to identify that voucher independently. |
| `character_media` | Composite key links an asset to one exact global character definition. |
| `character_state_media` | Composite key links an asset to one exact state of a character. |
| `description_media` | Composite key links an asset to one exact species description and its interpretation context. Regeneration keeps the same description ID and media links. |
| `taxon_media` | Separate association ID. Records a scientific name and rank, with optional GBIF, COL XR, or curated local species identifiers. Non-null identifiers are unique within an asset. The association retains the recorded name. |

All five association tables support contextual captions, display order, and
creator attribution. A voucher link does not expand into description links.
A character link does not expand into state links. Media links are separate
from specimen assertions, description synthesis inputs, and key selection.

Media foreign keys restrict deletion of referenced assets and scientific
entities, including entities reached through a taxonomy cascade. The API
returns a conflict while such links exist. Incoming derivation references
protect the parent. An otherwise unused child can be deleted independently.
A registered file protects its asset even when its availability is missing or
unreachable. A file record can be removed independently of its physical
representation. File locations, known availability, and public-use permission
are separate from scientific metadata and attribution. [Media API contract](media-api.md)
