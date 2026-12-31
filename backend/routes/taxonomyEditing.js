const { normalizeSpecimenIdentity } = require("../../frontend/src/utils/specimenIdentity");
const { parseSpecimenBound } = require("../../frontend/src/utils/specimenMeasurement");
const express = require("express");
const pool = require("../dbTaxonomy");
const requireAdmin = require("../middleware/requireAdmin");
const { specimenObservations } = require("../services/taxonomyProvenance");
const gbifTaxonomy = require("../services/gbifTaxonomy");
const { charactersWithStates, characterLibrary } = require("../services/taxonomyCharacters");
const gbifSpecimens = require("../services/gbifSpecimens");
const { withSpecimenSummary, resolveGbifIdentification, searchSpecimens, serializeSpecimen, suggestSpecimenIdentification } = require("../services/taxonomySpecimens");
const { specimenMatrix } = require("../services/taxonomySpecimenMatrix");
const { synthesisCandidates, calculateSynthesis } = require("../services/taxonomySynthesis");

const router = express.Router();
router.use(requireAdmin);

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
function validId(value) {
  return (typeof value === "string" || Number.isSafeInteger(value)) &&
    /^[1-9]\d{0,19}$/.test(String(value)) && BigInt(value) <= 18446744073709551615n;
}
function identifier(value) {
  if (!validId(value)) fail(400, "IDs must be positive unsigned BIGINTs; use strings for large IDs");
  return String(value);
}
for (const name of ["id", "speciesId", "characterId", "stateId", "specimenId", "publicationId", "descriptionId", "workspaceId"]) {
  router.param(name, (req, res, next, value) => {
    try { identifier(value); next(); } catch (error) { res.status(error.status).json({ error: error.message }); }
  });
}

const text = (limit, nullable = true) => (value) => {
  if (value === null && nullable) return null;
  if (typeof value !== "string" || (!nullable && !value.trim()) ||
      [...value].length > limit || Buffer.byteLength(value, "utf8") > 65535) {
    fail(400, `Expected ${nullable ? "nullable " : "nonempty "}text of at most ${limit} characters`);
  }
  return value;
};
const choice = (values, nullable = false) => (value) => {
  if ((value === null && nullable) || values.includes(value)) return value;
  fail(400, `Expected one of: ${values.join(", ")}`);
};
const order = (value) => {
  if (!Number.isInteger(value) || value < 0 || value > 4294967295) fail(400, "display_order must be an unsigned integer");
  return value;
};
const visibility = choice(["private", "shared", "public"]);
const workspaceFields = { name: text(255, false), description: text(65535), visibility };
const speciesFields = {
  col_xr_taxon_key: text(64),
  gbif_taxon_key: (v) => v === null ? null : identifier(v), genus: text(128, false),
  specific_epithet: text(128), species_status: choice(["published", "work_in_progress"]),
  working_name: text(255), notes: text(65535),
};
const characterFields = {
  name: text(255, false), description: text(65535), anatomical_region: text(128),
  data_type: choice(["categorical", "numeric_range"]), unit: text(64), visibility,
};
const stateFields = { name: text(255, false), description: text(65535), display_order: order };
const descriptionFields = {
  workspace_id: identifier, species_id: identifier,
  sex_scope: choice(["general", "female", "male"]),
  basis: choice(["publication", "new_observations", "mixed"], true),
  title: text(255),
  interpretation_label: text(255),
  interpretation_type: choice(["published", "new_interpretation", "alternative", "synthesis"]),
  attribution_text: text(255),
  derived_from_description_id: (v) => v === null ? null : identifier(v),
  diagnosis: text(65535), remarks: text(65535), prepared_by_uid: text(128),
};

function body(req, fields, required = []) {
  const value = req.body;
  if (!value || typeof value !== "object" || Array.isArray(value) || !Object.keys(value).length) fail(400, "A nonempty JSON object is required");
  const result = {};
  for (const key of Object.keys(value)) {
    if (!Object.hasOwn(fields, key)) fail(400, `Unsupported field: ${key}`);
    result[key] = fields[key](value[key]);
  }
  for (const key of required) if (!Object.hasOwn(result, key)) fail(400, `${key} is required`);
  return result;
}

function serialize(row) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key,
    value != null && (key === "id" || key.endsWith("_id") || key.endsWith("_key")) ? String(value) : value,
  ]));
}
async function rows(db, sql, params = []) { return (await db.query(sql, params))[0]; }
async function find(db, table, id) {
  const result = await rows(db, `SELECT * FROM ${table} WHERE id = ? FOR UPDATE`, [id]);
  if (!result.length) fail(404, `${table} record not found`);
  return result[0];
}
async function insert(db, table, values) {
  const fields = Object.keys(values);
  await db.query(`INSERT INTO ${table} (${fields.join(", ")}) VALUES (${fields.map(() => "?").join(", ")})`, Object.values(values));
  // CAST avoids rounding mysql2's numeric insertId for BIGINT identifiers.
  const [row] = await rows(db, "SELECT CAST(LAST_INSERT_ID() AS CHAR) AS id");
  return serialize(await find(db, table, row.id));
}
async function update(db, table, id, values) {
  await db.query(`UPDATE ${table} SET ${Object.keys(values).map((key) => `${key} = ?`).join(", ")} WHERE id = ?`, [...Object.values(values), id]);
  return serialize(await find(db, table, id));
}
async function conflictIf(db, sql, params, message) {
  if ((await rows(db, sql, params)).length) fail(409, message);
}

