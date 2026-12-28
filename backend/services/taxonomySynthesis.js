const { parseSpecimenBound, formatSpecimenMeasurement } = require("../../frontend/src/utils/specimenMeasurement");
const { charactersWithStates } = require("./taxonomyCharacters");
const { specimenObservationDetails } = require("./taxonomyProvenance");
const { serializeSpecimen } = require("./taxonomySpecimens");

const placeholders = (ids) => ids.map(() => "CAST(? AS UNSIGNED)").join(", ");
const pairKey = (specimenId, characterId) => `${specimenId}:${characterId}`;

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

async function synthesisCandidates(db, workspaceId, speciesId, selection, forUpdate = false) {
  const lock = forUpdate ? " FOR UPDATE" : "";
  const [[workspace]] = await db.query(`SELECT * FROM workspaces WHERE id = CAST(? AS UNSIGNED)${lock}`, [workspaceId]);
  if (!workspace) fail(404, "Workspace not found");
  const [[species]] = await db.query(`SELECT s.* FROM workspace_species ws JOIN species s ON s.id = ws.species_id
    WHERE ws.workspace_id = CAST(? AS UNSIGNED) AND ws.species_id = CAST(? AS UNSIGNED)${lock}`, [workspaceId, speciesId]);
  if (!species) fail(404, "Species is not a member of this workspace");

  const selectedSpecimens = selection?.specimen_reference_ids;
  const specimenFilter = selectedSpecimens ? `AND wi.specimen_reference_id IN (${placeholders(selectedSpecimens)})` : "";
  const [vouchers] = selectedSpecimens?.length === 0 ? [[]] : await db.query(`SELECT sr.*,
      wi.identified_by_uid, wi.notes AS identification_notes, wi.created_at AS identification_created_at,
      wi.updated_at AS identification_updated_at
    FROM workspace_specimen_identifications wi JOIN specimen_references sr ON sr.id = wi.specimen_reference_id
    WHERE wi.workspace_id = CAST(? AS UNSIGNED) AND wi.species_id = CAST(? AS UNSIGNED) ${specimenFilter}
    ORDER BY wi.specimen_reference_id${lock}`, [workspaceId, speciesId, ...(selectedSpecimens || [])]);
  if (selectedSpecimens && vouchers.length !== selectedSpecimens.length) {
    fail(400, "Every selected specimen must currently be identified as this species in the workspace");
  }

  const selectedCharacters = selection?.character_ids;
  const characterFilter = selectedCharacters ? `AND wc.character_id IN (${placeholders(selectedCharacters)})` : "";
  const [definitions] = selectedCharacters?.length === 0 ? [[]] : await db.query(`SELECT c.*, wc.display_order
    FROM workspace_characters wc JOIN characters c ON c.id = wc.character_id
    WHERE wc.workspace_id = CAST(? AS UNSIGNED) ${characterFilter}
    ORDER BY wc.display_order, c.name, c.id${lock}`, [workspaceId, ...(selectedCharacters || [])]);
  if (selectedCharacters && definitions.length !== selectedCharacters.length) fail(400, "Every selected character must belong to this workspace");

  const specimenIds = vouchers.map(({ id }) => String(id));
  const characterIds = definitions.map(({ id }) => String(id));
  const [assertions] = specimenIds.length && characterIds.length ? await db.query(`SELECT * FROM specimen_observations
    WHERE specimen_reference_id IN (${placeholders(specimenIds)}) AND character_id IN (${placeholders(characterIds)})
    ORDER BY id${lock}`, [...specimenIds, ...characterIds]) : [[]];
  // On save the locked assertion rows also protect their state links against edits.
  const [characters, observations] = await Promise.all([
    charactersWithStates(db, definitions), specimenObservationDetails(db, assertions),
  ]);
  return {
    workspace: { ...workspace, id: workspaceId },
    species: { ...species, id: speciesId, gbif_taxon_key: species.gbif_taxon_key == null ? null : String(species.gbif_taxon_key) },
    specimens: vouchers.map((row) => ({ ...serializeSpecimen(row), workspace_identification: {
      workspace_id: workspaceId, species_id: speciesId, specimen_reference_id: String(row.id),
      identified_by_uid: row.identified_by_uid, notes: row.identification_notes,
      created_at: row.identification_created_at, updated_at: row.identification_updated_at,
    } })),
    characters, observations,
  };
}

