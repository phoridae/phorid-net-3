const { speciesName } = require("../../frontend/src/utils/speciesName");
const { resolveMediaUrl } = require("./mediaRepositories");
const { availabilityStatus, choice, fail, id, integer, publicUseStatus, text } = require("./mediaValidation");

const associationTypes = Object.freeze({
  specimen: {
    table: "specimen_media", key: "specimen_reference_id", entity: "specimen_references", response: "specimens",
    summary: "e.institution_code, e.collection_code, e.catalog_number, e.specimen_label",
    select: `e.reference_type, e.gbif_occurrence_key, e.publication_id, e.institution_code,
      e.collection_code, e.catalog_number, e.specimen_label`,
  },
  character: {
    table: "character_media", key: "character_id", entity: "characters", response: "characters",
    select: "e.name AS character_name",
  },
  character_state: {
    table: "character_state_media", key: "character_state_id", entity: "character_states", response: "character_states",
    joins: "JOIN characters c ON c.id = e.character_id",
    select: "e.name AS state_name, c.id AS character_id, c.name AS character_name",
  },
  description: {
    table: "description_media", key: "description_id", entity: "species_descriptions", response: "descriptions",
    joins: "JOIN species s ON s.id = e.species_id JOIN workspaces w ON w.id = e.workspace_id",
    select: `e.workspace_id, w.name AS workspace_name, e.species_id, s.genus, s.specific_epithet, s.working_name,
      e.interpretation_label, e.sex_scope`,
  },
  taxon: { table: "taxon_media", key: "id", response: "taxa", summary: "m.scientific_name, m.taxon_rank, m.species_id" },
});

const rows = async (db, sql, params = []) => (await db.query(sql, params))[0];
const placeholders = (values) => values.map(() => "?").join(", ");
const serialize = (row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [
  key, value != null && (key === "id" || key.endsWith("_id") || ["size_bytes", "gbif_taxon_key", "gbif_occurrence_key"].includes(key))
    ? String(value) : value,
]));
const assetColumns = `a.*, CAST(a.date_created AS CHAR) AS created_date_text,
  (SELECT COUNT(*) FROM media_assets child WHERE child.derived_from_asset_id = a.id) AS derived_asset_count`;
function serializeAsset({ created_date_text, metadata_json, derived_asset_count, ...asset }) {
  return {
    ...serialize(asset),
    date_created: created_date_text,
    derived_asset_count: Number(derived_asset_count),
    metadata_json: typeof metadata_json === "string" ? JSON.parse(metadata_json) : metadata_json,
  };
}
function serializeFile(file) {
  return { ...serialize(file), preview_url: resolveMediaUrl(file.repository_key, file.storage_key) };
}
function addPreviewFile(asset, { storage_key, ...file }) {
  asset.preview_files.push({ ...serialize(file), preview_url: resolveMediaUrl(file.repository_key, storage_key) });
  asset.file_count++;
}
function withSpeciesName({ genus, specific_epithet, working_name, ...row }) {
  return { ...serialize(row), species_name: speciesName({ genus, specific_epithet, working_name }) };
}

const identifications = `specimen_media m
  JOIN workspace_specimen_identifications wi ON wi.specimen_reference_id = m.specimen_reference_id
  JOIN species s ON s.id = wi.species_id JOIN workspaces w ON w.id = wi.workspace_id`;
const voucherName = "TRIM(CONCAT_WS(' ', e.institution_code, e.collection_code, e.catalog_number))";
const voucherIdentity = (row) => [row.institution_code, row.collection_code, row.catalog_number].filter(Boolean).join(" ");

function associationFrom({ table, key, entity, joins }) {
  return `${table} m ${entity ? `JOIN ${entity} e ON e.id = m.${key}` : ""} ${joins || ""}`;
}

