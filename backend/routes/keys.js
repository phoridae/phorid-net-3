const express = require("express");
const pool = require("../dbTaxonomy");
const requireAdmin = require("../middleware/requireAdmin");
const { descriptionOptions, sourcePublications, previewSelection, placeholders } = require("../services/taxonomyKeyDrafts");

const router = express.Router();
router.use(requireAdmin);

const id = (value) => value == null ? null : String(value);
const validId = (value) =>
  (typeof value === "string" || Number.isSafeInteger(value)) &&
  /^[1-9]\d{0,19}$/.test(String(value)) &&
  BigInt(value) <= 18446744073709551615n;

function serializeKey(row) {
  return { ...row, id: id(row.id), source_publication_id: id(row.source_publication_id) };
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function handle(handler, status = 200) {
  return async (req, res, next) => {
    try {
      const result = await handler(req);
      if (status === 204) return res.status(status).end();
      res.status(status).json(result);
    } catch (error) {
      if (error.status) return res.status(error.status).json({ error: error.message });
      if (["ER_DUP_ENTRY", "ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT", "ER_ROW_IS_REFERENCED_2",
        "ER_NO_REFERENCED_ROW_2", "ER_ROW_IS_REFERENCED", "ER_NO_REFERENCED_ROW"].includes(error.code)) {
        return res.status(409).json({ error: "The draft conflicts with a related record or concurrent edit. Please retry." });
      }
      next(error);
    }
  };
}

async function transaction(work) {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const result = await work(db);
    await db.commit();
    return result;
  } catch (error) {
    try { await db.rollback(); }
    catch (rollbackError) { console.error("Identification key rollback failed:", rollbackError); }
    throw error;
  } finally {
    db.release();
  }
}

function fields(body, allowed) {
  if (!body || typeof body !== "object" || Array.isArray(body)) fail(400, "A JSON object is required");
  const unknown = Object.keys(body).find((field) => !allowed.includes(field));
  if (unknown) fail(400, `Unsupported field: ${unknown}`);
}

function text(value, field, max, required = false) {
  if (value == null && !required) return null;
  if (typeof value !== "string" || [...value].length > max || Buffer.byteLength(value, "utf8") > 65535 ||
      (required && !value.trim())) fail(400, `${field} must be text of at most ${max} characters${required ? " and is required" : ""}`);
  return value.trim() || null;
}

function selection(body) {
  const selected = {};
  for (const field of ["description_ids", "character_ids"]) {
    const values = body[field];
    if (!Array.isArray(values) || !values.every(validId)) fail(400, `${field} must be an array of IDs`);
    const ids = values.map(id);
    if (new Set(ids).size !== ids.length) fail(400, `${field} must contain unique IDs`);
    selected[field] = ids;
  }
  return selected;
}

function validateDescriptions(rows, requested) {
  if (rows.length !== requested.length) fail(400, "A selected description no longer exists");
  if (new Set(rows.map(({ species_id }) => id(species_id))).size !== rows.length) {
    fail(400, "Choose only one description for each species");
  }
}

async function findDraft(db, keyId, lock = false) {
  const [[key]] = await db.query(`SELECT * FROM identification_keys WHERE id = ?${lock ? " FOR UPDATE" : ""}`, [keyId]);
  if (!key) fail(404, "Key not found");
  if (key.status !== "draft") fail(409, "Only draft keys can be edited or deleted");
  return key;
}

