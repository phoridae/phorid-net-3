const { after, beforeEach, test } = require("node:test");
const assert = require("node:assert/strict");
const { createTaxonomyFixture } = require("./fixtures/taxonomyRouteFixture");

const { db, request, query, reset, close } = createTaxonomyFixture();
const readRouter = require("../routes/taxonomy");
const keyRouter = require("../routes/keys");
const scope = "/workspaces/1/species/1";
const previewUrl = `${scope}/synthesis-preview`;
const createUrl = `${scope}/descriptions`;
const regenerateUrl = (id) => `${createUrl}/${id}/synthesis`;

beforeEach(() => reset());
after(close);

function expectStatus(result, status) {
  assert.equal(result.status, status, result.error?.message || JSON.stringify(result.body));
  return result.body;
}
async function voucher(workspaceId = "1", speciesId = "1", fields = {}) {
  const result = await request("POST", "/specimen-references", { reference_type: "local", workspace_id: workspaceId, species_id: speciesId, ...fields });
  return expectStatus(result, 201).id;
}
async function score(specimenId, characterId, fields, token) {
  const result = await request("POST", `/specimen-references/${specimenId}/observations`, { character_id: characterId, ...fields }, token);
  return expectStatus(result, 201).id;
}
const states = (specimenId, stateIds, token) => score(specimenId, "1", { state_ids: stateIds }, token);
const bounds = (specimenId, min, max = min) => score(specimenId, "2", { numeric_min: min, numeric_max: max });
const selection = (specimenIds, characterIds = ["1", "2"], extra = {}) => ({ specimen_reference_ids: specimenIds, character_ids: characterIds, ...extra });
const choose = (specimenId, characterId, observationId) => ({ specimen_reference_id: specimenId, character_id: characterId, specimen_observation_id: observationId });
const detail = async (id) => expectStatus(await request("GET", `/descriptions/${id}`, undefined, "admin", readRouter), 200);
const byCharacter = (description, id) => description.character_observations.find(({ character }) => character.id === id);

test("candidates expose eligible exact IDs, source attribution, states and precision without GBIF access", async (t) => {
  const specimen = await voucher("1", "1", { specimen_label: "Examined voucher" });
  const otherWorkspace = await voucher("2");
  const otherSpecies = expectStatus(await request("POST", "/species", { genus: "Testphora", specific_epithet: "beta" }), 201).id;
  const otherVoucher = await voucher("1", otherSpecies);
  const namesake = expectStatus(await request("POST", "/characters", { name: "Setae" }), 201).id;
  await request("POST", "/workspaces/2/characters", { character_id: namesake });
  const categorical = await states(specimen, ["1", "2"]);
  await query("INSERT INTO publications (id, citation) VALUES (1, 'Voucher report')");
  const numeric = await score(specimen, "2", { numeric_min: "3.00", numeric_max: "3.50", observation_basis: "publication",
    observed_by_uid: "taxonomist-b", source_publication_id: "1", attribution_text: "Figure 2" }, "other-admin");
  await score(specimen, namesake, { state_ids: [] });
  await states(otherWorkspace, ["1"]);
  await states(otherVoucher, ["1"]);
  const fetch = t.mock.method(global, "fetch", () => { throw new Error("Unexpected external request"); });
  const result = expectStatus(await request("GET", `${scope}/synthesis-candidates`), 200);
  assert.equal(result.workspace.name, "Canada");
  assert.equal(result.species.specific_epithet, "alpha");
  assert.deepEqual(result.specimens.map(({ id }) => id), [specimen]);
  assert.equal(result.specimens[0].workspace_identification.species_id, "1");
  assert.deepEqual(result.characters.map(({ id }) => id), ["1", "2"]);
  assert.equal(result.characters[1].unit, "mm");
  assert.deepEqual(result.observations.map(({ id }) => id), [categorical, numeric]);
  assert.deepEqual(result.observations[0].states.map(({ id }) => id), ["1", "2"]);
  assert.equal(result.observations[1].observed_by_uid, "taxonomist-b");
  assert.equal(result.observations[1].source_publication.citation, "Voucher report");
  assert.equal(result.observations[1].attribution_text, "Figure 2");
  assert.equal(result.observations[1].numeric_max_decimal_places, 2);
  assert.equal(fetch.mock.callCount(), 0);
});