// Commit before responding; every multi-table edit rolls back as a unit.
function mutation(handler, status = 200, deleteConflictMessage = "Cannot delete this resource while related records reference it") {
  return async (req, res, next) => {
    let db;
    try {
      db = await pool.getConnection();
      await db.beginTransaction();
      const result = await handler(req, db);
      await db.commit();
      if (status === 204) return res.status(204).end();
      res.status(status).json(result);
    } catch (error) {
      if (db) {
        try { await db.rollback(); } catch (rollbackError) { console.error("Taxonomy rollback failed:", rollbackError); }
      }
      if (error.status) return res.status(error.status).json({ error: error.message });
      if (["ER_ROW_IS_REFERENCED_2", "ER_NO_REFERENCED_ROW_2", "ER_ROW_IS_REFERENCED", "ER_NO_REFERENCED_ROW"].includes(error.code)) {
        if (req.method === "DELETE" && /\bfk_(?:specimen|character|character_state|description|taxon)_media_/.test(error.message)) {
          return res.status(409).json({ error: "Cannot delete while media associations reference this resource or its related records" });
        }
        return res.status(409).json({ error: req.method === "DELETE"
          ? deleteConflictMessage : "Edit conflicts with an existing relationship" });
      }
      if (["ER_DUP_ENTRY", "ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(error.code)) {
        return res.status(409).json({ error: "Edit conflicts with existing data or a concurrent edit" });
      }
      next(error);
    } finally {
      if (db) db.release();
    }
  };
}

// Let the authoritative database constraints perform permitted cascades and
// reject restricted relationships. Never manually remove dependencies here.
for (const [resource, table, mediaReferences, conflictMessage] of [
  ["workspaces", "workspaces", `SELECT dm.description_id FROM description_media dm
    JOIN species_descriptions sd ON sd.id = dm.description_id WHERE sd.workspace_id = ? LIMIT 1`,
  "Cannot delete workspace: its descriptions are referenced by an identification key"],
  ["species", "species", `SELECT id FROM taxon_media WHERE species_id = ? UNION ALL
    SELECT dm.description_id FROM description_media dm
    JOIN species_descriptions sd ON sd.id = dm.description_id WHERE sd.species_id = ? LIMIT 1`,
  "Cannot delete species: its descriptions are referenced by an identification key"],
  ["characters", "characters", `SELECT character_id FROM character_media WHERE character_id = ? UNION ALL
    SELECT sm.character_state_id FROM character_state_media sm
    JOIN character_states s ON s.id = sm.character_state_id WHERE s.character_id = ? LIMIT 1`,
  "Cannot delete character: it is referenced by observations or an identification key"],
  ["descriptions", "species_descriptions", "SELECT description_id FROM description_media WHERE description_id = ? LIMIT 1",
    "Cannot delete description: it is referenced by an identification key"],
]) {
  router.delete(`/${resource}/:id`, mutation(async (req, db) => {
    await find(db, table, req.params.id);
    const mediaParams = resource === "species" || resource === "characters" ? [req.params.id, req.params.id] : [req.params.id];
    await conflictIf(db, mediaReferences, mediaParams, "Cannot delete while media associations reference this resource or its related records");
    if (resource === "species") await conflictIf(db, "SELECT specimen_reference_id FROM workspace_specimen_identifications WHERE species_id = ? LIMIT 1 FOR UPDATE", [req.params.id], "Cannot delete species: workspace specimen identifications reference it");
    await db.query(`DELETE FROM ${table} WHERE id = ?`, [req.params.id]);
  }, 204, conflictMessage));
}

router.post("/workspaces", mutation(async (req, db) => {
  const values = body(req, workspaceFields, ["name"]);
  return insert(db, "workspaces", { ...values, owner_uid: req.user.uid });
}, 201));
router.patch("/workspaces/:id", mutation(async (req, db) => {
  const values = body(req, workspaceFields);
  await find(db, "workspaces", req.params.id);
  return update(db, "workspaces", req.params.id, values);
}));

router.post("/species", mutation(async (req, db) => {
  const values = body(req, speciesFields, ["genus"]);
  const status = values.species_status || "published";
  if (status === "published" && !values.specific_epithet?.trim()) fail(400, "Published species require specific_epithet");
  if (status === "work_in_progress" && !values.specific_epithet?.trim() && !values.working_name?.trim()) fail(400, "Work-in-progress species without an epithet require working_name");
  return insert(db, "species", values);
}, 201));
async function resolveSpeciesImport(req, res, next) {
  try {
    const values = body(req, { col_xr_taxon_key: text(64, false) }, ["col_xr_taxon_key"]);
    // Finish remote reads before taking database locks. Ignore client-supplied names/legacy IDs.
    req.importSpecies = await gbifTaxonomy.resolveSpecies(values.col_xr_taxon_key);
    next();
  } catch (failure) {
    if (failure.status) return res.status(failure.status).json({ error: failure.message });
    next(failure);
  }
}
async function reuseOrCreateSpecies(db, resolved) {
  const values = body({ body: resolved }, speciesFields);
  async function matches() {
    return rows(db, "SELECT * FROM species WHERE col_xr_taxon_key = ? OR gbif_taxon_key = ? FOR UPDATE", [values.col_xr_taxon_key, values.gbif_taxon_key]);
  }
  let found = await matches();
  let created = false;
  if (!found.length) {
    try {
      found = [await insert(db, "species", values)];
      created = true;
    } catch (failure) {
      if (failure.code !== "ER_DUP_ENTRY") throw failure;
      found = await matches();
      if (!found.length) throw failure;
    }
  }
  if (found.length !== 1) fail(409, "External identifiers refer to different curated species; review those records before importing");
  let species = serialize(found[0]);
  if ((species.col_xr_taxon_key && species.col_xr_taxon_key !== values.col_xr_taxon_key) ||
      (species.gbif_taxon_key && values.gbif_taxon_key && species.gbif_taxon_key !== values.gbif_taxon_key)) {
    fail(409, "Existing species has conflicting external identifiers; review it before importing");
  }
  const identifiers = { col_xr_taxon_key: species.col_xr_taxon_key || values.col_xr_taxon_key,
    gbif_taxon_key: species.gbif_taxon_key || values.gbif_taxon_key };
  if (identifiers.col_xr_taxon_key !== species.col_xr_taxon_key || identifiers.gbif_taxon_key !== species.gbif_taxon_key) species = await update(db, "species", species.id, identifiers);
  return { species, created };
}
router.post("/species/import", resolveSpeciesImport, mutation(async (req, db) => reuseOrCreateSpecies(db, req.importSpecies)));
router.post("/workspaces/:id/species/import", resolveSpeciesImport, mutation(async (req, db) => {
  await find(db, "workspaces", req.params.id);
  const { species, created } = await reuseOrCreateSpecies(db, req.importSpecies);
  const membership = await rows(db, "SELECT species_id FROM workspace_species WHERE workspace_id = ? AND species_id = ? FOR UPDATE", [req.params.id, species.id]);
  if (!membership.length) await db.query("INSERT INTO workspace_species (workspace_id, species_id) VALUES (?, ?)", [req.params.id, species.id]);
  return { species, workspace_id: req.params.id, created, already_in_workspace: membership.length > 0 };
}));
router.post("/workspaces/:id/species", mutation(async (req, db) => {
  const values = body(req, { species_id: identifier, display_order: order }, ["species_id"]);
  await find(db, "workspaces", req.params.id);
  await find(db, "species", values.species_id);
  await db.query("INSERT INTO workspace_species (workspace_id, species_id, display_order) VALUES (?, ?, ?)",
    [req.params.id, values.species_id, values.display_order ?? 0]);
  return { workspace_id: req.params.id, ...values, display_order: values.display_order ?? 0 };
}, 201));
router.delete("/workspaces/:id/species/:speciesId", mutation(async (req, db) => {
  await find(db, "workspaces", req.params.id);
  const params = [req.params.id, req.params.speciesId];
  if (!(await rows(db, "SELECT species_id FROM workspace_species WHERE workspace_id = ? AND species_id = ? FOR UPDATE", params)).length) fail(404, "Species membership not found");
  await conflictIf(db, `SELECT dm.description_id FROM description_media dm
    JOIN species_descriptions sd ON sd.id = dm.description_id
    WHERE sd.workspace_id = ? AND sd.species_id = ? LIMIT 1`, params, "Cannot remove species while its workspace descriptions have media associations");
  await conflictIf(db, `SELECT kd.description_id FROM key_descriptions kd
    JOIN species_descriptions sd ON sd.id = kd.description_id
    WHERE sd.workspace_id = ? AND sd.species_id = ?`, params, "Descriptions are used by an identification key");
  await conflictIf(db, "SELECT specimen_reference_id FROM workspace_specimen_identifications WHERE workspace_id = ? AND species_id = ? LIMIT 1 FOR UPDATE", params, "Cannot remove species while workspace specimens are identified as it");
  await db.query("DELETE FROM workspace_species WHERE workspace_id = ? AND species_id = ?", params);
}, 204));

// One transaction avoids orphaned characters/states when a later request fails.
// Copies use the same endpoint with fresh definitions, never original state IDs.
router.post("/characters/with-states", mutation(async (req, db) => {
  const values = body(req, { ...characterFields, workspace_id: identifier, states: (value) => {
    if (!Array.isArray(value) || value.length > 200) fail(400, "states must be an array of at most 200 definitions");
    return value.map((state, index) => ({ ...body({ body: state }, {
      name: stateFields.name, description: stateFields.description,
    }, ["name"]), display_order: index }));
  } }, ["name"]);
  const { states = [], workspace_id: workspaceId, ...fields } = values;
  const type = fields.data_type || "categorical";
  if (type === "categorical" && fields.unit != null) fail(400, "Categorical characters cannot have units");
  if (type === "numeric_range" && states.length) fail(400, "Numeric characters cannot have categorical states");
  if (workspaceId) await find(db, "workspaces", workspaceId);
  const character = await insert(db, "characters", { ...fields, created_by_uid: req.user.uid });
  for (const state of states) await insert(db, "character_states", { character_id: character.id, ...state });
  if (workspaceId) {
    await db.query("INSERT INTO workspace_characters (workspace_id, character_id, display_order) VALUES (?, ?, ?)", [workspaceId, character.id, 0]);
  }
  return (await charactersWithStates(db, [character]))[0];
}, 201));

router.post("/characters", mutation(async (req, db) => {
  const values = body(req, characterFields, ["name"]);
  if ((values.data_type || "categorical") === "categorical" && values.unit != null) fail(400, "Categorical characters cannot have units");
  return insert(db, "characters", { ...values, created_by_uid: req.user.uid });
}, 201));
router.patch("/characters/:id", mutation(async (req, db) => {
  const values = body(req, characterFields);
  const character = await find(db, "characters", req.params.id);
  const type = values.data_type || character.data_type;
  if (type === "categorical" && (Object.hasOwn(values, "unit") ? values.unit : character.unit) != null) fail(400, "Categorical characters cannot have units");
  if (type !== character.data_type) {
    await conflictIf(db, "SELECT id FROM specimen_observations WHERE character_id = ? LIMIT 1", [req.params.id], "Cannot change type of a specimen-observed character");
    await conflictIf(db, "SELECT id FROM character_observations WHERE character_id = ? LIMIT 1", [req.params.id], "Cannot change type of an observed character");
    await conflictIf(db, "SELECT id FROM character_states WHERE character_id = ? LIMIT 1", [req.params.id], "Remove character states before changing data_type");
  }
  if (Object.hasOwn(values, "unit") && values.unit !== character.unit) {
    await conflictIf(db, "SELECT id FROM specimen_observations WHERE character_id = ? LIMIT 1", [req.params.id], "Cannot change units of a specimen-observed character");
    await conflictIf(db, "SELECT id FROM character_observations WHERE character_id = ? LIMIT 1", [req.params.id], "Cannot change units of an observed character");
  }
  return update(db, "characters", req.params.id, values);
}));
router.post("/characters/:id/states", mutation(async (req, db) => {
  const values = body(req, stateFields, ["name"]);
  const character = await find(db, "characters", req.params.id);
  if (character.data_type !== "categorical") fail(400, "Only categorical characters have states");
  return insert(db, "character_states", { character_id: req.params.id, ...values });
}, 201));
router.delete("/characters/:id/states/:stateId", mutation(async (req, db) => {
  await find(db, "characters", req.params.id);
  const state = await find(db, "character_states", req.params.stateId);
  if (String(state.character_id) !== req.params.id) fail(404, "State not found for character");
  await conflictIf(db, "SELECT media_asset_id FROM character_state_media WHERE character_state_id = ? LIMIT 1", [req.params.stateId], "Cannot delete a state with media associations");
  await conflictIf(db, "SELECT observation_id FROM observation_states WHERE state_id = ? LIMIT 1", [req.params.stateId], "State is used by observations");
  await conflictIf(db, "SELECT specimen_observation_id FROM specimen_observation_states WHERE state_id = ? LIMIT 1", [req.params.stateId], "State is used by specimen observations");
  await db.query("DELETE FROM character_states WHERE id = ?", [req.params.stateId]);
}, 204));

router.post("/workspaces/:id/characters", mutation(async (req, db) => {
  const values = body(req, { character_id: identifier, display_order: order }, ["character_id"]);
  await find(db, "workspaces", req.params.id);
  await find(db, "characters", values.character_id);
  await db.query("INSERT INTO workspace_characters (workspace_id, character_id, display_order) VALUES (?, ?, ?)",
    [req.params.id, values.character_id, values.display_order ?? 0]);
  return { workspace_id: req.params.id, ...values, display_order: values.display_order ?? 0 };
}, 201));
router.post("/workspaces/:workspaceId/characters/bulk", mutation(async (req, db) => {
  const { workspaceId } = req.params;
  const { character_ids: ids } = body(req, { character_ids: idList }, ["character_ids"]);
  if (!ids.length) fail(400, "Select at least one character");
  await find(db, "workspaces", workspaceId);
  const placeholders = ids.map(() => "CAST(? AS UNSIGNED)").join(", ");
  const definitions = await rows(db, `SELECT id FROM characters WHERE id IN (${placeholders}) ORDER BY id FOR UPDATE`, ids);
  if (definitions.length !== ids.length) fail(404, "A selected character no longer exists");
  const memberships = await rows(db, `SELECT character_id FROM workspace_characters
    WHERE workspace_id = CAST(? AS UNSIGNED) AND character_id IN (${placeholders}) FOR UPDATE`, [workspaceId, ...ids]);
  const existing = new Set(memberships.map(({ character_id }) => String(character_id)));
  const added = ids.filter((id) => !existing.has(id));
  if (added.length) {
    await db.query(`INSERT INTO workspace_characters (workspace_id, character_id, display_order)
      VALUES ${added.map(() => "(?, ?, 0)").join(", ")}`, added.flatMap((id) => [workspaceId, id]));
  }
  return { workspace_id: workspaceId, added_character_ids: added, existing_character_ids: ids.filter((id) => existing.has(id)) };
}));
router.delete("/workspaces/:id/characters/:characterId", mutation(async (req, db) => {
  await find(db, "workspaces", req.params.id);
  if (!(await rows(db, "SELECT character_id FROM workspace_characters WHERE workspace_id = ? AND character_id = ? FOR UPDATE", [req.params.id, req.params.characterId])).length) fail(404, "Character membership not found");
  await conflictIf(db, `SELECT co.id FROM character_observations co
    JOIN species_descriptions sd ON sd.id = co.description_id
    WHERE sd.workspace_id = ? AND co.character_id = ? LIMIT 1`, [req.params.id, req.params.characterId], "Workspace character has observations");
  await db.query("DELETE FROM workspace_characters WHERE workspace_id = ? AND character_id = ?", [req.params.id, req.params.characterId]);
}, 204));
router.patch("/workspaces/:id/characters", mutation(async (req, db) => {
  const values = body(req, { character_ids: (value) => {
    if (!Array.isArray(value)) fail(400, "character_ids must be an array");
    const ids = value.map(identifier);
    if (new Set(ids).size !== ids.length) fail(400, "character_ids must be unique");
    return ids;
  } }, ["character_ids"]);
  await find(db, "workspaces", req.params.id);
  const current = await rows(db, "SELECT character_id FROM workspace_characters WHERE workspace_id = ? FOR UPDATE", [req.params.id]);
  const existing = new Set(current.map((row) => String(row.character_id)));
  if (existing.size !== values.character_ids.length || values.character_ids.some((id) => !existing.has(id))) fail(400, "character_ids must contain every workspace character exactly once");
  for (const [index, characterId] of values.character_ids.entries()) {
    await db.query("UPDATE workspace_characters SET display_order = ? WHERE workspace_id = ? AND character_id = ?", [index, req.params.id, characterId]);
  }
  return { workspace_id: req.params.id, character_ids: values.character_ids };
}));

async function validateDescription(db, values) {
  await find(db, "workspaces", values.workspace_id);
  if (!(await rows(db, "SELECT species_id FROM workspace_species WHERE workspace_id = ? AND species_id = ? FOR UPDATE", [values.workspace_id, values.species_id])).length) fail(404, "Species is not a member of this workspace");
  if (values.derived_from_description_id != null) {
    const [source] = await rows(db, "SELECT species_id FROM species_descriptions WHERE id = ? FOR UPDATE", [values.derived_from_description_id]);
    if (!source || String(source.species_id) !== String(values.species_id)) fail(400, "derived_from_description_id must reference an existing description of the same species");
  }
}
function applyDescriptionTitle(values) {
  if (!Object.hasOwn(values, "title")) return values;
  if (Object.hasOwn(values, "interpretation_label") && values.title !== values.interpretation_label) {
    fail(400, "title and interpretation_label must match when both are supplied");
  }
  const { title, ...rest } = values;
  return { ...rest, interpretation_label: title };
}
const serializeDescription = (row) => ({ ...serialize(row), title: row.interpretation_label });

router.post("/descriptions", mutation(async (req, db) => {
  const values = applyDescriptionTitle(body(req, descriptionFields, ["workspace_id", "species_id"]));
  await validateDescription(db, values);
  return serializeDescription(await insert(db, "species_descriptions", { prepared_by_uid: req.user.uid, ...values }));
}, 201));
router.patch("/descriptions/:id", mutation(async (req, db) => {
  const values = applyDescriptionTitle(body(req, descriptionFields));
  const current = await find(db, "species_descriptions", req.params.id);
  const combined = { ...current, ...values };
  await validateDescription(db, combined);
  if (String(combined.species_id) !== String(current.species_id)) {
    await conflictIf(db, "SELECT id FROM species_descriptions WHERE derived_from_description_id = ? AND species_id <> ? LIMIT 1", [req.params.id, combined.species_id], "Other interpretations derive from this description for a different species");
  }
  if (String(combined.workspace_id) !== String(current.workspace_id)) {
    await conflictIf(db, `SELECT co.id FROM character_observations co WHERE co.description_id = ?
      AND NOT EXISTS (SELECT 1 FROM workspace_characters wc WHERE wc.workspace_id = ? AND wc.character_id = co.character_id) LIMIT 1`,
    [req.params.id, combined.workspace_id], "Destination workspace is missing observed characters");
  }
  return serializeDescription(await update(db, "species_descriptions", req.params.id, values));
}));

const numericBound = (value) => {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) > 999999.999999 || Number(value.toFixed(6)) !== value) fail(400, "Numeric bounds must fit DECIMAL(12,6)");
  return value;
};
async function observationContext(db, descriptionId, characterId, requireMembership) {
  // Acquire the workspace lock before description/character locks, matching
  // membership edits so removal cannot race with a new observation.
  const [description] = await rows(db, "SELECT workspace_id FROM species_descriptions WHERE id = ?", [descriptionId]);
  if (!description) fail(404, "Description not found");
  await find(db, "workspaces", description.workspace_id);
  const current = await find(db, "species_descriptions", descriptionId);
  const character = await find(db, "characters", characterId);
  if (requireMembership && !(await rows(db, "SELECT character_id FROM workspace_characters WHERE workspace_id = ? AND character_id = ? FOR UPDATE", [current.workspace_id, characterId])).length) fail(400, "Character is not part of the description's workspace");
  return character;
}
router.put("/descriptions/:id/observations/:characterId", mutation(async (req, db) => {
  const values = body(req, {
    state_ids: (value) => {
      if (!Array.isArray(value)) fail(400, "state_ids must be an array");
      return [...new Set(value.map(identifier))];
    },
    numeric_min: numericBound, numeric_max: numericBound, notes: text(65535),
    evidence_basis: choice(["unspecified", "specimen", "publication", "mixed", "taxonomic_judgment"]),
  });
  const character = await observationContext(db, req.params.id, req.params.characterId, true);
  if (character.data_type === "categorical") {
    if (!Object.hasOwn(values, "state_ids") || Object.hasOwn(values, "numeric_min") || Object.hasOwn(values, "numeric_max")) fail(400, "Categorical observations require state_ids and cannot contain numeric bounds");
    for (const stateId of values.state_ids) {
      const state = await find(db, "character_states", stateId);
      if (String(state.character_id) !== req.params.characterId) fail(400, "State does not belong to character");
    }
  } else {
    if (Object.hasOwn(values, "state_ids") || (!Object.hasOwn(values, "numeric_min") && !Object.hasOwn(values, "numeric_max"))) fail(400, "Numeric observations require numeric_min and/or numeric_max, without state_ids");
    if (values.numeric_min != null && values.numeric_max != null && values.numeric_min > values.numeric_max) fail(400, "numeric_min must be <= numeric_max");
  }
  const params = [req.params.id, req.params.characterId];
  const [existing] = await rows(db, "SELECT * FROM character_observations WHERE description_id = ? AND character_id = ? FOR UPDATE", params);
  const numericMin = values.numeric_min ?? null;
  const numericMax = values.numeric_max ?? null;
  const observationValues = { numeric_min: numericMin, numeric_max: numericMax,
    numeric_min_decimal_places: numericMin !== null && numericMin === Number(existing?.numeric_min) ? existing?.numeric_min_decimal_places ?? null : null,
    numeric_max_decimal_places: numericMax !== null && numericMax === Number(existing?.numeric_max) ? existing?.numeric_max_decimal_places ?? null : null,
    notes: values.notes ?? null,
    evidence_basis: values.evidence_basis ?? existing?.evidence_basis ?? "unspecified" };
  const observation = existing
    ? await update(db, "character_observations", existing.id, observationValues)
    : await insert(db, "character_observations", { description_id: req.params.id, character_id: req.params.characterId, ...observationValues });
  await db.query("DELETE FROM observation_states WHERE observation_id = ?", [observation.id]);
  for (const stateId of values.state_ids || []) {
    await db.query("INSERT INTO observation_states (observation_id, character_id, state_id) VALUES (?, ?, ?)", [observation.id, req.params.characterId, stateId]);
  }
  return { ...observation, numeric_min: observation.numeric_min == null ? null : Number(observation.numeric_min), numeric_max: observation.numeric_max == null ? null : Number(observation.numeric_max), state_ids: values.state_ids || [] };
}));
router.delete("/descriptions/:id/observations/:characterId", mutation(async (req, db) => {
  await observationContext(db, req.params.id, req.params.characterId, false);
  const result = await rows(db, "DELETE FROM character_observations WHERE description_id = ? AND character_id = ?", [req.params.id, req.params.characterId]);
  if (!result.affectedRows) fail(404, "Observation not found");
}, 204));