function alternatives(names) {
  if (names.length <= 1) return names[0] || "";
  if (names.length === 2) return names.join(" or ");
  return `${names.slice(0, -1).join(", ")}, or ${names.at(-1)}`;
}

function categoricalFrequencies(assertions, states, selectedCount) {
  const scored = new Set();
  const supporters = new Map(states.map(({ id }) => [id, new Set()]));
  for (const { specimen_reference_id, states: observed } of assertions) {
    for (const { id } of observed) {
      scored.add(specimen_reference_id);
      supporters.get(id).add(specimen_reference_id);
    }
  }
  const supported = states.filter(({ id }) => supporters.get(id).size).sort((a, b) => {
    const order = supporters.get(b.id).size - supporters.get(a.id).size || a.display_order - b.display_order;
    return order || (a.id === b.id ? 0 : BigInt(a.id) < BigInt(b.id) ? -1 : 1);
  });
  const hasOverlap = supported.reduce((sum, { id }) => sum + supporters.get(id).size, 0) > scored.size;
  const majority = supported.length > 1 && !hasOverlap && supporters.get(supported[0].id).size * 2 > scored.size;
  const names = supported.map(({ name }) => name);
  const frequencies = supported.map(({ id, name }, index) => ({
    state_id: id, state_name: name, specimen_count: supporters.get(id).size,
    qualifier: majority ? (index === 0 ? "usually" : "sometimes") : null,
  }));
  return {
    selected_specimen_count: selectedCount,
    scored_specimen_count: scored.size,
    has_overlapping_states: hasOverlap,
    state_frequencies: frequencies,
    display: names.length === 0 ? "Unscored" : majority ? `Usually ${names[0]}, sometimes ${alternatives(names.slice(1))}` : alternatives(names),
  };
}

function numericCoverage(assertions) {
  const scored = new Set();
  const missingMin = new Set();
  const missingMax = new Set();
  for (const assertion of assertions) {
    const { specimen_reference_id: id, numeric_min: min, numeric_max: max } = assertion;
    if (min == null && max == null) continue;
    scored.add(id);
    if (min == null) missingMin.add(id);
    if (max == null) missingMax.add(id);
  }
  return {
    scored_specimen_count: scored.size,
    missing_minimum_count: missingMin.size,
    missing_maximum_count: missingMax.size,
    incomplete: missingMin.size > 0 || missingMax.size > 0,
  };
}

function assertedBound(assertion, field) {
  const value = assertion[field];
  const places = assertion[`${field}_decimal_places`];
  const parsed = value == null ? null : parseSpecimenBound(String(value));
  if ((value != null && !parsed) || (places != null && (!parsed || !Number.isInteger(places) || places < 0 || places > 6 || parsed.millionths % 10 ** (6 - places) !== 0))) {
    fail(409, `Specimen observation #${assertion.id} has an invalid numeric bound or precision`);
  }
  return parsed && { ...parsed, places };
}

function extreme(current, candidate, direction) {
  if (!candidate) return current;
  if (!current) return candidate;
  if (candidate.millionths === current.millionths) {
    // An unknown scale wins ties. Otherwise prefer the least precise reported bound.
    return (candidate.places ?? -1) < (current.places ?? -1) ? candidate : current;
  }
  return direction * (candidate.millionths - current.millionths) > 0 ? candidate : current;
}

function numericSynthesis(assertions, unit) {
  let min = null;
  let max = null;
  for (const assertion of assertions) {
    const lower = assertedBound(assertion, "numeric_min");
    const upper = assertedBound(assertion, "numeric_max");
    if (lower && upper && lower.millionths > upper.millionths) fail(409, `Specimen observation #${assertion.id} has reversed numeric bounds`);
    min = extreme(min, lower, -1);
    max = extreme(max, upper, 1);
  }
  const measurement = {
    numeric_min: min ? Number(min.value) : null,
    numeric_max: max ? Number(max.value) : null,
    numeric_min_decimal_places: min?.places ?? null,
    numeric_max_decimal_places: max?.places ?? null,
  };
  const coverage = numericCoverage(assertions);
  const invalid = min && max && min.millionths > max.millionths;
  const display = invalid ? null : coverage.scored_specimen_count === 0 ? "Unscored"
    : `${formatSpecimenMeasurement(measurement, unit)}${coverage.incomplete ? " (incomplete bounds)" : ""}`;
  return { ...measurement, numeric_coverage: coverage, display, invalid: Boolean(invalid) };
}

