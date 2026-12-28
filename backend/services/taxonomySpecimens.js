const cache = require("../dbGbif");
const gbifSpecimens = require("./gbifSpecimens");
const gbifTaxonomy = require("./gbifTaxonomy");
const optionalId = (value) => value == null ? null : String(value);
const voucherFields = ["reference_type", "institution_code", "collection_code", "catalog_number", "specimen_label", "notes", "created_at", "updated_at"];
const serializeSpecies = (species) => ({ ...species, id: String(species.id),
  gbif_taxon_key: optionalId(species.gbif_taxon_key), col_xr_taxon_key: optionalId(species.col_xr_taxon_key) });

function serializeSpecimen(row) {
  return {
    id: String(row.id),
    gbif_occurrence_key: optionalId(row.gbif_occurrence_key),
    publication_id: optionalId(row.publication_id),
    ...Object.fromEntries(voucherFields.map((field) => [field, row[field]])),
  };
}

async function workspaceIdentifications(db, specimenIds, workspaceId) {
  let identifications = [];
  if (workspaceId && specimenIds.length) {
    [identifications] = await db.query(`SELECT * FROM workspace_specimen_identifications WHERE workspace_id = ? AND specimen_reference_id IN (${specimenIds.map(() => "?").join(",")})`, [workspaceId, ...specimenIds]);
    const ids = [...new Set(identifications.map((row) => String(row.species_id)))];
    const [species] = ids.length ? await db.query(`SELECT * FROM species WHERE id IN (${ids.map(() => "?").join(",")})`, ids) : [[]];
    identifications = identifications.map((row) => ({ ...row, workspace_id: String(row.workspace_id), specimen_reference_id: String(row.specimen_reference_id), species_id: String(row.species_id), species: serializeSpecies(species.find((species) => String(species.id) === String(row.species_id))) }));
  }
  return identifications;
}

async function cachedTaxonomy(specimens) {
  const keys = specimens.map((row) => row.gbif_occurrence_key).filter(Boolean);
  if (!keys.length) return new Map();
  const [cached] = await cache.query(`SELECT CAST(gbifid AS CHAR) AS gbifid, scientific_name, accepted_scientific_name, species, CAST(species_key AS CHAR) AS species_key FROM gbif_occurrence_phoridae WHERE gbifid IN (${keys.map(() => "?").join(",")})`, keys);
  return new Map(cached.map((row) => [String(row.gbifid), { ...row, source: "cache" }]));
}

async function withSpecimenSummary(db, specimens, workspaceId = null, { includeExternal = true, external } = {}) {
  const result = specimens.map((row) => ({ ...serializeSpecimen(row), observation_count: Number(row.observation_count || 0) }));
  const identifications = await workspaceIdentifications(db, result.map((row) => row.id), workspaceId);
  if (includeExternal && !external) {
    try { external = await cachedTaxonomy(result); }
    catch { /* A research cache outage must not hide curated voucher records. */ }
  }
  return result.map((row) => ({ ...row, workspace_identification: identifications.find((identification) => identification.specimen_reference_id === row.id) || null,
    external_taxonomy: external?.get(row.gbif_occurrence_key) || null }));
}