async function associations(db, assetId, type, associationId) {
  const definition = associationTypes[type];
  const { key, select } = definition;
  const result = await rows(db, `SELECT m.*${select ? `, ${select}` : ""}
    FROM ${associationFrom(definition)}
    WHERE m.media_asset_id = ?${associationId ? ` AND m.${key} = ?` : ""}
    ORDER BY m.display_order, m.${key}`, associationId ? [assetId, associationId] : [assetId]);
  if (type === "description") return result.map(withSpeciesName);
  if (type !== "specimen" || !result.length) return result.map(serialize);

  // Current taxonomy authorization grants admins access to every workspace.
  const ids = await rows(db, `SELECT wi.*, w.name AS workspace_name, s.genus, s.specific_epithet, s.working_name
    FROM ${identifications} WHERE m.media_asset_id = ?${associationId ? " AND m.specimen_reference_id = ?" : ""}
    ORDER BY w.name, w.id`, associationId ? [assetId, associationId] : [assetId]);
  const bySpecimen = new Map();
  for (const row of ids.map(withSpeciesName)) {
    if (!bySpecimen.has(row.specimen_reference_id)) bySpecimen.set(row.specimen_reference_id, []);
    bySpecimen.get(row.specimen_reference_id).push(row);
  }
  return result.map((row) => ({
    ...serialize(row),
    voucher_identity: voucherIdentity(row),
    workspace_identifications: bySpecimen.get(String(row.specimen_reference_id)) || [],
  }));
}

async function assetLineage(db, asset) {
  const parentId = asset.derived_from_asset_id;
  const related = new Map();
  if (parentId || asset.derived_asset_count) {
    const matches = await rows(db, `SELECT a.id AS media_asset_id, a.title, a.media_type,
        f.id, f.repository_key, f.storage_key, f.file_role, f.mime_type, f.availability_status
      FROM media_assets a LEFT JOIN media_files f ON f.media_asset_id = a.id
      WHERE a.id = ? OR a.derived_from_asset_id = ? ORDER BY a.id, f.id`, [parentId, asset.id]);
    for (const { media_asset_id, title, media_type, ...file } of matches) {
      const id = String(media_asset_id);
      if (!related.has(id)) related.set(id, { id, title, media_type, file_count: 0, preview_files: [] });
      if (file.id != null) addPreviewFile(related.get(id), file);
    }
  }
  const derived_from_asset = related.get(parentId) || null;
  related.delete(parentId);
  return { derived_from_asset, derived_assets: [...related.values()] };
}

async function assetDetail(db, assetId) {
  const [asset] = await rows(db, `SELECT ${assetColumns} FROM media_assets a WHERE a.id = ?`, [assetId]);
  if (!asset) fail(404, "Media asset not found");
  const files = await rows(db, "SELECT * FROM media_files WHERE media_asset_id = ? ORDER BY id", [assetId]);
  const detail = { ...serializeAsset(asset), files: files.map(serializeFile) };
  for (const [type, { response }] of Object.entries(associationTypes)) detail[response] = await associations(db, assetId, type);
  return { ...detail, ...await assetLineage(db, detail) };
}

const speciesTerms = [
  "CONCAT_WS(' ', s.genus, NULLIF(s.specific_epithet, ''))",
  `CASE WHEN NULLIF(s.specific_epithet, '') IS NULL THEN CONCAT_WS(' ', s.genus, 'sp.', NULLIF(s.working_name, ''))
    WHEN NULLIF(s.working_name, '') IS NOT NULL THEN CONCAT_WS(' ', s.genus, s.specific_epithet, CONCAT('(', s.working_name, ')')) END`,
  "s.working_name", "CAST(s.gbif_taxon_key AS CHAR)", "s.col_xr_taxon_key",
];
const assetTerms = ["title", "description", "creator", "rights_holder", "credit_line", "subject_part",
  "subject_orientation", "source_reference", "imaging_method"].map((field) => `a.${field}`);