const nullableId = (value) => value === null ? null : identifier(value);
const boolean = (value) => {
  if (typeof value !== "boolean") fail(400, "Expected a JSON boolean");
  return value;
};
const idList = (value) => {
  if (!Array.isArray(value)) fail(400, "Expected an array of IDs");
  return [...new Set(value.map(identifier))];
};
const specimenFields = {
  reference_type: choice(["gbif", "local", "publication"]),
  gbif_occurrence_key: nullableId, publication_id: nullableId,
  institution_code: text(64), collection_code: text(64), catalog_number: text(128), specimen_label: text(255), notes: text(65535),
};
async function validatePublication(db, publicationId) {
  if (publicationId != null) await find(db, "publications", publicationId);
}
function specimenSearch(workspaceOnly) {
  return async (req, res, next) => {
    try {
      const q = req.query.q ?? "";
      if (typeof q !== "string" || q.length > 200) fail(400, "q must be text of at most 200 characters");
      const requestedWorkspace = req.params.workspaceId ?? req.query.workspace_id;
      const workspaceId = requestedWorkspace == null ? null : identifier(requestedWorkspace);
      if (workspaceId && !(await rows(pool, "SELECT id FROM workspaces WHERE id = ?", [workspaceId])).length) fail(404, "Workspace not found");
      const speciesId = workspaceOnly || req.query.species_id == null ? null : identifier(req.query.species_id);
      if (speciesId && !workspaceId) fail(400, "species_id filtering requires workspace_id");
      res.json(await searchSpecimens(pool, q.trim(), { workspaceId, speciesId, workspaceOnly }));
    } catch (error) {
      if (error.status) return res.status(error.status).json({ error: error.message });
      next(error);
    }
  };
}
// Global registry search includes reusable vouchers without an identification in the selected workspace.
router.get("/specimen-references/search", specimenSearch(false));
router.get("/workspaces/:workspaceId/specimens", specimenSearch(true));
router.get("/workspaces/:workspaceId/specimen-matrix", async (req, res, next) => {
  try {
    const speciesId = req.query.species_id == null ? null : identifier(req.query.species_id);
    const page = pageParameter(req.query.page, "page", 1, 4294967295);
    const pageSize = pageParameter(req.query.page_size, "page_size", 25, 100);
    const matrix = await specimenMatrix(pool, req.params.workspaceId, { speciesId, page, pageSize });
    if (!matrix) fail(404, "Workspace not found");
    res.json(matrix);
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  }
});