async function searchSpecimens(db, q, { workspaceId, speciesId, workspaceOnly }) {
  const limit = 30;
  const terms = q.split(/\s+/).filter(Boolean).slice(0, 8);
  const externalTerms = terms.map((term) => term.toLowerCase());
  const fields = ["CAST(sr.id AS CHAR)", "sr.institution_code", "sr.collection_code", "sr.catalog_number", "sr.specimen_label", "CAST(sr.gbif_occurrence_key AS CHAR)"];
  const speciesFields = ["s.genus", "s.specific_epithet", "s.working_name"];
  const scopeToWorkspace = workspaceOnly || Boolean(speciesId);
  const workspaceJoin = scopeToWorkspace ? `JOIN workspace_specimen_identifications wi ON wi.specimen_reference_id = sr.id AND wi.workspace_id = ?
    ${workspaceOnly ? "JOIN species s ON s.id = wi.species_id" : ""}` : "";
  const termColumns = terms.map((_, index) => `term_${index}`);
  const matchFields = (columns) => columns.map((field) => `${field} LIKE ? ESCAPE '!'`).join(" OR ");
  // Every workspace is accessible to taxonomy admins. EXISTS keeps one row per
  // voucher, even when several identifications match before the result limit.
  const speciesMatch = workspaceOnly ? matchFields(speciesFields) : `EXISTS (
    SELECT 1 FROM workspace_specimen_identifications matching_identification
    JOIN species s ON s.id = matching_identification.species_id
    WHERE matching_identification.specimen_reference_id = sr.id AND (${matchFields(speciesFields)})
  )`;
  const termMatches = termColumns.map((column) => `(${matchFields(fields)} OR ${speciesMatch}) AS ${column}`);
  const params = [q, q, ...terms.flatMap((term) => [...fields, ...speciesFields].map(() => `%${term.replace(/[!%_]/g, "!$&")}%`))];
  if (scopeToWorkspace) params.push(workspaceId);
  if (speciesId) params.push(speciesId);
  const candidates = `SELECT sr.*, CASE WHEN CAST(sr.id AS CHAR) = ? OR CAST(sr.gbif_occurrence_key AS CHAR) = ? THEN 1 ELSE 0 END AS exact_match
    ${termMatches.length ? `, ${termMatches.join(", ")}` : ""}
    FROM specimen_references sr ${workspaceJoin} ${speciesId ? "WHERE wi.species_id = ?" : ""}`;

  // The cache has its own connection. Page through registered candidates in
  // result order so external name matches count before applying the result limit.
  const matches = [], external = new Map();
  const pageSize = terms.length ? 100 : limit;
  let cursor, cacheAvailable = true;
  while (matches.length < limit) {
    const conditions = [], pageParams = [...params];
    if (terms.length) {
      const localMatch = termColumns.join(" AND ");
      conditions.push(cacheAvailable ? `((${localMatch}) OR gbif_occurrence_key IS NOT NULL)` : `(${localMatch})`);
    }
    if (cursor) {
      conditions.push("(exact_match < ? OR (exact_match = ? AND id < CAST(? AS UNSIGNED)))");
      pageParams.push(cursor.exact_match, cursor.exact_match, cursor.id);
    }
    const [page] = await db.query(`SELECT vouchers.*, (SELECT COUNT(*) FROM specimen_observations so WHERE so.specimen_reference_id = vouchers.id) AS observation_count
      FROM (${candidates}) AS vouchers
      ${conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""}
      ORDER BY exact_match DESC, id DESC LIMIT ${pageSize}`, pageParams);
    if (!page.length) break;

    let pageTaxonomy;
    if (cacheAvailable) {
      try { pageTaxonomy = await cachedTaxonomy(page); }
      catch { cacheAvailable = false; }
    }
    for (const row of page) {
      const key = optionalId(row.gbif_occurrence_key);
      const taxon = pageTaxonomy?.get(key);
      const names = [taxon?.scientific_name, taxon?.accepted_scientific_name, taxon?.species].filter(Boolean).map((name) => name.toLowerCase());
      const matchesQuery = externalTerms.every((term, index) =>
        Number(row[termColumns[index]]) === 1 || names.some((name) => name.includes(term)));
      if (!matchesQuery) continue;
      matches.push(row);
      if (taxon) external.set(key, taxon);
      if (matches.length === limit) break;
    }
    if (page.length < pageSize) break;
    cursor = page.at(-1);
  }
  return withSpecimenSummary(db, matches, workspaceId, { external });
}