function calculateSynthesis(candidates, selection) {
  const specimenIds = candidates.specimens.map(({ id }) => id);
  const eligibleSpecimens = new Set(specimenIds);
  const eligibleCharacters = new Set(candidates.characters.map(({ id }) => id));
  const assertionsByPair = new Map();
  for (const assertion of candidates.observations) {
    const key = pairKey(assertion.specimen_reference_id, assertion.character_id);
    if (!assertionsByPair.has(key)) assertionsByPair.set(key, []);
    assertionsByPair.get(key).push(assertion);
  }
  const choices = new Map();
  for (const { specimen_reference_id, character_id, specimen_observation_id } of selection.evidence || []) {
    if (!eligibleSpecimens.has(specimen_reference_id) || !eligibleCharacters.has(character_id)) fail(400, "Evidence choices must use selected specimens and characters");
    const key = pairKey(specimen_reference_id, character_id);
    if (choices.has(key)) fail(400, "Choose at most one assertion per specimen and character");
    const assertion = specimen_observation_id === null ? null : assertionsByPair.get(key)?.find(({ id }) => id === specimen_observation_id);
    if (assertion === undefined) fail(400, "The selected assertion does not belong to this specimen and character");
    choices.set(key, assertion);
  }

  const unresolved = [];
  const invalidNumericRanges = [];
  const characters = candidates.characters.map((character) => {
    const assertions = [];
    const excluded = [];
    const unscored = [];
    const pending = [];
    const stateIds = new Set(character.states.map(({ id }) => id));
    for (const specimenId of specimenIds) {
      const key = pairKey(specimenId, character.id);
      const available = assertionsByPair.get(key) || [];
      const choice = choices.get(key);
      if (choice === null) { excluded.push(specimenId); continue; }
      if (choice === undefined && available.length > 1) {
        unresolved.push({ specimen_reference_id: specimenId, character_id: character.id, specimen_observation_ids: available.map(({ id }) => id) });
        pending.push(specimenId);
        continue;
      }
      const assertion = choice || available[0];
      if (assertion) assertions.push(assertion);
      if (character.data_type === "categorical") {
        if (assertion?.states.some(({ id }) => !stateIds.has(id))) fail(409, `Specimen observation #${assertion.id} contains a state from a different character`);
        if (!assertion?.states.length) unscored.push(specimenId);
      } else if (assertion?.numeric_min == null && assertion?.numeric_max == null) unscored.push(specimenId);
    }
    const evidence = assertions.map(({ id, specimen_reference_id }) => ({ specimen_observation_id: id, specimen_reference_id }));
    const common = {
      character, evidence, selected_specimen_count: specimenIds.length,
      included_specimen_ids: evidence.map(({ specimen_reference_id }) => specimen_reference_id),
      excluded_specimen_ids: excluded, unscored_specimen_ids: unscored,
      unresolved_specimen_ids: pending,
    };
    if (character.data_type === "categorical") {
      const summary = categoricalFrequencies(assertions, character.states, specimenIds.length);
      return { ...common, ...summary, state_ids: summary.state_frequencies.map(({ state_id }) => state_id) };
    }
    const { invalid, ...summary } = numericSynthesis(assertions, character.unit);
    if (invalid) invalidNumericRanges.push({ character_id: character.id, reason: "Known minimum is greater than known maximum" });
    return { ...common, ...summary, scored_specimen_count: summary.numeric_coverage.scored_specimen_count };
  });
  return {
    status: "preview", workspace: candidates.workspace, species: candidates.species,
    selected_specimen_ids: specimenIds, characters,
    unscored_character_ids: characters.filter((score) => score.scored_specimen_count === 0 && !score.unresolved_specimen_ids.length).map(({ character }) => character.id),
    unresolved_competing_assertions: unresolved, invalid_numeric_ranges: invalidNumericRanges,
    can_save: unresolved.length === 0 && invalidNumericRanges.length === 0,
  };
}

module.exports = { synthesisCandidates, calculateSynthesis, categoricalFrequencies, numericCoverage };