router.get("/workspaces/:workspaceId/character-library", read(async (req) => {
  const query = text(200)(req.query.q ?? "").trim();
  const filter = choice(["all", "available", "observed"])(req.query.filter ?? "all");
  const region = text(128)(req.query.region ?? null);
  const sourceWorkspaceId = req.query.source_workspace_id == null ? null : identifier(req.query.source_workspace_id);
  const page = pageParameter(req.query.page, "page", 1, 4294967295);
  const pageSize = pageParameter(req.query.page_size, "page_size", 20, 100);
  const result = await characterLibrary(pool, req.params.workspaceId, { query, filter, region, sourceWorkspaceId, page, pageSize });
  if (!result) fail(404, "Workspace not found");
  return result;
}));

function pageParameter(value, field, defaultValue, max) {
  if (value == null) return defaultValue;
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value) || Number(value) > max) {
    fail(400, `${field} must be an integer from 1 to ${max}`);
  }
  return Number(value);
}

router.get("/specimen-references/duplicates", async (req, res, next) => {
  try {
    const identity = normalizeSpecimenIdentity({
      catalog_number: text(128, false)(req.query.catalog_number),
      institution_code: req.query.institution_code == null ? null : text(64)(req.query.institution_code),
      collection_code: req.query.collection_code == null ? null : text(64)(req.query.collection_code),
    });
    // Narrow to catalog suffixes before comparing normalized identities, including
    // legacy rows with redundant prefixes. Apply the result limit after matching.
    const conditions = ["LOWER(TRIM(catalog_number)) LIKE LOWER(?) ESCAPE '!'"];
    const params = [`%${identity.catalog_number.replace(/[!%_]/g, "!$&")}`];
    for (const field of ["institution_code", "collection_code"]) {
      const value = identity[field];
      if (value) { conditions.push(`LOWER(TRIM(${field})) = LOWER(?)`); params.push(value); }
    }
    const specimens = await rows(pool, `SELECT * FROM specimen_references ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""} ORDER BY id`, params);
    const matches = specimens.filter((row) => normalizeSpecimenIdentity(row).catalog_number?.toLowerCase() === identity.catalog_number?.toLowerCase()).slice(0, 30);
    res.json(matches.map(serializeSpecimen));
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    next(error);
  }
});
// Identification is separate from voucher metadata. Serialize writes by locking
// the workspace, then the global specimen; membership and identification commit together.
async function identifySpecimen(db, workspaceId, specimenId, speciesId, notes, uid, resolvedSpecies) {
  await find(db, "workspaces", workspaceId);
  await find(db, "specimen_references", specimenId);
  if (resolvedSpecies) speciesId = (await reuseOrCreateSpecies(db, resolvedSpecies)).species.id;
  else await find(db, "species", speciesId);
  const params = [workspaceId, speciesId];
  if (!(await rows(db, "SELECT species_id FROM workspace_species WHERE workspace_id = ? AND species_id = ? FOR UPDATE", params)).length) {
    await db.query("INSERT INTO workspace_species (workspace_id, species_id) VALUES (?, ?)", params);
  }
  const key = [workspaceId, specimenId];
  const [existing] = await rows(db, "SELECT * FROM workspace_specimen_identifications WHERE workspace_id = ? AND specimen_reference_id = ? FOR UPDATE", key);
  if (existing) await db.query("UPDATE workspace_specimen_identifications SET species_id = ?, identified_by_uid = ?, notes = ?, updated_at = CURRENT_TIMESTAMP WHERE workspace_id = ? AND specimen_reference_id = ?", [speciesId, uid, notes === undefined ? existing.notes : notes, ...key]);
  else await db.query("INSERT INTO workspace_specimen_identifications (workspace_id, specimen_reference_id, species_id, identified_by_uid, notes) VALUES (?, ?, ?, ?, ?)", [...key, speciesId, uid, notes ?? null]);
  return (await withSpecimenSummary(db, [await find(db, "specimen_references", specimenId)], workspaceId, { includeExternal: false }))[0].workspace_identification;
}
router.get("/workspaces/:workspaceId/specimens/:specimenId/identification", async (req, res, next) => {
  try {
    if (!(await rows(pool, "SELECT id FROM workspaces WHERE id = ?", [req.params.workspaceId])).length || !(await rows(pool, "SELECT id FROM specimen_references WHERE id = ?", [req.params.specimenId])).length) fail(404, "Workspace or specimen not found");
    const [specimen] = await rows(pool, "SELECT * FROM specimen_references WHERE id = ?", [req.params.specimenId]);
    res.json((await withSpecimenSummary(pool, [specimen], req.params.workspaceId, { includeExternal: false }))[0].workspace_identification);
  } catch (error) { if (error.status) return res.status(error.status).json({ error: error.message }); next(error); }
});
router.get("/workspaces/:workspaceId/specimens/:specimenId/identification-suggestion", async (req, res, next) => {
  try {
    const { workspaceId, specimenId } = req.params;
    if (!(await rows(pool, "SELECT id FROM workspaces WHERE id = ?", [workspaceId])).length) fail(404, "Workspace not found");
    const [specimen] = await rows(pool, "SELECT id, gbif_occurrence_key FROM specimen_references WHERE id = ?", [specimenId]);
    if (!specimen) fail(404, "Specimen not found");
    res.json(await suggestSpecimenIdentification(pool, specimen, workspaceId));
  } catch (error) { if (error.status) return res.status(error.status).json({ error: error.message }); next(error); }
});
router.put("/workspaces/:workspaceId/specimens/:specimenId/identification", async (req, res, next) => {
  try {
    const values = body(req, { species_id: identifier, col_xr_taxon_key: text(64, false), notes: text(65535) });
    if (!!values.species_id === !!values.col_xr_taxon_key) fail(400, "Choose either species_id or col_xr_taxon_key");
    // Revalidate the exact accepted species before taking taxonomy database locks.
    const resolvedSpecies = values.col_xr_taxon_key ? await gbifTaxonomy.resolveSpecies(values.col_xr_taxon_key) : null;
    req.identification = { ...values, resolvedSpecies };
    next();
  } catch (error) { if (error.status) return res.status(error.status).json({ error: error.message }); next(error); }
}, mutation(async (req, db) => {
  const { species_id, notes, resolvedSpecies } = req.identification;
  return identifySpecimen(db, req.params.workspaceId, req.params.specimenId, species_id, notes, req.user.uid, resolvedSpecies);
}));