const searchSources = [
  { type: "original_filename", from: "media_files m", terms: ["m.original_filename"],
    info: "m.id AS file_id, m.original_filename AS label", order: "m.id" },
  { type: "file_metadata", from: "media_files m", terms: ["m.filename", "m.storage_key", "m.external_file_id"],
    info: "m.id AS file_id, COALESCE(m.filename, m.storage_key) AS label", order: "m.id" },
  { type: "taxon", from: "taxon_media m LEFT JOIN species s ON s.id = m.species_id",
    terms: ["m.scientific_name", "CAST(m.gbif_taxon_key AS CHAR)", "m.col_xr_key", "CAST(m.species_id AS CHAR)", ...speciesTerms],
    info: "m.id AS association_id, m.scientific_name AS label", order: "m.id" },
  { type: "specimen", from: "specimen_media m JOIN specimen_references e ON e.id = m.specimen_reference_id",
    terms: ["e.institution_code", "e.collection_code", "e.catalog_number", "e.specimen_label", "CAST(e.gbif_occurrence_key AS CHAR)", voucherName],
    info: `m.specimen_reference_id AS association_id, COALESCE(NULLIF(${voucherName}, ''), e.specimen_label) AS label`,
    order: "m.specimen_reference_id" },
  { type: "specimen_identification", from: identifications, terms: [...speciesTerms, "w.name"],
    info: `m.specimen_reference_id AS association_id, wi.workspace_id, w.name AS workspace_name, wi.species_id,
      s.genus, s.specific_epithet, s.working_name`, order: "m.specimen_reference_id, w.name, w.id" },
  { type: "character", from: "character_media m JOIN characters e ON e.id = m.character_id",
    terms: ["e.name"], info: "m.character_id AS association_id, e.name AS label", order: "m.character_id" },
  { type: "character_state", from: "character_state_media m JOIN character_states e ON e.id = m.character_state_id",
    terms: ["e.name"], info: "m.character_state_id AS association_id, e.name AS label", order: "m.character_state_id" },
  { type: "description", from: `description_media m JOIN species_descriptions e ON e.id = m.description_id
    JOIN species s ON s.id = e.species_id JOIN workspaces w ON w.id = e.workspace_id`,
    terms: [...speciesTerms, "e.interpretation_label", "w.name"],
    info: `m.description_id AS association_id, e.interpretation_label AS label, e.workspace_id, w.name AS workspace_name,
      e.species_id, s.genus, s.specific_epithet, s.working_name`, order: "m.description_id" },
];

function textPredicate(terms, pattern, params) {
  params.push(...terms.map(() => pattern));
  return `(${terms.map((term) => `LOWER(${term}) LIKE LOWER(?) ESCAPE '!'`).join(" OR ")})`;
}

const sorts = {
  updated_desc: "a.updated_at DESC, a.id DESC",
  created_desc: "a.created_at DESC, a.id DESC",
  title_asc: "LOWER(a.title) ASC, a.id ASC",
  title_desc: "LOWER(a.title) DESC, a.id DESC",
};