test("preview is read-only and defaults single assertions while preserving missing scores and exact competing choices", async (t) => {
  const a = await voucher(), b = await voucher(), c = await voucher();
  const first = await states(a, ["1"]);
  const second = await states(a, ["2"], "other-admin");
  const unknown = await states(b, []);
  const typed = selection([a, b, c]);
  const sql = t.mock.method(db, "query");
  const ambiguous = expectStatus(await request("POST", previewUrl, typed), 200);
  assert.equal(ambiguous.status, "preview");
  assert.equal(ambiguous.can_save, false);
  assert.deepEqual(ambiguous.unresolved_competing_assertions, [{ specimen_reference_id: a, character_id: "1", specimen_observation_ids: [first, second] }]);
  assert.deepEqual(ambiguous.unscored_character_ids, ["2"]);
  const excluded = expectStatus(await request("POST", previewUrl, { ...typed, evidence: [choose(a, "1", null)] }), 200);
  assert.deepEqual(excluded.characters[0].excluded_specimen_ids, [a]);
  assert.deepEqual(excluded.characters[0].unscored_specimen_ids, [b, c]);
  assert.deepEqual(excluded.characters[0].evidence, [{ specimen_observation_id: unknown, specimen_reference_id: b }]);
  const resolved = expectStatus(await request("POST", previewUrl, { ...typed, evidence: [choose(a, "1", first)] }), 200);
  assert.equal(resolved.can_save, true);
  assert.equal(resolved.characters[0].display, "Bare");
  assert.equal(resolved.characters[0].selected_specimen_count, 3);
  assert.equal(resolved.characters[0].scored_specimen_count, 1);
  assert.deepEqual(resolved.characters[0].included_specimen_ids, [a, b]);
  assert.equal(sql.mock.calls.every(({ arguments: [statement] }) => /^SELECT\b/.test(statement.trim())), true);
  expectStatus(await request("POST", createUrl, typed), 409);
  assert.equal((await query("SELECT COUNT(*) AS count FROM species_descriptions"))[0].count, 2);
});

test("numeric synthesis preserves extreme precision, zero, ties and incomplete endpoint coverage", async () => {
  const a = await voucher(), b = await voucher(), c = await voucher(), missing = await voucher();
  const lower = await bounds(a, "3.00", "3.20");
  await bounds(b, "3.0", "3.4");
  const upper = await bounds(c, "3.50");
  const preview = async (ids, extra) => expectStatus(await request("POST", previewUrl, selection(ids, ["2"], extra)), 200).characters[0];
  const complete = await preview([a, b, c, missing]);
  assert.equal(complete.display, "3.0–3.50 mm");
  assert.deepEqual([complete.numeric_min_decimal_places, complete.numeric_max_decimal_places], [1, 2]);
  assert.deepEqual(complete.unscored_specimen_ids, [missing]);
  assert.equal(complete.scored_specimen_count, 3);
  assert.equal((await preview([c])).display, "3.50 mm");
  assert.equal((await preview([missing])).display, "Unscored");
  assert.deepEqual((await preview([a, c])).evidence.map(({ specimen_observation_id }) => specimen_observation_id), [lower, upper]);

  const zero = await voucher(), open = await voucher(), legacy = await voucher();
  await bounds(zero, "0.00", null);
  await bounds(open, null, "4.000001");
  await bounds(legacy, 0, 4);
  const incomplete = await preview([a, zero, open]);
  assert.equal(incomplete.display, "0.00–4.000001 mm (incomplete bounds)");
  assert.deepEqual(incomplete.numeric_coverage, { scored_specimen_count: 3, missing_minimum_count: 1, missing_maximum_count: 1, incomplete: true });
  assert.equal((await preview([zero, legacy])).display, "0–4 mm (incomplete bounds)");
  assert.equal((await preview([zero])).numeric_max, null);
  assert.equal((await preview([open])).numeric_min, null);
  const saved = expectStatus(await request("POST", createUrl, selection([zero], ["2"])), 201);
  const oneSided = byCharacter(await detail(saved.description.id), "2");
  assert.deepEqual(oneSided.numeric_range, { min: 0, max: null, unit: "mm" });
  assert.equal(oneSided.numeric_min_decimal_places, 2);
  assert.equal(oneSided.numeric_max_decimal_places, null);
  assert.equal(oneSided.numeric_display, "Min 0.00 mm (incomplete bounds)");
  await assert.rejects(query("UPDATE character_observations SET numeric_max_decimal_places = 1 WHERE id = ?", [oneSided.id]), /chk_character_observation_max_precision/);
  await assert.rejects(query("UPDATE character_observations SET numeric_min_decimal_places = 7 WHERE id = ?", [oneSided.id]), /chk_character_observation_min_precision/);
  const equal = await voucher();
  await bounds(equal, "3.0", "3.00");
  assert.equal((await preview([equal])).display, "3.0–3.00 mm");

  const crossed = await voucher();
  await bounds(crossed, "5", null);
  const invalid = expectStatus(await request("POST", previewUrl, selection([crossed, open], ["2"])), 200);
  assert.equal(invalid.can_save, false);
  assert.equal(invalid.characters[0].display, null);
  assert.equal(invalid.invalid_numeric_ranges[0].character_id, "2");
  expectStatus(await request("POST", createUrl, selection([crossed, open], ["2"])), 409);
});

