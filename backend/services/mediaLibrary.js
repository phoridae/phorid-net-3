const { randomUUID } = require("node:crypto");
const { speciesName } = require("../../frontend/src/utils/speciesName");
const { associationTypes, associations, assetDetail, rows, serializeFile } = require("./mediaQueries");
const { repositories } = require("./mediaRepositories");
const { array, assetFields, choice, contextFields, fail, fields, fileFields, id, taxonFields } = require("./mediaValidation");

const locationLock = "johnhash_phorid_taxonomy.media_file_locations";

async function transaction(pool, handler, lockLocations = false) {
  const db = await pool.getConnection();
  let locked = false, discard = false;
  try {
    if (lockLocations) {
      const [{ acquired }] = await rows(db, "SELECT GET_LOCK(?, 5) AS acquired", [locationLock]);
      if (Number(acquired) !== 1) fail(409, "Media file locations are being edited. Retry the request.");
      locked = true;
    }
    await db.beginTransaction();
    const result = await handler(db);
    await db.commit();
    return result;
  } catch (error) {
    try { await db.rollback(); } catch (rollbackError) {
      discard = true;
      console.error("Media rollback failed:", rollbackError);
    }
    throw error;
  } finally {
    if (locked && !discard) {
      try {
        const [{ released }] = await rows(db, "SELECT RELEASE_LOCK(?) AS released", [locationLock]);
        discard = Number(released) !== 1;
      } catch (error) {
        discard = true;
        console.error("Media file location lock release failed:", error);
      }
    }
    if (discard) db.destroy();
    else db.release();
  }
}

async function insert(db, table, values) {
  const keys = Object.keys(values);
  await db.query(`INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`, Object.values(values));
}
async function lastId(db) {
  const [row] = await rows(db, "SELECT CAST(LAST_INSERT_ID() AS CHAR) AS id");
  return String(row.id);
}
async function update(db, table, values, where, params) {
  await db.query(`UPDATE ${table} SET ${Object.keys(values).map((key) => `${key} = ?`).join(", ")} WHERE ${where}`,
    [...Object.values(values), ...params]);
}
async function lockAsset(db, assetId) {
  const [asset] = await rows(db, "SELECT id FROM media_assets WHERE id = ? FOR UPDATE", [assetId]);
  if (!asset) fail(404, "Media asset not found");
}
async function validateDerivation(db, assetId, parentId) {
  const seen = new Set(assetId ? [assetId] : []);
  while (parentId != null) {
    if (seen.has(parentId)) fail(400, "Media asset derivation cannot contain a cycle");
    seen.add(parentId);
    const [parent] = await rows(db, "SELECT derived_from_asset_id FROM media_assets WHERE id = ? FOR UPDATE", [parentId]);
    if (!parent) fail(400, "derived_from_asset_id must reference an existing media asset");
    parentId = parent.derived_from_asset_id == null ? null : String(parent.derived_from_asset_id);
  }
}

const fileFieldsRequired = ["repository_key", "storage_key"];
function fileInput(input, creating) {
  return fields(input, fileFields, creating ? fileFieldsRequired : []);
}

