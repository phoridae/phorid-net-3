// Explicit provenance reads only. Evidence links never generate synthesized scores.
const { serializeSpecimen } = require("./taxonomySpecimens");
const id = (value) => value == null ? null : String(value);
const idPlaceholders = (ids) => ids.map(() => "CAST(? AS UNSIGNED)").join(",");
function serialize(row) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key,
    value != null && (key === "id" || key.endsWith("_id") || key.endsWith("_key")) ? String(value) : value,
  ]));
}
async function rows(db, sql, params = []) { return (await db.query(sql, params))[0]; }
async function selectIds(db, table, ids) {
  if (!ids.length) return [];
  return rows(db, `SELECT * FROM ${table} WHERE id IN (${idPlaceholders(ids)}) ORDER BY id`, ids);
}
const indexed = (values) => new Map(values.map((row) => [id(row.id), serialize(row)]));

async function specimenObservationDetails(db, observations) {
  if (!observations.length) return [];
  const observationIds = observations.map((row) => id(row.id));
  const [publications, states] = await Promise.all([
    selectIds(db, "publications", [...new Set(observations.map((row) => id(row.source_publication_id)).filter(Boolean))]),
    rows(db, `SELECT cs.*, sos.specimen_observation_id FROM specimen_observation_states sos
      JOIN character_states cs ON cs.id = sos.state_id AND cs.character_id = sos.character_id
      WHERE sos.specimen_observation_id IN (${idPlaceholders(observationIds)}) ORDER BY cs.display_order, cs.name, cs.id`, observationIds),
  ]);
  const publicationMap = indexed(publications);
  const statesByObservation = new Map();
  for (const { specimen_observation_id, ...state } of states) {
    const key = id(specimen_observation_id);
    if (!statesByObservation.has(key)) statesByObservation.set(key, []);
    statesByObservation.get(key).push(serialize(state));
  }
  return observations.map((row) => ({
    ...serialize(row),
    numeric_min: row.numeric_min == null ? null : Number(row.numeric_min),
    numeric_max: row.numeric_max == null ? null : Number(row.numeric_max),
    numeric_min_decimal_places: row.numeric_min_decimal_places == null ? null : Number(row.numeric_min_decimal_places),
    numeric_max_decimal_places: row.numeric_max_decimal_places == null ? null : Number(row.numeric_max_decimal_places),
    source_publication: publicationMap.get(id(row.source_publication_id)) || null,
    states: statesByObservation.get(id(row.id)) || [],
  }));
}

async function specimenObservations(db, ids) {
  const observations = await selectIds(db, "specimen_observations", ids);
  const [specimens, characters, details] = await Promise.all([
    selectIds(db, "specimen_references", [...new Set(observations.map((row) => id(row.specimen_reference_id)))]),
    selectIds(db, "characters", [...new Set(observations.map((row) => id(row.character_id)))]),
    specimenObservationDetails(db, observations),
  ]);
  const specimenMap = new Map(specimens.map((row) => [id(row.id), serializeSpecimen(row)]));
  const characterMap = indexed(characters);
  return details.map((row) => {
    const character = characterMap.get(row.character_id);
    const { numeric_min: min, numeric_max: max } = row;
    return {
      ...row,
      numeric_range: min != null || max != null ? { min, max, unit: character.unit } : null,
      specimen_reference: specimenMap.get(row.specimen_reference_id), character,
    };
  });
}

async function descriptionProvenance(db, descriptionId) {
  const [reporting, publicationEvidence, specimenEvidence] = await Promise.all([
    rows(db, `SELECT p.*, dsp.specimen_reference_id, dsp.notes AS association_notes,
      dsp.created_at AS association_created_at FROM description_specimen_publications dsp
      JOIN publications p ON p.id = dsp.publication_id WHERE dsp.description_id = ? ORDER BY p.short_label, p.id`, [descriptionId]),
    rows(db, `SELECT p.*, cop.character_observation_id, cop.notes AS association_notes,
      cop.created_at AS association_created_at FROM character_observation_publications cop
      JOIN character_observations co ON co.id = cop.character_observation_id
      JOIN publications p ON p.id = cop.publication_id WHERE co.description_id = ? ORDER BY p.short_label, p.id`, [descriptionId]),
    rows(db, "SELECT * FROM character_observation_specimen_evidence WHERE description_id = ? ORDER BY specimen_observation_id", [descriptionId]),
  ]);
  const assertions = indexed(await specimenObservations(db, [...new Set(specimenEvidence.map((row) => id(row.specimen_observation_id)))]));
  const materialPublications = new Map(), observationPublications = new Map(), observationSpecimens = new Map();
  function add(map, key, value) {
    if (!map.has(id(key))) map.set(id(key), []);
    map.get(id(key)).push(value);
  }
  for (const { specimen_reference_id, ...publication } of reporting) add(materialPublications, specimen_reference_id, serialize(publication));
  for (const { character_observation_id, ...publication } of publicationEvidence) add(observationPublications, character_observation_id, serialize(publication));
  for (const link of specimenEvidence) {
    add(observationSpecimens, link.character_observation_id, {
      ...assertions.get(id(link.specimen_observation_id)),
      association_notes: link.notes, association_created_at: link.created_at,
    });
  }
  return { materialPublications, observationPublications, observationSpecimens };
}

module.exports = { specimenObservations, specimenObservationDetails, descriptionProvenance };