function filters(query) {
  const params = [], conditions = [];
  const { q, page = "1", limit = "25", sort = "updated_desc", association_type, availability_status,
    asset_id, gbif_occurrence_key, species_id, gbif_taxon_key, col_xr_key, ...exact } = query;
  const pageNumber = Number(integer(page, "page", 90071992547409n, 1n));
  const pageSize = Number(integer(limit, "limit", 100n, 1n));
  const order = sorts[choice(Object.keys(sorts))(sort, "sort")];
  const exists = (from, condition = "") => `EXISTS (SELECT 1 FROM ${from} WHERE m.media_asset_id = a.id${condition ? ` AND ${condition}` : ""})`;
  if (asset_id !== undefined) {
    conditions.push("a.id = ?");
    params.push(id(asset_id, "asset_id"));
  }
  for (const [key, value] of Object.entries(exact)) {
    const associated = Object.values(associationTypes).find((definition) => definition.entity && definition.key === key);
    if (associated) {
      conditions.push(exists(`${associated.table} m`, `m.${associated.key} = ?`));
      params.push(id(value, key));
    } else {
      const lengths = { media_type: 64, media_subtype: 64, subject_part: 128, subject_orientation: 64 };
      if (key !== "public_use_status" && !Object.hasOwn(lengths, key)) fail(400, `Unsupported filter: ${key}`);
      conditions.push(`a.${key} = ?`);
      params.push(key === "public_use_status" ? publicUseStatus(value, key) : text(lengths[key])(value, key));
    }
  }
  if (association_type !== undefined) {
    const type = choice(Object.keys(associationTypes))(association_type, "association_type");
    conditions.push(exists(`${associationTypes[type].table} m`));
  }
  if (availability_status !== undefined) {
    params.push(availabilityStatus(availability_status, "availability_status"));
    conditions.push(exists("media_files m", "m.availability_status = ?"));
  }
  if (gbif_occurrence_key !== undefined) {
    params.push(id(gbif_occurrence_key, "gbif_occurrence_key"));
    conditions.push(exists(searchSources.find(({ type }) => type === "specimen").from, "e.gbif_occurrence_key = ?"));
  }
  if ([species_id, gbif_taxon_key, col_xr_key].some((value) => value !== undefined)) {
    const direct = [], curated = [], values = [];
    if (species_id !== undefined) {
      direct.push("m.species_id = ?");
      curated.push("s.id = ?");
      values.push(id(species_id, "species_id"));
    }
    if (gbif_taxon_key !== undefined) {
      direct.push("m.gbif_taxon_key = ?");
      curated.push("s.gbif_taxon_key = ?");
      values.push(id(gbif_taxon_key, "gbif_taxon_key"));
    }
    if (col_xr_key !== undefined) {
      direct.push("CAST(m.col_xr_key AS BINARY) = CAST(? AS BINARY)");
      curated.push("CAST(s.col_xr_taxon_key AS BINARY) = CAST(? AS BINARY)");
      values.push(text(128, true)(col_xr_key, "col_xr_key"));
    }
    const [taxon, description] = ["taxon", "description"].map((name) => searchSources.find(({ type }) => type === name).from);
    conditions.push(`(${exists(taxon, direct.join(" AND "))} OR ${exists(taxon, curated.join(" AND "))}
      OR ${exists(identifications, curated.join(" AND "))} OR ${exists(description, curated.join(" AND "))})`);
    params.push(...values, ...values, ...values, ...values);
  }
  const search = q === undefined ? "" : text(255)(q, "q").trim();
  const pattern = search ? `%${search.replace(/[!%_]/g, "!$&")}%` : null;
  if (pattern) {
    const matches = [textPredicate(assetTerms, pattern, params)];
    for (const { from, terms } of searchSources) matches.push(exists(from, textPredicate(terms, pattern, params)));
    conditions.push(`(${matches.join(" OR ")})`);
  }
  return { where: conditions.length ? `WHERE ${conditions.join(" AND ")}` : "", params, pattern, pageNumber, pageSize, order };
}

async function addMatchReasons(db, assets, pattern) {
  const ids = [...assets.keys()];
  const list = placeholders(ids);
  const params = [...ids];
  const matchedMetadata = await rows(db, `SELECT a.id FROM media_assets a WHERE a.id IN (${list})
    AND ${textPredicate(assetTerms, pattern, params)}`, params);
  for (const row of matchedMetadata) assets.get(String(row.id)).match_reasons.push({ type: "asset_metadata" });
  for (const { type, from, terms, info, order } of searchSources) {
    const params = [...ids];
    const matches = await rows(db, `SELECT m.media_asset_id, ${info} FROM ${from}
      WHERE m.media_asset_id IN (${list}) AND ${textPredicate(terms, pattern, params)}
      ORDER BY m.media_asset_id, ${order}`, params);
    for (const { media_asset_id, ...match } of matches) {
      const details = Object.hasOwn(match, "genus") ? withSpeciesName(match) : serialize(match);
      assets.get(String(media_asset_id)).match_reasons.push({ type, ...details });
    }
  }
}