async function validateLocation(db, { repository_key, storage_key }, existingId) {
  const repository = Object.hasOwn(repositories, repository_key) && repositories[repository_key];
  if (!repository) fail(400, "Specify a supported repository_key to change this registered location");
  if (!repository.locationIsValid(storage_key)) fail(400, repository.invalidLocation);
  const matchKey = repository.caseInsensitive
    ? "CAST(LOWER(storage_key) AS BINARY) = CAST(LOWER(?) AS BINARY)"
    : "CAST(storage_key AS BINARY) = CAST(? AS BINARY)";
  const params = [repository_key, storage_key];
  if (existingId) params.push(existingId);
  const [duplicate] = await rows(db, `SELECT id, media_asset_id FROM media_files WHERE repository_key = ?
    AND ${matchKey}${existingId ? " AND id <> ?" : ""} LIMIT 1`, params);
  if (duplicate) fail(409, `Location already registered to asset ${duplicate.media_asset_id}, file ${duplicate.id}`);
}
async function addFile(db, assetId, values, uid) {
  await validateLocation(db, values);
  await insert(db, "media_files", { ...values, media_asset_id: assetId, created_by_uid: uid });
  return lastId(db);
}
async function readFileRecord(db, assetId, fileId, lock = false) {
  const [file] = await rows(db, `SELECT * FROM media_files WHERE media_asset_id = ? AND id = ?${lock ? " FOR UPDATE" : ""}`, [assetId, fileId]);
  if (!file) fail(404, "File reference not found for this asset");
  return file;
}
async function createFile(db, assetId, input, uid) {
  const values = fileInput(input, true);
  await lockAsset(db, assetId);
  const fileId = await addFile(db, assetId, values, uid);
  return serializeFile(await readFileRecord(db, assetId, fileId));
}
async function patchFile(db, assetId, fileId, input) {
  const values = fileInput(input, false);
  await lockAsset(db, assetId);
  const current = await readFileRecord(db, assetId, fileId, true);
  const changed = (key) => Object.hasOwn(values, key) && values[key] !== current[key];
  if (fileFieldsRequired.some(changed)) await validateLocation(db, { ...current, ...values }, fileId);
  if ([...fileFieldsRequired, "external_file_id", "external_revision"].some(changed)) {
    Object.assign(values, { availability_status: "unverified", last_checked_at: null, last_verified_at: null });
  }
  await update(db, "media_files", values, "media_asset_id = ? AND id = ?", [assetId, fileId]);
  return serializeFile(await readFileRecord(db, assetId, fileId));
}
async function deleteFile(db, assetId, fileId) {
  await lockAsset(db, assetId);
  await readFileRecord(db, assetId, fileId, true);
  await db.query("DELETE FROM media_files WHERE media_asset_id = ? AND id = ?", [assetId, fileId]);
}

const associationType = choice(Object.keys(associationTypes));
function associationInput(value, type, creating) {
  const { key } = associationTypes[type];
  if (type === "taxon") return fields(value, taxonFields, creating ? ["scientific_name", "taxon_rank"] : []);
  return fields(value, creating ? { ...contextFields, [key]: id } : contextFields, creating ? [key] : []);
}

const taxonIdentifiers = ["species_id", "gbif_taxon_key", "col_xr_key"];
const taxonIdentityFields = ["scientific_name", "taxon_rank", ...taxonIdentifiers];
const normalizedName = (name) => name.trim().replace(/\s+/g, " ").toLowerCase();

async function validateTaxon(db, assetId, values, associationId) {
  if (values.species_id != null) {
    const [species] = await rows(db, "SELECT * FROM species WHERE id = ? FOR UPDATE", [values.species_id]);
    if (!species) fail(400, "species_id must reference an existing local species");
    const canonical = [speciesName(species)];
    if (species.specific_epithet) canonical.push(`${species.genus} ${species.specific_epithet}`);
    if (normalizedName(values.taxon_rank) !== "species" || !canonical.map(normalizedName).includes(normalizedName(values.scientific_name))) {
      fail(400, `Local species associations require rank species and the curated name (${canonical[0]})`);
    }
    for (const [supplied, curated] of [["gbif_taxon_key", "gbif_taxon_key"], ["col_xr_key", "col_xr_taxon_key"]]) {
      if (values[supplied] != null && species[curated] != null && String(values[supplied]) !== String(species[curated])) {
        fail(400, `${supplied} conflicts with the selected local species`);
      }
    }
  }

  const nameOnly = (record) => taxonIdentifiers.every((field) => record[field] == null);
  const params = [assetId];
  if (associationId) params.push(associationId);
  const candidates = await rows(db, `SELECT scientific_name, taxon_rank, species_id, gbif_taxon_key, col_xr_key
    FROM taxon_media WHERE media_asset_id = ?${associationId ? " AND id <> ?" : ""}
    ${nameOnly(values) ? "" : "AND species_id IS NULL AND gbif_taxon_key IS NULL AND col_xr_key IS NULL"} FOR UPDATE`, params);
  if (candidates.some((row) => normalizedName(row.scientific_name) === normalizedName(values.scientific_name) &&
      normalizedName(row.taxon_rank) === normalizedName(values.taxon_rank))) {
    fail(409, "A taxon association with this name and rank already exists. Edit the existing association.");
  }
}

