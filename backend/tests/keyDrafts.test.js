const { test, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { createTaxonomyFixture } = require("./fixtures/taxonomyRouteFixture");

const fixture = createTaxonomyFixture();
const keys = require("../routes/keys");
const taxonomy = require("../routes/taxonomy");
const key = (method, url, body, token) => fixture.request(method, url, body, token, keys);
beforeEach(() => fixture.reset());
after(() => fixture.close());

function expectStatus(result, status) {
  assert.equal(result.status, status, result.body?.error || result.error?.message);
  return result.body;
}

test("browses saved descriptions and reopens a draft combining exact interpretations across workspaces", async () => {
  const working = expectStatus(await fixture.request("POST", "/species", {
    genus: "Testphora", species_status: "work_in_progress", working_name: "Revision B",
  }), 201);
  await fixture.request("POST", "/workspaces/2/species", { species_id: working.id });
  const wip = expectStatus(await fixture.request("POST", "/descriptions", {
    workspace_id: "2", species_id: working.id, sex_scope: "male", interpretation_label: "Working interpretation",
  }), 201);
  const alternative = expectStatus(await fixture.request("POST", "/descriptions", {
    workspace_id: "2", species_id: "1", interpretation_label: "Broader definition",
  }), 201);
  const newCharacter = expectStatus(await fixture.request("POST", "/characters/with-states", {
    workspace_id: "2", name: "Setae", states: [{ name: "Sparse" }],
  }), 201);
  const voucher = expectStatus(await fixture.request("POST", "/specimen-references", {
    reference_type: "local", specimen_label: "Key voucher", workspace_id: "1", species_id: "1",
  }), 201);
  const length = expectStatus(await fixture.request("POST", `/specimen-references/${voucher.id}/observations`, {
    character_id: "2", numeric_min: "0.00", numeric_max: "3.500",
  }), 201);
  await fixture.request("POST", `/specimen-references/${voucher.id}/observations`, { character_id: "1", state_ids: ["1"] });
  const saved = expectStatus(await fixture.request("POST", "/workspaces/1/species/1/descriptions", {
    specimen_reference_ids: [voucher.id], character_ids: ["1", "2"], interpretation_label: "Measured",
  }), 201).description;
  expectStatus(await fixture.request("PUT", `/descriptions/${wip.id}/observations/${newCharacter.id}`, {
    state_ids: [newCharacter.states[0].id],
  }), 200);
  await fixture.query("INSERT INTO publications (id, short_label, citation) VALUES (1, 'Revision', 'Example revision')");
  const publication = expectStatus(await key("GET", "/source-publications?q=revision"), 200);
  assert.deepEqual(publication.map(({ id }) => id), ["1"]);
  const browse = expectStatus(await key("GET", "/description-options?workspace_id=2&q=Testphora+Revision&sex_scope=male&interpretation_label=working"), 200);
  assert.deepEqual(browse.descriptions.map(({ id }) => id), [wip.id]);
  assert.equal(browse.descriptions[0].species_status, "work_in_progress");
  const pages = expectStatus(await key("GET", "/description-options?page_size=1"), 200);
  assert.equal(pages.descriptions.length, 1);
  assert.ok(pages.pagination.total_descriptions > 1);

  const body = { name: "Revision key", description: "North America", origin: "synthesis", author_credit: "Research group",
    source_publication_id: "1", description_ids: [saved.id, wip.id], character_ids: ["2", newCharacter.id, "1", "3"] };
  const sourceBefore = expectStatus(await fixture.request("GET", `/descriptions/${saved.id}`, undefined, "admin", taxonomy), 200);
  const duplicate = { ...body, description_ids: [saved.id, alternative.id] };
  expectStatus(await key("POST", "/", duplicate), 400);
  expectStatus(await key("POST", "/preview", { description_ids: duplicate.description_ids, character_ids: [] }), 400);
  const created = expectStatus(await key("POST", "/", body), 201);
  assert.equal(created.status, "draft");
  assert.equal(created.created_by_uid, "editor");
  assert.equal(created.author_credit, "Research group");
  const draft = expectStatus(await key("GET", `/${created.id}/draft`), 200);
  assert.deepEqual(draft.character_ids, body.character_ids);
  assert.deepEqual(draft.source_publication, publication[0]);
  assert.deepEqual(new Set(draft.descriptions.map(({ workspace_id }) => workspace_id)), new Set(["1", "2"]));
  assert.equal(draft.characters.filter(({ name }) => name === "Setae").length, 2);
  const measured = draft.descriptions.find(({ id }) => id === saved.id);
  assert.equal(measured.specimens_examined_count, 1);
  assert.equal(measured.observations.find(({ character_id }) => character_id === "2").display, "0.00–3.500 mm");
  assert.equal(measured.observations.find(({ character_id }) => character_id === "1").display, "Bare");
  assert.equal(measured.observations.some(({ character_id }) => character_id === "3"), false);
  assert.ok(draft.characters.some(({ id }) => id === "3"));

  expectStatus(await key("PUT", `/${created.id}/draft`, { ...body, description_ids: [alternative.id, wip.id], character_ids: ["1", "2"] }), 200);
  const edited = expectStatus(await key("GET", `/${created.id}/draft`), 200);
  assert.deepEqual(edited.character_ids, ["1", "2"]);
  assert.deepEqual(new Set(edited.description_ids), new Set([alternative.id, wip.id]));
  const list = expectStatus(await key("GET", "/"), 200).find(({ id }) => id === created.id);
  assert.deepEqual([list.species_count, list.character_count], [2, 2]);
  expectStatus(await key("DELETE", `/${created.id}`), 204);
  expectStatus(await key("GET", `/${created.id}`), 404);
  assert.deepEqual(expectStatus(await fixture.request("GET", `/descriptions/${saved.id}`, undefined, "admin", taxonomy), 200), sourceBefore);
  const [stillThere] = await fixture.query("SELECT id FROM specimen_observations WHERE id = ?", [length.id]);
  assert.equal(String(stillThere.id), length.id);
});

test("draft mutations are admin-only, validate links, and roll back incomplete writes", async (t) => {
  const initial = { name: "Incomplete draft", description_ids: [], character_ids: [] };
  for (const [method, url, body] of [
    ["POST", "/", initial], ["PUT", "/1/draft", initial], ["GET", "/1/draft"], ["DELETE", "/1"],
    ["GET", "/description-options"], ["GET", "/source-publications"],
    ["POST", "/preview", { description_ids: [], character_ids: [] }],
  ]) {
    expectStatus(await key(method, url, body, null), 401);
    expectStatus(await key(method, url, body, "member"), 403);
  }
  expectStatus(await key("POST", "/", { ...initial, status: "published" }), 400);
  expectStatus(await key("POST", "/", { ...initial, description_ids: ["999"] }), 400);
  expectStatus(await key("POST", "/", { ...initial, character_ids: ["1", "1"] }), 400);
  expectStatus(await key("POST", "/", { ...initial, source_publication_id: "999" }), 400);
  const created = expectStatus(await key("POST", "/", initial), 201);
  const before = expectStatus(await key("GET", `/${created.id}/draft`), 200);
  assert.deepEqual(before.description_ids, []);
  assert.deepEqual(before.character_ids, []);

  const query = fixture.db.query;
  const injected = t.mock.method(fixture.db, "query", async (sql, params) => {
    if (sql.includes("INSERT INTO key_characters")) throw new Error("Injected failure");
    return query(sql, params);
  });
  const change = { ...initial, name: "Changed", description_ids: ["1"], character_ids: ["1"] };
  expectStatus(await key("PUT", `/${created.id}/draft`, change), 500);
  expectStatus(await key("POST", "/", change), 500);
  injected.mock.restore();
  assert.deepEqual(expectStatus(await key("GET", `/${created.id}/draft`), 200), before);
  assert.equal((await fixture.query("SELECT COUNT(*) AS count FROM identification_keys"))[0].count, 2);

  // Seed a published key as a fixture would, without going through draft writes.
  await fixture.query("UPDATE identification_keys SET status = 'published' WHERE id = ?", [created.id]);
  const published = expectStatus(await key("GET", `/${created.id}`), 200);
  expectStatus(await key("GET", `/${created.id}/draft`), 409);
  expectStatus(await key("PUT", `/${created.id}/draft`, change), 409);
  expectStatus(await key("DELETE", `/${created.id}`), 409);
  assert.deepEqual(expectStatus(await key("GET", `/${created.id}`), 200), published);
});