async function saveDraft(req) {
  const body = req.body;
  fields(body, ["name", "description", "origin", "source_publication_id", "author_credit", "description_ids", "character_ids"]);
  const { description_ids, character_ids } = selection(body);
  const name = text(body.name, "name", 255, true);
  const description = text(body.description, "description", 65535);
  const authorCredit = text(body.author_credit, "author_credit", 255);
  const origin = body.origin ?? "new";
  if (!["new", "published_adaptation", "synthesis"].includes(origin)) fail(400, "Invalid key origin");
  if (body.source_publication_id != null && !validId(body.source_publication_id)) fail(400, "Invalid source publication ID");
  const source = id(body.source_publication_id);
  return transaction(async (db) => {
    let keyId = req.params.id;
    if (keyId) await findDraft(db, keyId, true);
    const [descriptions] = description_ids.length ? await db.query(`SELECT id, species_id FROM species_descriptions
      WHERE id IN (${placeholders(description_ids)}) ORDER BY id FOR UPDATE`, description_ids) : [[]];
    validateDescriptions(descriptions, description_ids);
    const [characters] = character_ids.length ? await db.query(`SELECT id FROM characters
      WHERE id IN (${placeholders(character_ids)}) ORDER BY id FOR UPDATE`, character_ids) : [[]];
    if (characters.length !== character_ids.length) fail(400, "A selected character no longer exists");
    if (source) {
      const [[publication]] = await db.query("SELECT id FROM publications WHERE id = ? FOR UPDATE", [source]);
      if (!publication) fail(400, "Source publication not found");
    }
    const metadata = [name, description, origin, source, authorCredit];
    if (keyId) {
      await db.query(`UPDATE identification_keys SET name = ?, description = ?, origin = ?,
        source_publication_id = ?, author_credit = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [...metadata, keyId]);
    } else {
      await db.query(`INSERT INTO identification_keys (name, description, origin, source_publication_id, author_credit, created_by_uid)
        VALUES (?, ?, ?, ?, ?, ?)`, [...metadata, req.user.uid]);
      const [[created]] = await db.query("SELECT CAST(LAST_INSERT_ID() AS CHAR) AS id");
      keyId = created.id;
    }
    await saveLinks(db, keyId, description_ids, character_ids);
    return serializeKey(await findDraft(db, keyId));
  });
}

async function saveLinks(db, keyId, descriptionIds, characterIds) {
  const [oldDescriptions] = await db.query("SELECT description_id FROM key_descriptions WHERE key_id = ?", [keyId]);
  const [oldCharacters] = await db.query("SELECT character_id, display_order FROM key_characters WHERE key_id = ?", [keyId]);
  const descriptions = new Set(oldDescriptions.map(({ description_id }) => id(description_id)));
  const order = new Map(oldCharacters.map(({ character_id, display_order }) => [id(character_id), Number(display_order)]));
  const nextDescriptions = new Set(descriptionIds);
  const nextCharacters = new Set(characterIds);
  for (const previous of descriptions) {
    if (!nextDescriptions.has(previous)) await db.query("DELETE FROM key_descriptions WHERE key_id = ? AND description_id = ?", [keyId, previous]);
  }
  for (const previous of order.keys()) {
    if (!nextCharacters.has(previous)) await db.query("DELETE FROM key_characters WHERE key_id = ? AND character_id = ?", [keyId, previous]);
  }
  for (const descriptionId of descriptionIds) {
    if (!descriptions.has(descriptionId)) await db.query("INSERT INTO key_descriptions (key_id, description_id) VALUES (?, ?)", [keyId, descriptionId]);
  }
  for (const [index, characterId] of characterIds.entries()) {
    if (!order.has(characterId)) {
      await db.query("INSERT INTO key_characters (key_id, character_id, display_order) VALUES (?, ?, ?)", [keyId, characterId, index]);
    } else if (order.get(characterId) !== index) {
      await db.query("UPDATE key_characters SET display_order = ? WHERE key_id = ? AND character_id = ?", [index, keyId, characterId]);
    }
  }
}

function pageParam(value, field, fallback, max) {
  if (value == null) return fallback;
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value) || Number(value) > max) fail(400, `Invalid ${field}`);
  return Number(value);
}

router.param("id", async (req, res, next, keyId) => {
  if (!validId(keyId)) {
    return res.status(400).json({ error: "id must be a positive unsigned BIGINT" });
  }
  try {
    const [rows] = await pool.query("SELECT * FROM identification_keys WHERE id = ?", [keyId]);
    if (!rows.length) return res.status(404).json({ error: "Key not found" });
    req.identificationKey = serializeKey(rows[0]);
    next();
  } catch (error) {
    next(error);
  }
});

async function getCharacters(keyId) {
  const [rows] = await pool.query(`
    SELECT c.*, kc.display_order, kc.notes AS key_character_notes,
      kc.created_at AS key_character_created_at,
      cs.id AS state_id, cs.name AS state_name,
      cs.description AS state_description, cs.display_order AS state_display_order,
      cs.created_at AS state_created_at, cs.updated_at AS state_updated_at
    FROM key_characters kc
    JOIN characters c ON c.id = kc.character_id
    LEFT JOIN character_states cs ON cs.character_id = c.id
    WHERE kc.key_id = ?
    ORDER BY kc.display_order, c.name, c.id, cs.display_order, cs.name, cs.id
  `, [keyId]);
  const characters = new Map();
  for (const row of rows) {
    const {
      state_id, state_name, state_description, state_display_order,
      state_created_at, state_updated_at, ...character
    } = row;
    const characterId = id(row.id);
    if (!characters.has(characterId)) {
      characters.set(characterId, { ...character, id: characterId, states: [] });
    }
    if (state_id != null) {
      characters.get(characterId).states.push({
        id: id(state_id), name: state_name, description: state_description,
        display_order: state_display_order, created_at: state_created_at,
        updated_at: state_updated_at,
      });
    }
  }
  return [...characters.values()];
}

// Each result is one selected description; observations from separate descriptions
// must never be combined to make a match.
async function getCandidates(key, conditions = [], params = []) {
  const [rows] = await pool.query(`
    SELECT sd.*, kd.notes AS key_description_notes,
      kd.created_at AS key_description_created_at,
      w.name AS workspace_name, s.gbif_taxon_key, s.col_xr_taxon_key, s.genus,
      s.specific_epithet, s.species_status, s.working_name
    FROM key_descriptions kd
    JOIN species_descriptions sd ON sd.id = kd.description_id
    JOIN workspaces w ON w.id = sd.workspace_id
    JOIN species s ON s.id = sd.species_id
    WHERE kd.key_id = ?
      AND (? = 'draft' OR s.species_status = 'published')
      ${conditions.map((condition) => `AND (${condition})`).join("\n")}
    ORDER BY s.genus, s.specific_epithet, s.working_name, s.id, sd.workspace_id, sd.sex_scope, sd.id
  `, [key.id, key.status, ...params]);
  return rows.map((row) => ({
    ...row, id: id(row.id), workspace_id: id(row.workspace_id),
    species_id: id(row.species_id), gbif_taxon_key: id(row.gbif_taxon_key),
    col_xr_taxon_key: id(row.col_xr_taxon_key),
  }));
}

router.get("/", async (req, res, next) => {
  try {
    const [rows] = await pool.query(`SELECT k.*,
      (SELECT COUNT(DISTINCT sd.species_id) FROM key_descriptions kd JOIN species_descriptions sd ON sd.id = kd.description_id
        WHERE kd.key_id = k.id) AS species_count,
      (SELECT COUNT(*) FROM key_characters kc WHERE kc.key_id = k.id) AS character_count
      FROM identification_keys k ORDER BY k.name, k.id`);
    res.json(rows.map((row) => ({ ...serializeKey(row), species_count: Number(row.species_count), character_count: Number(row.character_count) })));
  } catch (error) {
    next(error);
  }
});

router.get("/description-options", handle(async ({ query }) => {
  const { workspace_id, sex_scope } = query;
  if (workspace_id != null && !validId(workspace_id)) fail(400, "Invalid workspace ID");
  if (sex_scope != null && !["general", "female", "male"].includes(sex_scope)) fail(400, "Invalid sex scope");
  return descriptionOptions(pool, {
    workspaceId: workspace_id, sexScope: sex_scope, name: text(query.q, "q", 200) ?? "",
    label: text(query.interpretation_label, "interpretation_label", 255),
    page: pageParam(query.page, "page", 1, 4294967295), pageSize: pageParam(query.page_size, "page_size", 20, 100),
  });
}));
router.get("/source-publications", handle(({ query }) => sourcePublications(pool, text(query.q, "q", 200) ?? "")));
router.post("/preview", handle(({ body }) => {
  fields(body, ["description_ids", "character_ids"]);
  const { description_ids, character_ids } = selection(body);
  return transaction(async (db) => {
    const result = await previewSelection(db, description_ids, character_ids);
    validateDescriptions(result.descriptions, description_ids);
    const available = new Set(result.characters.map(({ id }) => id));
    if (character_ids.some((id) => !available.has(id))) fail(400, "A selected character no longer exists");
    return result;
  });
}));
router.post("/", handle(saveDraft, 201));
router.get("/:id/draft", handle(({ params }) => transaction(async (db) => {
  const key = serializeKey(await findDraft(db, params.id));
  const [descriptions] = await db.query("SELECT description_id FROM key_descriptions WHERE key_id = ? ORDER BY description_id", [key.id]);
  const [characters] = await db.query("SELECT character_id FROM key_characters WHERE key_id = ? ORDER BY display_order, character_id", [key.id]);
  const description_ids = descriptions.map(({ description_id }) => id(description_id));
  const character_ids = characters.map(({ character_id }) => id(character_id));
  const [[publication]] = key.source_publication_id
    ? await db.query("SELECT id, short_label, citation FROM publications WHERE id = ?", [key.source_publication_id]) : [[]];
  return {
    key, description_ids, character_ids, source_publication: publication ? { ...publication, id: id(publication.id) } : null,
    ...await previewSelection(db, description_ids, character_ids),
  };
})));
router.put("/:id/draft", handle(saveDraft));
router.delete("/:id", handle(({ params }) => transaction(async (db) => {
  await findDraft(db, params.id, true);
  await db.query("DELETE FROM identification_keys WHERE id = ?", [params.id]);
}), 204));

router.get("/:id", (req, res) => res.json(req.identificationKey));

router.get("/:id/characters", async (req, res, next) => {
  try {
    res.json(await getCharacters(req.params.id));
  } catch (error) {
    next(error);
  }
});

router.get("/:id/candidates", async (req, res, next) => {
  try {
    res.json(await getCandidates(req.identificationKey));
  } catch (error) {
    next(error);
  }
});

router.post("/:id/filter", async (req, res, next) => {
  try {
    const body = req.body;
    if (!body || Array.isArray(body) || typeof body !== "object" ||
        Object.keys(body).some((field) => field !== "filters") || !Array.isArray(body.filters)) {
      return res.status(400).json({ error: "Body must contain a filters array" });
    }
    const characters = new Map((await getCharacters(req.params.id)).map((c) => [c.id, c]));
    const seen = new Set();
    const conditions = [];
    const params = [];
    for (const filter of body.filters) {
      if (!filter || Array.isArray(filter) || typeof filter !== "object" || !validId(filter.character_id)) {
        return res.status(400).json({ error: "Each filter requires a valid character_id" });
      }
      const characterId = id(filter.character_id);
      const character = characters.get(characterId);
      if (!character || seen.has(characterId)) {
        return res.status(400).json({ error: "Characters must belong to this key and appear only once" });
      }
      seen.add(characterId);

      if (character.data_type === "categorical") {
        if (Object.keys(filter).some((field) => !["character_id", "state_ids"].includes(field)) ||
            !Array.isArray(filter.state_ids) || !filter.state_ids.length ||
            !filter.state_ids.every((value) => validId(value) && character.states.some((s) => s.id === id(value)))) {
          return res.status(400).json({ error: "Categorical filters require nonempty state_ids belonging to the character" });
        }
        const states = [...new Set(filter.state_ids.map(id))];
        // No recorded state means unknown, including an observation with no states.
        const scored = `SELECT 1 FROM character_observations co
          JOIN observation_states os ON os.observation_id = co.id AND os.character_id = co.character_id
          WHERE co.description_id = sd.id AND co.character_id = ?`;
        conditions.push(`NOT EXISTS (${scored}) OR EXISTS (${scored}
          AND os.state_id IN (${states.map(() => "?").join(", ")}))`);
        params.push(characterId, characterId, ...states);
      } else if (character.data_type === "numeric_range") {
        const { min, max } = filter;
        const finite = (value) => typeof value === "number" && Number.isFinite(value);
        if (Object.keys(filter).some((field) => !["character_id", "min", "max"].includes(field)) ||
            (min == null && max == null) ||
            (min != null && !finite(min)) || (max != null && !finite(max)) ||
            (min != null && max != null && min > max)) {
          return res.status(400).json({ error: "Numeric filters require finite min and/or max with min <= max" });
        }
        // Exclude only known disjoint ranges; null bounds remain unknown/open.
        const disjoint = [];
        params.push(characterId);
        if (min != null) { disjoint.push("co.numeric_max < ?"); params.push(min); }
        if (max != null) { disjoint.push("co.numeric_min > ?"); params.push(max); }
        conditions.push(`NOT EXISTS (SELECT 1 FROM character_observations co
          WHERE co.description_id = sd.id AND co.character_id = ?
          AND (${disjoint.join(" OR ")}))`);
      } else {
        return res.status(400).json({ error: "Unsupported character data type" });
      }
    }
    res.json(await getCandidates(req.identificationKey, conditions, params));
  } catch (error) {
    next(error);
  }
});

module.exports = router;