const creationFields = { ...specimenFields, workspace_id: identifier, species_id: identifier, identification_notes: text(65535) };
function checkAssignment(values) {
  if (values.species_id && !values.workspace_id) fail(400, "species_id requires workspace_id");
  if (values.identification_notes != null && !values.workspace_id) fail(400, "identification_notes requires workspace_id");
}
router.post("/specimen-references/import", async (req, res, next) => {
  try {
    const values = body(req, { ...creationFields, accept_gbif_identification: boolean }, ["gbif_occurrence_key"]);
    checkAssignment(values);
    if (values.workspace_id && !values.species_id && !values.accept_gbif_identification) fail(400, "Choose a workspace identification or omit workspace_id");
    if (values.accept_gbif_identification && (!values.workspace_id || values.species_id)) fail(400, "Accept a GBIF suggestion only with workspace_id and without species_id");
    if (values.workspace_id && !(await rows(pool, "SELECT id FROM workspaces WHERE id = ?", [values.workspace_id])).length) fail(404, "Workspace not found");
    if (values.species_id && !(await rows(pool, "SELECT id FROM species WHERE id = ?", [values.species_id])).length) fail(404, "species record not found");
    const [existing] = await rows(pool, "SELECT * FROM specimen_references WHERE gbif_occurrence_key = ?", [values.gbif_occurrence_key]);
    const candidate = !existing || values.accept_gbif_identification ? await gbifSpecimens.resolveOccurrence(values.gbif_occurrence_key) : null;
    if (values.accept_gbif_identification) {
      const species = await resolveGbifIdentification(pool, candidate);
      if (!species) fail(409, "No unambiguous accepted GBIF/COL species suggestion; select a global species");
      if (species.id) values.species_id = species.id;
      else req.resolvedSpecies = species;
    }
    if (values.workspace_id && !values.species_id && !req.resolvedSpecies) fail(400, "Choose a workspace identification or omit workspace_id");
    req.importValues = values; req.importCandidate = candidate;
    next();
  } catch (error) { if (error.status) return res.status(error.status).json({ error: error.message }); next(error); }
}, mutation(async (req, db) => {
  const { workspace_id, species_id, identification_notes, accept_gbif_identification, ...voucher } = req.importValues;
  if (workspace_id) await find(db, "workspaces", workspace_id);
  const speciesId = req.resolvedSpecies ? (await reuseOrCreateSpecies(db, req.resolvedSpecies)).species.id : species_id;
  const matches = () => rows(db, "SELECT * FROM specimen_references WHERE gbif_occurrence_key = ? FOR UPDATE", [voucher.gbif_occurrence_key]);
  let found = await matches(), created = false;
  if (!found.length) {
    const candidate = req.importCandidate;
    if (!candidate) fail(409, "The specimen changed during import; please retry");
    const sourceIdentity = normalizeSpecimenIdentity(candidate);
    const supplied = normalizeSpecimenIdentity({ ...sourceIdentity, ...voucher });
    for (const field of Object.keys(sourceIdentity)) if (Object.hasOwn(voucher, field) && supplied[field] !== sourceIdentity[field]) fail(409, "GBIF source identity metadata is read-only in Phorid.net");
    const metadata = body({ body: { ...voucher, reference_type: "gbif", ...sourceIdentity } }, specimenFields);
    try { found = [await insert(db, "specimen_references", metadata)]; created = true; }
    catch (error) { if (error.code !== "ER_DUP_ENTRY") throw error; found = await matches(); if (!found.length) throw error; }
  }
  if (workspace_id) await identifySpecimen(db, workspace_id, found[0].id, speciesId, identification_notes, req.user.uid);
  return { specimen: (await withSpecimenSummary(db, found, workspace_id, { includeExternal: false }))[0], created };
}));
router.post("/specimen-references", mutation(async (req, db) => {
  const { workspace_id, species_id, identification_notes, ...values } = body(req, creationFields, ["reference_type"]);
  checkAssignment({ workspace_id, species_id, identification_notes });
  if (workspace_id) { await find(db, "workspaces", workspace_id); if (!species_id) fail(400, "species_id is required for workspace identification"); }
  Object.assign(values, normalizeSpecimenIdentity(values));
  await validatePublication(db, values.publication_id);
  const specimen = await insert(db, "specimen_references", values);
  if (workspace_id) await identifySpecimen(db, workspace_id, specimen.id, species_id, identification_notes, req.user.uid);
  return (await withSpecimenSummary(db, [specimen], workspace_id, { includeExternal: false }))[0];
}, 201));
router.get("/specimen-references/:id/external-taxonomy", async (req, res, next) => {
  try {
    const [specimen] = await rows(pool, "SELECT * FROM specimen_references WHERE id = ?", [req.params.id]);
    if (!specimen) fail(404, "Specimen not found");
    const source = req.query.source || "cache";
    if (!["cache", "live_gbif"].includes(source)) fail(400, "Invalid taxonomy source");
    const results = specimen.gbif_occurrence_key ? await (source === "cache" ? gbifSpecimens.searchCache : gbifSpecimens.searchLive)(String(specimen.gbif_occurrence_key), { exact: true }) : [];
    res.json({ source, taxonomy: results[0] || null });
  } catch (error) { if (error.status) return res.status(error.status).json({ error: error.message }); next(error); }
});
router.get("/specimen-references/:id", async (req, res, next) => {
  try {
    const [specimen] = await rows(pool, `SELECT sr.*, (SELECT COUNT(*) FROM specimen_observations so WHERE so.specimen_reference_id = sr.id) AS observation_count
      FROM specimen_references sr WHERE sr.id = ?`, [req.params.id]);
    if (!specimen) return res.status(404).json({ error: "Specimen reference not found" });
    const workspaceId = req.query.workspace_id == null ? null : identifier(req.query.workspace_id);
    if (workspaceId && !(await rows(pool, "SELECT id FROM workspaces WHERE id = ?", [workspaceId])).length) return res.status(404).json({ error: "Workspace not found" });
    res.json((await withSpecimenSummary(pool, [specimen], workspaceId))[0]);
  } catch (error) { if (error.status) return res.status(error.status).json({ error: error.message }); next(error); }
});
router.patch("/specimen-references/:id", mutation(async (req, db) => {
  const values = body(req, specimenFields);
  const existing = await find(db, "specimen_references", req.params.id);
  if (existing.reference_type === "gbif" && ["gbif_occurrence_key", "institution_code", "collection_code", "catalog_number"].some((field) => Object.hasOwn(values, field))) {
    fail(409, "GBIF source identity metadata is read-only in Phorid.net");
  }
  if (Object.hasOwn(values, "reference_type") && values.reference_type !== existing.reference_type &&
      (existing.reference_type === "gbif" || values.reference_type === "gbif")) {
    fail(409, "GBIF source identity cannot be changed by switching reference type");
  }
  if (["institution_code", "collection_code", "catalog_number"].some((field) => Object.hasOwn(values, field))) Object.assign(values, normalizeSpecimenIdentity({ ...existing, ...values }));
  await validatePublication(db, values.publication_id);
  return serializeSpecimen(await update(db, "specimen_references", req.params.id, values));
}));
router.delete("/specimen-references/:id", mutation(async (req, db) => {
  await find(db, "specimen_references", req.params.id);
  await conflictIf(db, "SELECT media_asset_id FROM specimen_media WHERE specimen_reference_id = ? LIMIT 1", [req.params.id], "Cannot delete a specimen with media associations");
  const assertions = await rows(db, "SELECT observed_by_uid FROM specimen_observations WHERE specimen_reference_id = ? FOR UPDATE", [req.params.id]);
  if (assertions.some((assertion) => assertion.observed_by_uid !== req.user.uid)) {
    fail(409, "Cannot delete a specimen with observations recorded by another researcher or with unknown attribution");
  }
  await db.query("DELETE FROM specimen_references WHERE id = ?", [req.params.id]);
}, 204, "Cannot delete specimen reference: it is linked to a description"));

