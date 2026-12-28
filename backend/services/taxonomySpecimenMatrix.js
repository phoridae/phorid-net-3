const { charactersWithStates } = require("./taxonomyCharacters");
const { specimenObservationDetails } = require("./taxonomyProvenance");
const { serializeSpecimen } = require("./taxonomySpecimens");

function speciesSummary(id, { genus, specific_epithet, working_name, species_status }) {
  return { id: String(id), genus, specific_epithet, working_name, species_status };
}

async function specimenMatrix(db, workspaceId, { speciesId, page, pageSize }) {
  const [[workspace]] = await db.query("SELECT id, name FROM workspaces WHERE id = CAST(? AS UNSIGNED)", [workspaceId]);
  if (!workspace) return null;

  const identificationFilter = `WHERE wi.workspace_id = CAST(? AS UNSIGNED)
    ${speciesId ? "AND wi.species_id = CAST(? AS UNSIGNED)" : ""}`;
  const filterParams = speciesId ? [workspaceId, speciesId] : [workspaceId];
  const [[species], [definitions], [vouchers], [totals]] = await Promise.all([
    db.query(`SELECT s.id, s.genus, s.specific_epithet, s.working_name, s.species_status
      FROM workspace_species ws JOIN species s ON s.id = ws.species_id
      WHERE ws.workspace_id = CAST(? AS UNSIGNED)
      ORDER BY ws.display_order, s.genus, s.specific_epithet, s.working_name, s.id`, [workspaceId]),
    db.query(`SELECT c.*, wc.display_order FROM workspace_characters wc
      JOIN characters c ON c.id = wc.character_id
      WHERE wc.workspace_id = CAST(? AS UNSIGNED) ORDER BY wc.display_order, c.name, c.id`, [workspaceId]),
    db.query(`SELECT sr.*, wi.species_id, wi.identified_by_uid, wi.notes AS identification_notes,
        wi.created_at AS identification_created_at, wi.updated_at AS identification_updated_at,
        s.genus, s.specific_epithet, s.working_name, s.species_status
      FROM workspace_specimen_identifications wi
      JOIN specimen_references sr ON sr.id = wi.specimen_reference_id
      JOIN species s ON s.id = wi.species_id
      ${identificationFilter} ORDER BY wi.specimen_reference_id LIMIT ? OFFSET ?`,
    [...filterParams, pageSize, (page - 1) * pageSize]),
    db.query(`SELECT COUNT(*) AS total FROM workspace_specimen_identifications wi ${identificationFilter}`, filterParams),
  ]);
  const specimens = vouchers.map((row) => ({
    ...serializeSpecimen(row),
    workspace_identification: {
      workspace_id: workspaceId,
      specimen_reference_id: String(row.id),
      species_id: String(row.species_id),
      species: speciesSummary(row.species_id, row),
      identified_by_uid: row.identified_by_uid,
      notes: row.identification_notes,
      created_at: row.identification_created_at,
      updated_at: row.identification_updated_at,
    },
  }));
  const [characters, observations] = await Promise.all([
    charactersWithStates(db, definitions),
    matrixObservations(db, specimens, definitions),
  ]);
  return {
    workspace: { id: String(workspace.id), name: workspace.name },
    species: species.map((row) => speciesSummary(row.id, row)),
    specimens,
    characters,
    observations,
    pagination: { page, page_size: pageSize, total_specimens: Number(totals[0].total) },
  };
}

async function matrixObservations(db, specimens, characters) {
  if (!specimens.length || !characters.length) return [];
  const specimenIds = specimens.map((row) => row.id);
  const characterIds = characters.map((row) => row.id);
  const ids = (values) => values.map(() => "CAST(? AS UNSIGNED)").join(", ");
  const [observations] = await db.query(`SELECT so.*, EXISTS (
      SELECT 1 FROM character_observation_specimen_evidence e WHERE e.specimen_observation_id = so.id
    ) AS evidence_linked FROM specimen_observations so
    WHERE so.specimen_reference_id IN (${ids(specimenIds)}) AND so.character_id IN (${ids(characterIds)})
    ORDER BY so.id`, [...specimenIds, ...characterIds]);
  const details = await specimenObservationDetails(db, observations);
  return details.map(({ states, evidence_linked, ...observation }) => ({
    ...observation, state_ids: states.map((state) => state.id), evidence_linked: Number(evidence_linked) === 1,
  }));
}

module.exports = { specimenMatrix };