async function annotateCandidates(db, candidates, workspaceId = null) {
  if (!candidates.length) return [];
  const [existing] = await db.query(`SELECT * FROM specimen_references
    WHERE gbif_occurrence_key IN (${candidates.map(() => "?").join(",")})`, candidates.map((candidate) => candidate.gbif_occurrence_key));
  const identifications = await workspaceIdentifications(db, existing.map((row) => String(row.id)), workspaceId);
  const clauses = [], params = [];
  for (const candidate of candidates) {
    if (candidate.col_xr_taxon_key) { clauses.push("col_xr_taxon_key = ?"); params.push(candidate.col_xr_taxon_key); }
    if (candidate.gbif_taxon_key) { clauses.push("gbif_taxon_key = ?"); params.push(candidate.gbif_taxon_key); }
    if (candidate.genus && candidate.specific_epithet) {
      clauses.push("(LOWER(genus) = LOWER(?) AND LOWER(specific_epithet) = LOWER(?) AND species_status = 'published')");
      params.push(candidate.genus, candidate.specific_epithet);
    }
  }
  const [species] = clauses.length ? await db.query(`SELECT * FROM species WHERE ${clauses.join(" OR ")}`, params) : [[]];
  return candidates.map((candidate) => {
    const byCol = candidate.col_xr_taxon_key && species.find((row) => String(row.col_xr_taxon_key) === candidate.col_xr_taxon_key);
    const byGbif = candidate.gbif_taxon_key && species.find((row) => String(row.gbif_taxon_key) === candidate.gbif_taxon_key);
    const byName = candidate.genus && candidate.specific_epithet ? species.filter((row) => row.species_status === "published" && row.genus.toLowerCase() === candidate.genus.toLowerCase() && row.specific_epithet?.toLowerCase() === candidate.specific_epithet.toLowerCase()) : [];
    const suggestion = byCol || byGbif || (byName.length === 1 ? byName[0] : null);
    const match = byCol ? "col_xr_taxon_key" : byGbif ? "gbif_taxon_key" : suggestion ? "scientific_name" : null;
    const specimen = existing.find((row) => String(row.gbif_occurrence_key) === candidate.gbif_occurrence_key);
    return { ...candidate, existing_specimen_id: specimen ? String(specimen.id) : null,
      existing_specimen: specimen ? serializeSpecimen(specimen) : null,
      workspace_identification: specimen ? identifications.find((row) => row.specimen_reference_id === String(specimen.id)) || null : null,
      species_suggestion: suggestion ? serializeSpecies(suggestion) : null, species_match: match };
  });
}

async function resolveGbifIdentification(db, candidate) {
  const [annotated] = await annotateCandidates(db, [candidate]);
  if (annotated.species_suggestion) return annotated.species_suggestion;

  let colId = candidate.col_xr_taxon_key;
  const { genus, specific_epithet } = candidate;
  if (!colId && genus && specific_epithet) {
    const name = `${genus} ${specific_epithet}`;
    const matches = (await gbifTaxonomy.search(name, "SPECIES")).filter((taxon) =>
      taxon.importable && `${taxon.genus} ${taxon.specific_epithet}`.toLowerCase() === name.toLowerCase());
    if (matches.length === 1) colId = matches[0].col_xr_taxon_key;
  }
  return colId ? gbifTaxonomy.resolveSpecies(colId) : null;
}

async function suggestSpecimenIdentification(db, specimen, workspaceId) {
  // All taxonomy admins can curate all workspaces under the current access policy.
  const [identifications] = await db.query(`SELECT s.*, w.id AS source_workspace_id, w.name AS source_workspace_name
    FROM workspace_specimen_identifications wi
    JOIN workspaces w ON w.id = wi.workspace_id
    JOIN species s ON s.id = wi.species_id
    WHERE wi.specimen_reference_id = ?
    ORDER BY w.name, w.id`, [specimen.id]);
  if (identifications.some((row) => String(row.source_workspace_id) === workspaceId)) return null;

  const bySpecies = new Map();
  for (const { source_workspace_id, source_workspace_name, ...species } of identifications) {
    const id = String(species.id);
    if (!bySpecies.has(id)) bySpecies.set(id, { species: serializeSpecies(species), workspaces: [] });
    bySpecies.get(id).workspaces.push({ id: String(source_workspace_id), name: source_workspace_name });
  }
  const alternatives = [...bySpecies.values()];
  if (alternatives.length === 1) return { source: "workspace", species: alternatives[0].species, alternatives };
  if (alternatives.length > 1) return { source: "conflict", species: null, alternatives };

  if (!specimen.gbif_occurrence_key) return null;
  try {
    const candidate = await gbifSpecimens.resolveOccurrence(String(specimen.gbif_occurrence_key));
    const species = await resolveGbifIdentification(db, candidate);
    return species ? { source: "gbif", species, alternatives: [] } : null;
  } catch (failure) {
    // External lookup failures leave manual selection available.
    if (failure.status) return null;
    throw failure;
  }
}

module.exports = { annotateCandidates, resolveGbifIdentification, searchSpecimens, serializeSpecimen, suggestSpecimenIdentification, withSpecimenSummary };