const specimenLinkFields = { reported_material_examined: boolean, directly_examined: boolean, notes: text(65535) };
async function specimenLink(db, descriptionId, specimenId) {
  await find(db, "species_descriptions", descriptionId);
  const [link] = await rows(db, "SELECT * FROM description_specimens WHERE description_id = ? AND specimen_reference_id = ? FOR UPDATE", [descriptionId, specimenId]);
  if (!link) fail(404, "Description specimen association not found");
  return link;
}
function serializeSpecimenLink(link) {
  return { ...serialize(link), reported_material_examined: Boolean(link.reported_material_examined), directly_examined: Boolean(link.directly_examined) };
}
router.post("/descriptions/:id/specimens", mutation(async (req, db) => {
  const values = body(req, { specimen_reference_id: identifier, ...specimenLinkFields }, ["specimen_reference_id"]);
  await find(db, "species_descriptions", req.params.id);
  await find(db, "specimen_references", values.specimen_reference_id);
  await db.query(`INSERT INTO description_specimens
    (description_id, specimen_reference_id, reported_material_examined, directly_examined, notes) VALUES (?, ?, ?, ?, ?)`,
  [req.params.id, values.specimen_reference_id, values.reported_material_examined ?? false, values.directly_examined ?? false, values.notes ?? null]);
  return serializeSpecimenLink(await specimenLink(db, req.params.id, values.specimen_reference_id));
}, 201));
router.patch("/descriptions/:id/specimens/:specimenId", mutation(async (req, db) => {
  const values = body(req, specimenLinkFields);
  await specimenLink(db, req.params.id, req.params.specimenId);
  await db.query(`UPDATE description_specimens SET ${Object.keys(values).map((key) => `${key} = ?`).join(", ")}
    WHERE description_id = ? AND specimen_reference_id = ?`, [...Object.values(values), req.params.id, req.params.specimenId]);
  return serializeSpecimenLink(await specimenLink(db, req.params.id, req.params.specimenId));
}));
router.delete("/descriptions/:id/specimens/:specimenId", mutation(async (req, db) => {
  await specimenLink(db, req.params.id, req.params.specimenId);
  await db.query("DELETE FROM description_specimens WHERE description_id = ? AND specimen_reference_id = ?", [req.params.id, req.params.specimenId]);
}, 204));
router.post("/descriptions/:id/specimens/:specimenId/publications", mutation(async (req, db) => {
  const values = body(req, { publication_id: identifier }, ["publication_id"]);
  await specimenLink(db, req.params.id, req.params.specimenId);
  await find(db, "publications", values.publication_id);
  await db.query("INSERT INTO description_specimen_publications (description_id, specimen_reference_id, publication_id) VALUES (?, ?, ?)",
    [req.params.id, req.params.specimenId, values.publication_id]);
  return { description_id: req.params.id, specimen_reference_id: req.params.specimenId, ...values };
}, 201));
router.delete("/descriptions/:id/specimens/:specimenId/publications/:publicationId", mutation(async (req, db) => {
  await specimenLink(db, req.params.id, req.params.specimenId);
  const result = await rows(db, "DELETE FROM description_specimen_publications WHERE description_id = ? AND specimen_reference_id = ? AND publication_id = ?", [req.params.id, req.params.specimenId, req.params.publicationId]);
  if (!result.affectedRows) fail(404, "Material-examined publication association not found");
}, 204));

// Explicit description-publication membership makes publication-evidence
// prerequisites manageable without silently creating associations.
router.post("/descriptions/:id/publications", mutation(async (req, db) => {
  const values = body(req, { publication_id: identifier, notes: text(65535) }, ["publication_id"]);
  await find(db, "species_descriptions", req.params.id);
  await find(db, "publications", values.publication_id);
  await db.query("INSERT INTO description_publications (description_id, publication_id, notes) VALUES (?, ?, ?)", [req.params.id, values.publication_id, values.notes ?? null]);
  return { description_id: req.params.id, ...values };
}, 201));
router.delete("/descriptions/:id/publications/:publicationId", mutation(async (req, db) => {
  await find(db, "species_descriptions", req.params.id);
  await conflictIf(db, `SELECT cop.character_observation_id FROM character_observation_publications cop
    JOIN character_observations co ON co.id = cop.character_observation_id
    WHERE co.description_id = ? AND cop.publication_id = ? LIMIT 1`, [req.params.id, req.params.publicationId], "Publication is used as synthesized observation evidence");
  const result = await rows(db, "DELETE FROM description_publications WHERE description_id = ? AND publication_id = ?", [req.params.id, req.params.publicationId]);
  if (!result.affectedRows) fail(404, "Description publication association not found");
}, 204));

const specimenBounds = ["numeric_min", "numeric_max"];
function specimenBound(value) {
  if (typeof value === "string") {
    const parsed = parseSpecimenBound(value);
    if (!parsed) fail(400, "Numeric bounds must fit DECIMAL(12,6)");
    return parsed;
  }
  const numeric = numericBound(value);
  return { value: numeric === null ? null : numeric.toFixed(6), decimalPlaces: null };
}
function storeSpecimenBounds(values, current = {}) {
  for (const field of specimenBounds) {
    if (!Object.hasOwn(values, field)) continue;
    const { value, decimalPlaces } = values[field];
    const metadata = `${field}_decimal_places`;
    values[field] = value;
    // An older numeric client may echo the same bound without knowing its scale.
    values[metadata] = value !== null && value === current[field] ? decimalPlaces ?? current[metadata] : decimalPlaces;
  }
}