async function addAssociation(db, assetId, type, values, uid) {
  const { table, key, entity } = associationTypes[type];
  if (entity) {
    const [local] = await rows(db, `SELECT id FROM ${entity} WHERE id = ? FOR UPDATE`, [values[key]]);
    if (!local) fail(400, `${key} must reference an existing ${type.replace("_", " ")}`);
  } else {
    await validateTaxon(db, assetId, values);
  }
  await insert(db, table, { ...values, media_asset_id: assetId, created_by_uid: uid });
  return entity ? values[key] : lastId(db);
}

async function createAssociation(db, assetId, type, input, uid) {
  const values = associationInput(input, type, true);
  await lockAsset(db, assetId);
  const associationId = await addAssociation(db, assetId, type, values, uid);
  return (await associations(db, assetId, type, associationId))[0];
}
async function findAssociation(db, assetId, type, associationId) {
  const { table, key } = associationTypes[type];
  const where = `media_asset_id = ? AND ${key} = ?`;
  const [record] = await rows(db, `SELECT * FROM ${table} WHERE ${where} FOR UPDATE`, [assetId, associationId]);
  if (!record) fail(404, "Association not found for this asset");
  return { table, where, record };
}
async function patchAssociation(db, assetId, type, associationId, input) {
  const values = associationInput(input, type, false);
  await lockAsset(db, assetId);
  const { table, where, record } = await findAssociation(db, assetId, type, associationId);
  if (type === "taxon" && taxonIdentityFields.some((field) => Object.hasOwn(values, field))) {
    await validateTaxon(db, assetId, { ...record, ...values }, associationId);
  }
  await update(db, table, values, where, [assetId, associationId]);
  return (await associations(db, assetId, type, associationId))[0];
}
async function deleteAssociation(db, assetId, type, associationId) {
  await lockAsset(db, assetId);
  const { table, where } = await findAssociation(db, assetId, type, associationId);
  await db.query(`DELETE FROM ${table} WHERE ${where}`, [assetId, associationId]);
}

async function createAsset(db, input, uid) {
  const { files = [], associations = [], ...values } = fields(input, { ...assetFields, files: array, associations: array }, ["title"]);
  const fileRecords = files.map((file) => fileInput(file, true));
  const links = associations.map((link) => {
    if (!link || typeof link !== "object" || Array.isArray(link)) fail(400, "Each association must be an object with a type");
    const { type, ...record } = link;
    associationType(type, "type");
    return [type, associationInput(record, type, true)];
  });
  await validateDerivation(db, null, values.derived_from_asset_id);
  await insert(db, "media_assets", { ...values, uuid: randomUUID(), created_by_uid: uid });
  const assetId = await lastId(db);
  for (const file of fileRecords) await addFile(db, assetId, file, uid);
  for (const [type, values] of links) await addAssociation(db, assetId, type, values, uid);
  return assetDetail(db, assetId);
}
async function patchAsset(db, assetId, input) {
  const values = fields(input, assetFields);
  await lockAsset(db, assetId);
  await validateDerivation(db, assetId, values.derived_from_asset_id);
  await update(db, "media_assets", values, "id = ?", [assetId]);
  return assetDetail(db, assetId);
}
async function deleteAsset(db, assetId) {
  await lockAsset(db, assetId);
  await db.query("DELETE FROM media_assets WHERE id = ?", [assetId]);
}

module.exports = {
  associationType, createAsset, createAssociation, createFile, deleteAsset, deleteAssociation, deleteFile,
  patchAsset, patchAssociation, patchFile, transaction,
};