test("categorical summaries apply majority and tie rules and count polymorphic specimens once", async () => {
  const a = await voucher(), b = await voucher(), c = await voucher(), d = await voucher(), e = await voucher(), f = await voucher();
  await query("UPDATE character_states SET display_order = 2 WHERE id = 1");
  const third = expectStatus(await request("POST", "/characters/1/states", { name: "Yellow", display_order: 0 }), 201).id;
  await states(a, ["1"]);
  await states(b, ["1"]);
  await states(c, ["2"]);
  await states(d, [third]);
  await states(e, ["1", "2", "1"]);
  await states(f, []);
  const preview = async (ids) => expectStatus(await request("POST", previewUrl, selection(ids, ["1"])), 200).characters[0];
  assert.equal((await preview([a, b])).display, "Bare");
  const tie = await preview([a, c, d]);
  assert.equal(tie.display, "Setose, Yellow, or Bare");
  assert.deepEqual(tie.state_ids, ["2", third, "1"]);
  assert.equal((await preview([a, b, c, d])).display, "Bare, Setose, or Yellow");
  const majority = await preview([a, b, c, f]);
  assert.equal(majority.display, "Usually Bare, sometimes Setose");
  assert.deepEqual(majority.state_frequencies.map(({ specimen_count, qualifier }) => [specimen_count, qualifier]), [[2, "usually"], [1, "sometimes"]]);
  assert.equal(majority.selected_specimen_count, 4);
  assert.equal(majority.scored_specimen_count, 3);
  const overlap = await preview([a, c, e]);
  assert.equal(overlap.has_overlapping_states, true);
  assert.equal(overlap.display, "Setose or Bare");
  assert.deepEqual(overlap.state_frequencies.map(({ specimen_count, qualifier }) => [specimen_count, qualifier]), [[2, null], [2, null]]);
  assert.equal(overlap.scored_specimen_count, 3);
  assert.equal((await preview([f])).display, "Unscored");
});