const specimenObservationFields = {
  state_ids: idList, numeric_min: specimenBound, numeric_max: specimenBound,
  observation_basis: choice(["direct_exam", "publication", "other"]),
  observed_by_uid: text(128), attribution_text: text(255), source_publication_id: nullableId, notes: text(65535),
};
async function validateObservationValues(db, character, values, requireValues) {
  const states = Object.hasOwn(values, "state_ids");
  const numeric = Object.hasOwn(values, "numeric_min") || Object.hasOwn(values, "numeric_max");
  if (character.data_type === "categorical") {
    if (numeric || (requireValues && !states)) fail(400, "Categorical observations require state_ids and cannot contain numeric bounds");
    for (const stateId of values.state_ids || []) {
      const state = await find(db, "character_states", stateId);
      if (String(state.character_id) !== String(character.id)) fail(400, "State does not belong to character");
    }
  } else {
    if (states || (requireValues && !numeric)) fail(400, "Numeric observations require numeric bounds and cannot contain state_ids");
    const { numeric_min: min, numeric_max: max } = values;
    if (min != null && max != null && parseSpecimenBound(min).millionths > parseSpecimenBound(max).millionths) {
      fail(400, "numeric_min must be <= numeric_max");
    }
  }
}
async function replaceSpecimenStates(db, observation, stateIds) {
  await db.query("DELETE FROM specimen_observation_states WHERE specimen_observation_id = ?", [observation.id]);
  for (const stateId of stateIds) {
    await db.query("INSERT INTO specimen_observation_states (specimen_observation_id, character_id, state_id) VALUES (?, ?, ?)", [observation.id, observation.character_id, stateId]);
  }
}
function validateObservationSource({ observation_basis, attribution_text }) {
  if (observation_basis === "other" && !attribution_text?.trim()) fail(400, "Enter a source attribution for an Other observation");
}
function requireObservationRecorder(observation, uid) {
  if (!observation.observed_by_uid || observation.observed_by_uid !== uid) {
    fail(403, "Only the researcher who recorded this observation can change it");
  }
}
async function requireUnlinkedObservation(db, id, message = "This observation supports a species description. Add an independent observation to record a correction.") {
  // Evidence attachment also locks the assertion before writing its links.
  await conflictIf(db, `SELECT specimen_observation_id FROM character_observation_specimen_evidence
    WHERE specimen_observation_id = ? LIMIT 1 FOR UPDATE`, [id], message);
}
router.post("/specimen-references/:specimenId/observations", mutation(async (req, db) => {
  const { state_ids, observed_by_uid, ...values } = body(req, { character_id: identifier, ...specimenObservationFields }, ["character_id"]);
  if (observed_by_uid != null && observed_by_uid !== req.user.uid) fail(403, "You can only record an observation under your own authenticated UID");
  validateObservationSource(values);
  await find(db, "specimen_references", req.params.specimenId);
  const character = await find(db, "characters", values.character_id);
  storeSpecimenBounds(values);
  await validateObservationValues(db, character, { ...values, ...(state_ids !== undefined ? { state_ids } : {}) }, true);
  await validatePublication(db, values.source_publication_id);
  values.observed_by_uid = values.observation_basis === "publication" ? observed_by_uid ?? null : req.user.uid;
  const observation = await insert(db, "specimen_observations", { ...values, specimen_reference_id: req.params.specimenId });
  if (state_ids !== undefined) await replaceSpecimenStates(db, observation, state_ids);
  return (await specimenObservations(db, [observation.id]))[0];
}, 201));
router.patch("/specimen-observations/:id", mutation(async (req, db) => {
  const { state_ids, observed_by_uid, ...values } = body(req, specimenObservationFields);
  const existing = await find(db, "specimen_observations", req.params.id);
  requireObservationRecorder(existing, req.user.uid);
  if (observed_by_uid !== undefined && observed_by_uid !== existing.observed_by_uid) fail(403, "The observation recorder is immutable");
  const character = await find(db, "characters", existing.character_id);
  const current = serialize(existing);
  for (const field of specimenBounds) {
    current[field] = existing[field] == null ? null : parseSpecimenBound(String(existing[field])).value;
  }
  storeSpecimenBounds(values, current);
  if (values.observation_basis === "direct_exam" && current.observation_basis !== "direct_exam") values.source_publication_id = null;
  validateObservationSource({ ...current, ...values });
  await validateObservationValues(db, character, {
    ...(character.data_type === "numeric_range" ? { numeric_min: current.numeric_min, numeric_max: current.numeric_max } : {}),
    ...values, ...(state_ids !== undefined ? { state_ids } : {}),
  }, false);
  await validatePublication(db, values.source_publication_id);
  const changes = Object.fromEntries(Object.entries(values).filter(([field, value]) => value !== current[field]));
  let statesChanged = false;
  if (state_ids !== undefined) {
    const links = await rows(db, "SELECT state_id FROM specimen_observation_states WHERE specimen_observation_id = ?", [existing.id]);
    const currentStates = new Set(links.map(({ state_id }) => String(state_id)));
    statesChanged = state_ids.length !== currentStates.size || state_ids.some((id) => !currentStates.has(id));
  }
  if (Object.keys(changes).length || statesChanged) {
    await requireUnlinkedObservation(db, existing.id);
    if (Object.keys(changes).length) await update(db, "specimen_observations", req.params.id, changes);
    if (statesChanged) {
      await replaceSpecimenStates(db, existing, state_ids);
      await db.query("UPDATE specimen_observations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", [existing.id]);
    }
  }
  return (await specimenObservations(db, [req.params.id]))[0];
}));
router.delete("/specimen-observations/:id", mutation(async (req, db) => {
  const observation = await find(db, "specimen_observations", req.params.id);
  requireObservationRecorder(observation, req.user.uid);
  await requireUnlinkedObservation(db, observation.id, "This observation supports a species description and cannot be deleted.");
  await db.query("DELETE FROM specimen_observations WHERE id = ?", [req.params.id]);
}, 204));

async function synthesis(db, descriptionId, characterId) {
  await find(db, "species_descriptions", descriptionId);
  const [observation] = await rows(db, "SELECT * FROM character_observations WHERE description_id = ? AND character_id = ? FOR UPDATE", [descriptionId, characterId]);
  if (!observation) fail(404, "Description-level character observation not found");
  return observation;
}
router.put("/descriptions/:descriptionId/observations/:characterId/specimen-evidence", mutation(async (req, db) => {
  const values = body(req, { specimen_observation_ids: idList }, ["specimen_observation_ids"]);
  const observation = await synthesis(db, req.params.descriptionId, req.params.characterId);
  const evidence = [];
  for (const observationId of values.specimen_observation_ids) {
    const assertion = await find(db, "specimen_observations", observationId);
    if (String(assertion.character_id) !== req.params.characterId) fail(400, "Specimen observation concerns a different character");
    const [link] = await rows(db, "SELECT specimen_reference_id FROM description_specimens WHERE description_id = ? AND specimen_reference_id = ? FOR UPDATE", [req.params.descriptionId, assertion.specimen_reference_id]);
    if (!link) fail(400, "Specimen is not associated with this description");
    evidence.push(assertion);
  }
  await db.query("DELETE FROM character_observation_specimen_evidence WHERE character_observation_id = ?", [observation.id]);
  for (const assertion of evidence) {
    await db.query(`INSERT INTO character_observation_specimen_evidence
      (character_observation_id, description_id, specimen_reference_id, specimen_observation_id, character_id) VALUES (?, ?, ?, ?, ?)`,
    [observation.id, req.params.descriptionId, assertion.specimen_reference_id, assertion.id, req.params.characterId]);
  }
  return { character_observation_id: String(observation.id), ...values };
}));
router.put("/descriptions/:descriptionId/observations/:characterId/publication-evidence", mutation(async (req, db) => {
  const values = body(req, { publication_ids: idList }, ["publication_ids"]);
  const observation = await synthesis(db, req.params.descriptionId, req.params.characterId);
  for (const publicationId of values.publication_ids) {
    await find(db, "publications", publicationId);
    const [link] = await rows(db, "SELECT publication_id FROM description_publications WHERE description_id = ? AND publication_id = ? FOR UPDATE", [req.params.descriptionId, publicationId]);
    if (!link) fail(400, "Publication must already be associated with this description");
  }
  await db.query("DELETE FROM character_observation_publications WHERE character_observation_id = ?", [observation.id]);
  for (const publicationId of values.publication_ids) {
    await db.query("INSERT INTO character_observation_publications (character_observation_id, publication_id) VALUES (?, ?)", [observation.id, publicationId]);
  }
  return { character_observation_id: String(observation.id), ...values };
}));

function distinctIds(value) {
  const ids = idList(value);
  if (ids.length !== value.length) fail(400, "Selections must not contain duplicate IDs");
  return ids;
}

const synthesisSelection = {
  specimen_reference_ids: distinctIds,
  character_ids: distinctIds,
  evidence: (entries) => {
    if (!Array.isArray(entries)) fail(400, "evidence must be an array of choices");
    const fields = { specimen_reference_id: identifier, character_id: identifier, specimen_observation_id: nullableId };
    return entries.map((entry) => body({ body: entry }, fields, Object.keys(fields)));
  },
};
const synthesisMetadata = {
  interpretation_label: descriptionFields.interpretation_label, title: descriptionFields.title, sex_scope: descriptionFields.sex_scope,
  interpretation_type: descriptionFields.interpretation_type, attribution_text: descriptionFields.attribution_text,
  diagnosis: descriptionFields.diagnosis, remarks: descriptionFields.remarks,
};
const selectionFields = ["specimen_reference_ids", "character_ids"];
const speciesSynthesisPath = "/workspaces/:workspaceId/species/:speciesId";

function read(handler) {
  return async (req, res, next) => {
    try { res.json(await handler(req)); }
    catch (error) { if (error.status) return res.status(error.status).json({ error: error.message }); next(error); }
  };
}

router.get(`${speciesSynthesisPath}/synthesis-candidates`, read(async (req) =>
  synthesisCandidates(pool, req.params.workspaceId, req.params.speciesId)));

router.post(`${speciesSynthesisPath}/synthesis-preview`, read(async (req) => {
  const selection = body(req, synthesisSelection, selectionFields);
  const candidates = await synthesisCandidates(pool, req.params.workspaceId, req.params.speciesId, selection);
  return calculateSynthesis(candidates, selection);
}));

router.get("/workspaces/:workspaceId/descriptions", read(async (req) => {
  const workspaceId = req.params.workspaceId;
  const speciesId = req.query.species_id == null ? null : identifier(req.query.species_id);
  if (!(await rows(pool, "SELECT id FROM workspaces WHERE id = CAST(? AS UNSIGNED)", [workspaceId])).length) fail(404, "Workspace not found");
  const filter = speciesId ? "AND d.species_id = CAST(? AS UNSIGNED)" : "";
  return (await rows(pool, `SELECT d.*,
    (SELECT COUNT(*) FROM description_specimens ds WHERE ds.description_id = d.id) AS specimens_examined_count,
    (SELECT COUNT(*) FROM character_observations co WHERE co.description_id = d.id AND
      (co.numeric_min IS NOT NULL OR co.numeric_max IS NOT NULL OR
        EXISTS (SELECT 1 FROM observation_states os WHERE os.observation_id = co.id))) AS scored_characters_count
    FROM species_descriptions d WHERE d.workspace_id = CAST(? AS UNSIGNED)
    ${filter} ORDER BY d.id`, speciesId ? [workspaceId, speciesId] : [workspaceId])).map((row) => ({
    ...serializeDescription(row),
    specimens_examined_count: Number(row.specimens_examined_count),
    scored_characters_count: Number(row.scored_characters_count),
  }));
}));

