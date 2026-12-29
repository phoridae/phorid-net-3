const { charactersWithStates } = require("./taxonomyCharacters");
const { categoricalFrequencies } = require("./taxonomySynthesis");
const { formatSpecimenMeasurement } = require("../../frontend/src/utils/specimenMeasurement");

const placeholders = (ids) => ids.map(() => "CAST(? AS UNSIGNED)").join(", ");
const stringIds = (row, keys) => {
  const serialized = { ...row };
  for (const key of keys) serialized[key] = String(row[key]);
  return serialized;
};

const descriptionColumns = `sd.id, sd.species_id, sd.workspace_id, sd.sex_scope, sd.interpretation_label,
  s.genus, s.specific_epithet, s.working_name, s.species_status, w.name AS workspace_name,
  (SELECT COUNT(*) FROM description_specimens ds WHERE ds.description_id = sd.id) AS specimens_examined_count,
  (SELECT COUNT(*) FROM character_observations co
    JOIN characters definition ON definition.id = co.character_id
    WHERE co.description_id = sd.id AND (
      (definition.data_type = 'numeric_range' AND (co.numeric_min IS NOT NULL OR co.numeric_max IS NOT NULL)) OR
      (definition.data_type = 'categorical' AND EXISTS (SELECT 1 FROM observation_states os WHERE os.observation_id = co.id))
    )) AS scored_characters_count`;
const descriptionJoin = `FROM species_descriptions sd
  JOIN species s ON s.id = sd.species_id JOIN workspaces w ON w.id = sd.workspace_id`;
const descriptionOrder = "ORDER BY s.genus, s.specific_epithet, s.working_name, s.id, sd.id";
const describe = (row) => ({
  ...stringIds(row, ["id", "species_id", "workspace_id"]),
  specimens_examined_count: Number(row.specimens_examined_count),
  scored_characters_count: Number(row.scored_characters_count),
});

function contains(value) {
  return `%${value.replace(/[!%_]/g, "!$&")}%`;
}

async function descriptionOptions(db, { workspaceId, name, sexScope, label, page, pageSize }) {
  const conditions = [], params = [];
  if (workspaceId) {
    conditions.push("sd.workspace_id = CAST(? AS UNSIGNED)");
    params.push(workspaceId);
  }
  if (sexScope) {
    conditions.push("sd.sex_scope = ?");
    params.push(sexScope);
  }
  if (label) {
    conditions.push("sd.interpretation_label LIKE ? ESCAPE '!'");
    params.push(contains(label));
  }
  for (const term of name.split(/\s+/).filter(Boolean).slice(0, 8)) {
    conditions.push("(s.genus LIKE ? ESCAPE '!' OR s.specific_epithet LIKE ? ESCAPE '!' OR s.working_name LIKE ? ESCAPE '!')");
    params.push(contains(term), contains(term), contains(term));
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const [[rows], [[total]]] = await Promise.all([
    db.query(`SELECT ${descriptionColumns} ${descriptionJoin} ${where} ${descriptionOrder}
      LIMIT ? OFFSET ?`, [...params, pageSize, (page - 1) * pageSize]),
    db.query(`SELECT COUNT(*) AS count ${descriptionJoin} ${where}`, params),
  ]);
  return { descriptions: rows.map(describe), pagination: { page, page_size: pageSize, total_descriptions: Number(total.count) } };
}

async function sourcePublications(db, query) {
  const term = contains(query);
  const [rows] = await db.query(`SELECT id, short_label, citation FROM publications
    WHERE short_label LIKE ? ESCAPE '!' OR citation LIKE ? ESCAPE '!'
    ORDER BY short_label, id LIMIT 30`, [term, term]);
  return rows.map((row) => stringIds(row, ["id"]));
}

async function previewSelection(db, descriptionIds, characterIds) {
  const [[rows], [observations], [evidence]] = descriptionIds.length ? await Promise.all([
    db.query(`SELECT ${descriptionColumns} ${descriptionJoin}
      WHERE sd.id IN (${placeholders(descriptionIds)}) ${descriptionOrder}`, descriptionIds),
    db.query(`SELECT co.id, co.description_id, co.character_id, c.data_type, co.numeric_min, co.numeric_max,
        co.numeric_min_decimal_places, co.numeric_max_decimal_places, os.state_id
      FROM character_observations co JOIN characters c ON c.id = co.character_id
      LEFT JOIN observation_states os ON os.observation_id = co.id AND os.character_id = co.character_id
      WHERE co.description_id IN (${placeholders(descriptionIds)})`, descriptionIds),
    db.query(`SELECT e.character_observation_id, e.specimen_reference_id, sos.state_id
      FROM character_observation_specimen_evidence e
      JOIN specimen_observation_states sos ON sos.specimen_observation_id = e.specimen_observation_id
      WHERE e.description_id IN (${placeholders(descriptionIds)})`, descriptionIds),
  ]) : [[[]], [[]], [[]]];

  const byObservation = new Map();
  for (const row of observations) {
    if (row.data_type === "categorical" ? row.state_id == null : row.numeric_min == null && row.numeric_max == null) continue;
    const observationId = String(row.id);
    if (!byObservation.has(observationId)) byObservation.set(observationId, { ...row, state_ids: new Set() });
    if (row.state_id != null) byObservation.get(observationId).state_ids.add(String(row.state_id));
  }
  const ids = [...new Set([...characterIds, ...[...byObservation.values()].map((row) => String(row.character_id))])];
  const [definitions] = ids.length
    ? await db.query(`SELECT * FROM characters WHERE id IN (${placeholders(ids)}) ORDER BY name, id`, ids) : [[]];
  const characters = await charactersWithStates(db, definitions);
  const byCharacter = new Map(characters.map((character) => [character.id, character]));
  const descriptions = rows.map((row) => ({ ...describe(row), observations: [] }));
  const byDescription = new Map(descriptions.map((description) => [description.id, description]));
  const supporting = new Map();
  for (const row of evidence) {
    const observationId = String(row.character_observation_id);
    if (!supporting.has(observationId)) supporting.set(observationId, []);
    supporting.get(observationId).push({ specimen_reference_id: String(row.specimen_reference_id), states: [{ id: String(row.state_id) }] });
  }

  for (const [observationId, row] of byObservation) {
    const character = byCharacter.get(String(row.character_id));
    const description = byDescription.get(String(row.description_id));
    if (character.data_type === "categorical") {
      const states = character.states.filter(({ id }) => row.state_ids.has(id));
      const linked = supporting.get(observationId) || [];
      const linkedIds = new Set(linked.flatMap((entry) => entry.states.map(({ id }) => id)));
      // Frequency wording is valid only when linked evidence agrees with the stored states.
      const summary = linkedIds.size === states.length && states.every(({ id }) => linkedIds.has(id))
        ? categoricalFrequencies(linked, states, description.specimens_examined_count).display
        : states.map(({ name }) => name).join(", ");
      description.observations.push({ character_id: character.id, state_ids: states.map(({ id }) => id), display: summary });
    } else {
      const min = row.numeric_min == null ? null : Number(row.numeric_min);
      const max = row.numeric_max == null ? null : Number(row.numeric_max);
      description.observations.push({
        character_id: character.id, numeric_min: min, numeric_max: max,
        numeric_min_decimal_places: row.numeric_min_decimal_places, numeric_max_decimal_places: row.numeric_max_decimal_places,
        display: formatSpecimenMeasurement({ ...row, numeric_min: min, numeric_max: max }, character.unit),
      });
    }
  }
  return { descriptions, characters };
}

module.exports = { descriptionOptions, sourcePublications, previewSelection, placeholders };