async function addAssociationSummaries(db, assets, ids) {
  const list = placeholders(ids);
  const specimenLinks = new Map();
  for (const [type, definition] of Object.entries(associationTypes)) {
    const { key, response, summary, select } = definition;
    const links = await rows(db, `SELECT m.media_asset_id, m.${key}, ${summary || select}
      FROM ${associationFrom(definition)} WHERE m.media_asset_id IN (${list})
      ORDER BY m.media_asset_id, m.display_order, m.${key}`, ids);
    for (const { media_asset_id, ...row } of links) {
      const asset = assets.get(String(media_asset_id));
      const link = type === "description" ? withSpeciesName(row) : serialize(row);
      if (type === "specimen") {
        link.voucher_identity = voucherIdentity(row);
        link.workspace_identifications = [];
        specimenLinks.set(`${media_asset_id}:${link.specimen_reference_id}`, link);
      }
      asset.association_summaries[response].push(link);
      asset.association_counts[type]++;
    }
  }
  if (!specimenLinks.size) return;

  // Keep each interpretation attached to the exact voucher link and its workspace.
  const matches = await rows(db, `SELECT m.media_asset_id, wi.specimen_reference_id, wi.workspace_id, wi.species_id,
      w.name AS workspace_name, s.genus, s.specific_epithet, s.working_name
    FROM ${identifications} WHERE m.media_asset_id IN (${list})
    ORDER BY m.media_asset_id, wi.specimen_reference_id, w.name, w.id`, ids);
  for (const { media_asset_id, specimen_reference_id, ...row } of matches) {
    specimenLinks.get(`${media_asset_id}:${specimen_reference_id}`).workspace_identifications.push(withSpeciesName(row));
  }
}

async function listAssets(db, query) {
  const { where, params, pattern, pageNumber, pageSize, order } = filters(query);
  // EXISTS predicates keep the outer relation at exactly one row per asset.
  const [{ total }] = await rows(db, `SELECT COUNT(*) AS total FROM media_assets a ${where}`, params);
  const result = await rows(db, `SELECT a.id, a.uuid, a.title, a.creator, a.media_type, a.media_subtype, a.subject_part,
      a.subject_orientation, a.public_use_status, a.created_at, a.updated_at
    FROM media_assets a ${where} ORDER BY ${order} LIMIT ? OFFSET ?`, [...params, pageSize, (pageNumber - 1) * pageSize]);
  const assets = new Map(result.map((row) => [String(row.id), {
    ...serialize(row), file_count: 0, preview_files: [],
    association_counts: Object.fromEntries(Object.keys(associationTypes).map((type) => [type, 0])),
    association_summaries: Object.fromEntries(Object.values(associationTypes).map(({ response }) => [response, []])),
    match_reasons: [],
  }]));
  if (assets.size) {
    const ids = [...assets.keys()];
    const files = await rows(db, `SELECT media_asset_id, id, repository_key, storage_key, file_role, mime_type, availability_status
      FROM media_files WHERE media_asset_id IN (${placeholders(ids)}) ORDER BY media_asset_id, id`, ids);
    for (const { media_asset_id, ...file } of files) addPreviewFile(assets.get(String(media_asset_id)), file);
    await addAssociationSummaries(db, assets, ids);
  }
  if (pattern && assets.size) await addMatchReasons(db, assets, pattern);
  return { assets: [...assets.values()], pagination: { page: pageNumber, limit: pageSize, total: Number(total), total_pages: Math.ceil(total / pageSize) } };
}

module.exports = { associationTypes, associations, assetDetail, listAssets, rows, serializeFile };