async function replaceSynthesisMaterial(db, descriptionId, selectedIds) {
  const current = new Set((await rows(db, `SELECT specimen_reference_id FROM description_specimens
    WHERE description_id = CAST(? AS UNSIGNED) FOR UPDATE`, [descriptionId])).map(({ specimen_reference_id }) => String(specimen_reference_id)));
  const selected = new Set(selectedIds);
  for (const specimenId of current) {
    if (!selected.has(specimenId)) await db.query(`DELETE FROM description_specimens
      WHERE description_id = CAST(? AS UNSIGNED) AND specimen_reference_id = CAST(? AS UNSIGNED)`, [descriptionId, specimenId]);
  }
  for (const specimenId of selected) {
    if (!current.has(specimenId)) await db.query("INSERT INTO description_specimens (description_id, specimen_reference_id) VALUES (?, ?)", [descriptionId, specimenId]);
  }
}

async function replaceSynthesisObservations(db, descriptionId, characters) {
  const existing = await rows(db, `SELECT * FROM character_observations
    WHERE description_id = CAST(? AS UNSIGNED) FOR UPDATE`, [descriptionId]);
  const currentByCharacter = new Map(existing.map((row) => [String(row.character_id), row]));
  const selected = new Set(characters.map(({ character }) => character.id));
  for (const row of existing) {
    if (!selected.has(String(row.character_id))) await db.query("DELETE FROM character_observations WHERE id = CAST(? AS UNSIGNED)", [row.id]);
  }
  for (const score of characters) {
    const characterId = score.character.id;
    const current = currentByCharacter.get(characterId);
    const publicationEvidence = current && (await rows(db, `SELECT publication_id FROM character_observation_publications
      WHERE character_observation_id = CAST(? AS UNSIGNED) LIMIT 1 FOR UPDATE`, [current.id])).length > 0;
    const specimenEvidence = score.evidence.length > 0;
    const values = {
      numeric_min: score.numeric_min?.toFixed(6) ?? null,
      numeric_max: score.numeric_max?.toFixed(6) ?? null,
      numeric_min_decimal_places: score.numeric_min_decimal_places ?? null,
      numeric_max_decimal_places: score.numeric_max_decimal_places ?? null,
      evidence_basis: publicationEvidence ? (specimenEvidence ? "mixed" : "publication") : specimenEvidence ? "specimen" : "unspecified",
    };
    const observation = current ? await update(db, "character_observations", current.id, values)
      : await insert(db, "character_observations", { description_id: descriptionId, character_id: characterId, ...values });
    await db.query("DELETE FROM observation_states WHERE observation_id = CAST(? AS UNSIGNED)", [observation.id]);
    for (const stateId of score.state_ids || []) {
      await db.query("INSERT INTO observation_states (observation_id, character_id, state_id) VALUES (?, ?, ?)", [observation.id, characterId, stateId]);
    }
    const oldEvidence = await rows(db, `SELECT specimen_observation_id FROM character_observation_specimen_evidence
      WHERE character_observation_id = CAST(? AS UNSIGNED) FOR UPDATE`, [observation.id]);
    const retained = new Set(oldEvidence.map(({ specimen_observation_id }) => String(specimen_observation_id)));
    const chosen = new Set(score.evidence.map(({ specimen_observation_id }) => specimen_observation_id));
    for (const id of retained) {
      if (!chosen.has(id)) await db.query(`DELETE FROM character_observation_specimen_evidence
        WHERE character_observation_id = CAST(? AS UNSIGNED) AND specimen_observation_id = CAST(? AS UNSIGNED)`, [observation.id, id]);
    }
    for (const { specimen_observation_id, specimen_reference_id } of score.evidence) {
      if (!retained.has(specimen_observation_id)) await db.query(`INSERT INTO character_observation_specimen_evidence
        (character_observation_id, description_id, specimen_reference_id, specimen_observation_id, character_id) VALUES (?, ?, ?, ?, ?)`,
      [observation.id, descriptionId, specimen_reference_id, specimen_observation_id, characterId]);
    }
  }
}

async function saveSpecimenSynthesis(req, db) {
  const { workspaceId, speciesId, descriptionId } = req.params;
  const { specimen_reference_ids, character_ids, evidence, ...metadata } = body(req,
    { ...synthesisSelection, ...synthesisMetadata }, selectionFields);
  const selection = { specimen_reference_ids, character_ids, evidence };
  if (descriptionId) await find(db, "workspaces", workspaceId);
  const current = descriptionId ? await find(db, "species_descriptions", descriptionId) : null;
  if (current && (String(current.workspace_id) !== workspaceId || String(current.species_id) !== speciesId)) {
    fail(404, "Description is not part of this workspace and species");
  }
  const candidates = await synthesisCandidates(db, workspaceId, speciesId, selection, true);
  const preview = calculateSynthesis(candidates, selection);
  if (preview.unresolved_competing_assertions.length) fail(409, "Resolve competing specimen assertions before saving");
  if (preview.invalid_numeric_ranges.length) fail(409, "Resolve crossed numeric endpoints before saving");

  const chosen = new Set(preview.characters.flatMap((score) => score.evidence.map(({ specimen_observation_id }) => specimen_observation_id)));
  const publishedEvidence = candidates.observations.some((assertion) => chosen.has(assertion.id) && assertion.observation_basis === "publication");
  const existingPublications = current && (await rows(db, `SELECT publication_id FROM description_publications
    WHERE description_id = CAST(? AS UNSIGNED) LIMIT 1 FOR UPDATE`, [descriptionId])).length > 0;
  const values = { ...applyDescriptionTitle(metadata), prepared_by_uid: req.user.uid,
    basis: publishedEvidence || existingPublications || ["publication", "mixed"].includes(current?.basis) ? "mixed" : "new_observations" };
  const description = current ? await update(db, "species_descriptions", descriptionId, values)
    : await insert(db, "species_descriptions", { workspace_id: workspaceId, species_id: speciesId, interpretation_type: "synthesis", ...values });
  await replaceSynthesisMaterial(db, description.id, specimen_reference_ids);
  await replaceSynthesisObservations(db, description.id, preview.characters);
  return { description: serializeDescription(description), synthesis: { ...preview, status: "saved" } };
}

router.post(`${speciesSynthesisPath}/descriptions`, mutation(saveSpecimenSynthesis, 201));
router.put(`${speciesSynthesisPath}/descriptions/:descriptionId/synthesis`, mutation(saveSpecimenSynthesis));

router.post("/descriptions/:id/duplicate", mutation(async (req, db) => {
  const sourceId = req.params.id;
  const optionalBody = req.body == null || (req.body && !Array.isArray(req.body) && typeof req.body === "object" && Object.keys(req.body).length === 0);
  const metadata = optionalBody ? {} : applyDescriptionTitle(body(req, {
    interpretation_label: descriptionFields.interpretation_label, title: descriptionFields.title,
  }));
  const { id, created_at, updated_at, ...source } = await find(db, "species_descriptions", sourceId);
  const copy = await insert(db, "species_descriptions", { ...source, ...metadata, derived_from_description_id: id, prepared_by_uid: req.user.uid });
  for (const [table, columns] of [
    ["description_specimens", "specimen_reference_id, reported_material_examined, directly_examined, notes, created_at"],
    ["description_publications", "publication_id, notes, created_at"],
    ["description_specimen_publications", "specimen_reference_id, publication_id, notes, created_at"],
    ["character_observations", "character_id, numeric_min, numeric_max, numeric_min_decimal_places, numeric_max_decimal_places, evidence_basis, notes"],
  ]) {
    await db.query(`INSERT INTO ${table} (description_id, ${columns})
      SELECT ?, ${columns} FROM ${table} WHERE description_id = CAST(? AS UNSIGNED)`, [copy.id, sourceId]);
  }
  for (const [table, linkKey, columns, selected] of [
    ["observation_states", "observation_id", "character_id, state_id, created_at", "l.character_id, l.state_id, l.created_at"],
    ["character_observation_publications", "character_observation_id", "publication_id, notes, created_at", "l.publication_id, l.notes, l.created_at"],
    ["character_observation_specimen_evidence", "character_observation_id", "description_id, specimen_reference_id, specimen_observation_id, character_id, notes, created_at", "dest.description_id, l.specimen_reference_id, l.specimen_observation_id, l.character_id, l.notes, l.created_at"],
  ]) {
    await db.query(`INSERT INTO ${table} (${linkKey}, ${columns})
      SELECT dest.id, ${selected} FROM ${table} l
      JOIN character_observations src ON src.id = l.${linkKey}
      JOIN character_observations dest ON dest.character_id = src.character_id AND dest.description_id = CAST(? AS UNSIGNED)
      WHERE src.description_id = CAST(? AS UNSIGNED)`, [copy.id, sourceId]);
  }
  return serializeDescription(copy);
}, 201));

module.exports = router;