test("save snapshots evidence and values, explicit regeneration changes them, and historical reads survive reidentification", async () => {
  const a = await voucher(), b = await voucher(), missing = await voucher();
  const oldState = await states(a, ["1"]);
  const oldNumeric = await bounds(a, "3.00", "3.50");
  const payload = selection([a, b, missing], ["1", "2"], { title: "Female morphology", sex_scope: "female", remarks: "Keep this note" });
  const saved = expectStatus(await request("POST", createUrl, payload), 201);
  const id = saved.description.id;
  assert.equal(saved.description.title, "Female morphology");
  assert.equal(saved.description.basis, "new_observations");
  assert.equal(saved.description.prepared_by_uid, "editor");
  assert.equal(saved.synthesis.status, "saved");
  const initial = await detail(id);
  const numeric = byCharacter(initial, "2");
  assert.equal(numeric.numeric_display, "3.00–3.50 mm");
  assert.deepEqual(numeric.specimen_evidence.map(({ id }) => id), [oldNumeric]);
  assert.deepEqual(byCharacter(initial, "1").specimen_evidence.map(({ id }) => id), [oldState]);
  assert.equal(byCharacter(initial, "1").categorical_summary.selected_specimen_count, 3);
  assert.equal(initial.specimen_references.every(({ directly_examined, reported_material_examined }) => !directly_examined && !reported_material_examined), true);
  expectStatus(await request("PATCH", `/specimen-observations/${oldNumeric}`, { numeric_max: "3.5" }), 409);
  expectStatus(await request("DELETE", `/specimen-observations/${oldNumeric}`), 409);

  const competing = await bounds(a, "2.1", "4.500");
  const added = await voucher();
  await bounds(added, "90.00");
  await states(b, ["2"]);
  await request("POST", "/workspaces/1/characters", { character_id: "3" });
  assert.deepEqual(await detail(id), initial);
  expectStatus(await request("PUT", regenerateUrl(id), selection([a, b])), 409);
  const updated = expectStatus(await request("PUT", regenerateUrl(id), selection([a, b], ["1", "2"], { evidence: [choose(a, "2", competing)] }), "other-admin"), 200);
  assert.equal(updated.description.id, id);
  assert.equal(updated.description.title, "Female morphology");
  assert.equal(updated.description.remarks, "Keep this note");
  assert.equal(updated.description.prepared_by_uid, "taxonomist-b");
  const current = await detail(id);
  assert.equal(byCharacter(current, "2").id, numeric.id);
  assert.equal(byCharacter(current, "2").numeric_display, "2.1–4.500 mm");
  assert.deepEqual(byCharacter(current, "2").specimen_evidence.map(({ id }) => id), [competing]);
  assert.deepEqual(current.specimen_references.map(({ id }) => id), [a, b]);
  assert.equal(byCharacter(current, "1").categorical_summary.display, "Bare or Setose");

  const beta = expectStatus(await request("POST", "/species", { genus: "Testphora", specific_epithet: "beta" }), 201).id;
  expectStatus(await request("PUT", `/workspaces/1/specimens/${a}/identification`, { species_id: beta }), 200);
  assert.deepEqual(await detail(id), current);
  expectStatus(await request("PUT", regenerateUrl(id), selection([a, b])), 400);

  const alternate = expectStatus(await request("POST", createUrl, selection([b], ["1"], { title: "Alternative morphology", sex_scope: "female" })), 201);
  assert.notEqual(alternate.description.id, id);
  const descriptions = expectStatus(await request("GET", "/workspaces/1/descriptions?species_id=1"), 200);
  assert.deepEqual(descriptions.filter((row) => row.title).map(({ id, title }) => [id, title]), [[id, "Female morphology"], [alternate.description.id, "Alternative morphology"]]);
  const all = expectStatus(await request("GET", "/workspaces/1/descriptions"), 200);
  assert.equal(all.length, descriptions.length);
});

test("workspace lists count saved material and scored character rows for filterable independent interpretations", async () => {
  const a = await voucher(), unscored = await voucher();
  await states(a, ["1", "2"]);
  await bounds(a, "0.00", null);
  expectStatus(await request("POST", "/workspaces/1/characters", { character_id: "3" }), 201);
  const original = expectStatus(await request("POST", createUrl, selection([a, unscored], ["1", "2", "3"], {
    interpretation_label: "Original interpretation", sex_scope: "female",
  })), 201).description;
  const duplicate = expectStatus(await request("POST", `/descriptions/${original.id}/duplicate`, {
    interpretation_label: "Second interpretation",
  }), 201);
  const beta = expectStatus(await request("POST", "/species", {
    genus: "Testphora", working_name: "B", species_status: "work_in_progress",
  }), 201).id;
  expectStatus(await request("POST", "/workspaces/1/species", { species_id: beta }), 201);
  expectStatus(await request("POST", `/workspaces/1/species/${beta}/descriptions`, selection([], [])), 201);
  const filtered = expectStatus(await request("GET", "/workspaces/1/descriptions?species_id=1"), 200);
  assert.deepEqual(filtered.slice(-2).map((row) => [
    row.id, row.interpretation_label, row.sex_scope, row.specimens_examined_count, row.scored_characters_count,
  ]), [
    [original.id, "Original interpretation", "female", 2, 2],
    [duplicate.id, "Second interpretation", "female", 2, 2],
  ]);
  const all = expectStatus(await request("GET", "/workspaces/1/descriptions"), 200);
  assert.equal(all.length, filtered.length + 1);
  assert.equal(all.at(-1).species_id, beta);
  assert.equal(all.at(-1).specimens_examined_count, 0);
  assert.equal(all.at(-1).scored_characters_count, 0);
});

test("duplication copies scientific data, material and all provenance links under new description and observation IDs", async () => {
  const specimen = await voucher();
  await states(specimen, ["1", "2"]);
  const raw = await bounds(specimen, "3.00", "3.500");
  const { description: { id } } = expectStatus(await request("POST", createUrl, selection([specimen], ["1", "2"], { title: "Original", diagnosis: "Retain diagnosis" })), 201);
  await query("INSERT INTO publications (id, citation) VALUES (1, 'Existing linked publication')");
  expectStatus(await request("POST", `/descriptions/${id}/publications`, { publication_id: "1", notes: "Cited" }), 201);
  expectStatus(await request("PATCH", `/descriptions/${id}/specimens/${specimen}`, { directly_examined: true, notes: "Slide voucher" }), 200);
  expectStatus(await request("POST", `/descriptions/${id}/specimens/${specimen}/publications`, { publication_id: "1" }), 201);
  expectStatus(await request("PUT", `/descriptions/${id}/observations/2/publication-evidence`, { publication_ids: ["1"] }), 200);
  await query("UPDATE character_observation_specimen_evidence SET notes = ? WHERE description_id = ? AND specimen_observation_id = ?", ["Image checked", id, raw]);
  const before = await detail(id);
  const copy = expectStatus(await request("POST", `/descriptions/${id}/duplicate`, { title: "Copy" }, "other-admin"), 201);
  const copied = await detail(copy.id);
  assert.notEqual(copy.id, id);
  assert.equal(copied.title, "Copy");
  assert.equal(copied.derived_from_description_id, id);
  assert.equal(copied.prepared_by_uid, "taxonomist-b");
  assert.equal(copied.diagnosis, before.diagnosis);
  assert.equal(copied.workspace.id, before.workspace.id);
  assert.equal(copied.species.id, before.species.id);
  assert.deepEqual(copied.publications, before.publications);
  assert.deepEqual(copied.specimen_references, before.specimen_references);
  assert.notEqual(byCharacter(copied, "2").id, byCharacter(before, "2").id);
  assert.equal(byCharacter(copied, "2").numeric_display, "3.00–3.500 mm");
  assert.deepEqual(byCharacter(copied, "2").publication_evidence, byCharacter(before, "2").publication_evidence);
  assert.deepEqual(byCharacter(copied, "2").specimen_evidence, byCharacter(before, "2").specimen_evidence);
  assert.deepEqual(byCharacter(copied, "1").states, byCharacter(before, "1").states);
  expectStatus(await request("PATCH", `/descriptions/${copy.id}`, { title: "Independent title" }), 200);
  expectStatus(await request("PUT", `/descriptions/${copy.id}/observations/2`, { numeric_min: 3, numeric_max: 5 }), 200);
  const independentlyEdited = byCharacter(await detail(copy.id), "2");
  assert.equal(independentlyEdited.numeric_min_decimal_places, 2);
  assert.equal(independentlyEdited.numeric_max_decimal_places, null);
  expectStatus(await request("PUT", regenerateUrl(copy.id), selection([specimen], ["2"]), "other-admin"), 200);
  const regenerated = await detail(copy.id);
  assert.equal(regenerated.title, "Independent title");
  assert.equal(regenerated.basis, "mixed");
  assert.equal(regenerated.specimen_references[0].association_notes, "Slide voucher");
  assert.equal(regenerated.specimen_references[0].directly_examined, true);
  assert.deepEqual(regenerated.character_observations.map(({ character }) => character.id), ["2"]);
  assert.deepEqual(byCharacter(regenerated, "2").publication_evidence, byCharacter(before, "2").publication_evidence);
  assert.equal(byCharacter(regenerated, "2").specimen_evidence[0].association_notes, "Image checked");
  assert.equal(byCharacter(regenerated, "2").numeric_display, "3.00–3.500 mm");
  assert.deepEqual(await detail(id), before);
  assert.equal((await query("SELECT COUNT(*) AS count FROM specimen_observations"))[0].count, 2);
});

test("rejects invalid selections and cross-context regeneration and requires an admin for synthesis operations", async () => {
  const a = await voucher(), b = await voucher("2");
  const assertion = await states(a, ["1"]);
  const other = await states(b, ["1"]);
  expectStatus(await request("GET", "/workspaces/99/species/1/synthesis-candidates"), 404);
  expectStatus(await request("GET", "/workspaces/1/species/99/synthesis-candidates"), 404);
  expectStatus(await request("GET", "/workspaces/bad/species/1/synthesis-candidates"), 400);
  for (const invalid of [selection([a, b]), selection([a], ["3"]), selection([a, a]), selection([a], ["1", "1"]),
    selection([a], ["1"], { evidence: [choose(a, "1", other)] }), selection([a], ["2"], { evidence: [choose(a, "2", assertion)] }),
    selection([a], ["1"], { evidence: [choose(a, "1", assertion), choose(a, "1", null)] }), selection([a], ["1"], { evidence: [choose(a, "2", null)] }),
    selection([a], ["1"], { numeric_min: 100 })]) expectStatus(await request("POST", previewUrl, invalid), 400);
  expectStatus(await request("PUT", regenerateUrl("2"), selection([a])), 404);
  expectStatus(await request("POST", createUrl, selection([a], ["1"], { prepared_by_uid: "spoof" })), 400);
  for (const [method, path] of [["GET", `${scope}/synthesis-candidates`], ["POST", previewUrl], ["POST", createUrl], ["PUT", regenerateUrl("1")], ["GET", "/workspaces/1/descriptions"], ["POST", "/descriptions/1/duplicate"]]) {
    expectStatus(await request(method, path, selection([a]), null), 401);
    expectStatus(await request(method, path, selection([a]), "member"), 403);
  }
});

test("regeneration and duplication roll back on failed evidence writes and key filtering uses saved synthesis", async (t) => {
  const a = await voucher(), b = await voucher();
  await states(a, ["1"]);
  await states(b, ["2"]);
  const { description: { id } } = expectStatus(await request("POST", createUrl, selection([a], ["1"], { title: "Original" })), 201);
  await query("INSERT INTO key_characters (key_id, character_id) VALUES (1, 1)");
  await query("INSERT INTO key_descriptions (key_id, description_id) VALUES (1, ?)", [id]);
  const before = await detail(id);
  const originalQuery = db.query;
  const mock = t.mock.method(db, "query", async (statement, params) => {
    if (statement.startsWith("INSERT INTO character_observation_specimen_evidence")) throw new Error("Injected evidence write failure");
    return originalQuery(statement, params);
  });
  expectStatus(await request("PUT", regenerateUrl(id), selection([b], ["1"], { title: "Should roll back" })), 500);
  expectStatus(await request("POST", `/descriptions/${id}/duplicate`), 500);
  expectStatus(await request("POST", createUrl, selection([b], ["1"])), 500);
  mock.mock.restore();
  assert.deepEqual(await detail(id), before);
  assert.equal((await query("SELECT COUNT(*) AS count FROM species_descriptions"))[0].count, 3);

  const matching = async () => expectStatus(await request("POST", "/1/filter", { filters: [{ character_id: "1", state_ids: ["1"] }] }, "admin", keyRouter), 200);
  assert.deepEqual((await matching()).map(({ id }) => id), [id]);
  expectStatus(await request("PUT", regenerateUrl(id), selection([b], ["1"])), 200);
  assert.deepEqual(await matching(), []);
});
