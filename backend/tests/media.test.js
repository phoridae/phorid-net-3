const assert = require("node:assert/strict");
const { after, beforeEach, test } = require("node:test");
const { createTaxonomyFixture } = require("./fixtures/taxonomyRouteFixture");
const { resolveMediaUrl } = require("../services/mediaRepositories");

const fixture = createTaxonomyFixture();
const router = require("../routes/media");
const media = (method, path, body, token) => fixture.request(method, `/assets${path}`, body, token, router);
const link = (asset, type, body) => media("POST", `/${asset.id}/associations/${type}`, body);

beforeEach(() => fixture.reset());
after(() => fixture.close());

async function create(body = { title: "Media fixture" }, token) {
  const response = await media("POST", "", body, token);
  assert.equal(response.status, 201, response.body?.error || response.error?.message);
  return response.body;
}
async function search(params, expected) {
  const response = await media("GET", `?${new URLSearchParams(params)}`);
  assert.equal(response.status, 200, response.body?.error || response.error?.message);
  assert.deepEqual(response.body.assets.map((asset) => asset.id), expected);
  return response.body;
}
async function seedVoucher() {
  await fixture.query(`INSERT INTO specimen_references
    (id, reference_type, institution_code, collection_code, catalog_number, gbif_occurrence_key)
    VALUES (1, 'gbif', 'LACM', 'ENT', 'P123', '9007199254740993')`);
  await fixture.query(`INSERT INTO species (id, genus, working_name, species_status, col_xr_taxon_key)
    VALUES (2, 'Otherphora', 'JH-04', 'work_in_progress', 'wIP7')`);
  await fixture.query("UPDATE species SET gbif_taxon_key = 123456 WHERE id = 1");
  await fixture.query("INSERT INTO workspace_species (workspace_id, species_id) VALUES (2, 2)");
  await fixture.query(`INSERT INTO workspace_specimen_identifications (workspace_id, specimen_reference_id, species_id)
    VALUES (1, 1, 1), (2, 1, 2)`);
}

test("minimal asset has a permanent server UUID, authenticated attribution and empty relationships", async () => {
  const asset = await create({ title: "A voucher image" }, "other-admin");
  assert.equal(typeof asset.id, "string");
  assert.match(asset.uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(asset.created_by_uid, "taxonomist-b");
  assert.equal(asset.media_type, "StillImage");
  assert.equal(asset.public_use_status, "pending");
  assert.equal(asset.derived_asset_count, 0);
  assert.equal(asset.derived_from_asset, null);
  assert.deepEqual(asset.derived_assets, []);
  for (const key of ["files", "specimens", "characters", "character_states", "descriptions", "taxa"]) assert.deepEqual(asset[key], []);
  assert.deepEqual((await media("GET", `/${asset.id}`)).body, asset);
  const browse = await search({}, [asset.id]);
  assert.deepEqual(browse.pagination, { page: 1, limit: 25, total: 1, total_pages: 1 });
  assert.equal(browse.assets[0].file_count, 0);
  assert.deepEqual(browse.assets[0].association_counts, { specimen: 0, character: 0, character_state: 0, description: 0, taxon: 0 });
  assert.deepEqual(browse.assets[0].match_reasons, []);
});

test("read-only fields, malformed metadata and missing, invalid or non-admin authentication are rejected", async () => {
  for (const [token, status] of [["", 401], ["invalid", 401], ["non-admin", 403]]) {
    assert.equal((await media("GET", "", undefined, token)).status, status);
    assert.equal((await media("POST", "", { title: "No" }, token)).status, status);
  }
  for (const [field, value] of Object.entries({ id: 1, uuid: "client", created_by_uid: "client",
    created_at: "2026-01-01", updated_at: "2026-01-01", public_use_status: "approved",
    date_created: "2025-02-29", metadata_json: [], media_type: null })) {
    assert.equal((await media("POST", "", { title: "Invalid", [field]: value })).status, 400, field);
  }
  for (const title of [null, "", " \n ", "x".repeat(256)]) assert.equal((await media("POST", "", { title })).status, 400);
});

test("partial metadata updates preserve omitted values and clear explicit null, including JSON and date", async () => {
  const asset = await create({ title: "Image", creator: "Researcher", date_created: "2024-02-29",
    rights_holder: "Collection", media_subtype: "stack", metadata_json: { exposure: [1, 2] } });
  assert.deepEqual(asset.metadata_json, { exposure: [1, 2] });
  assert.equal(asset.date_created, "2024-02-29");
  const updated = await media("PATCH", `/${asset.id}`, { title: "Updated", creator: null, metadata_json: null, date_created: null });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.uuid, asset.uuid);
  assert.equal(updated.body.created_by_uid, asset.created_by_uid);
  assert.equal(updated.body.rights_holder, "Collection");
  assert.equal(updated.body.creator, null);
  assert.equal(updated.body.metadata_json, null);
  assert.equal(updated.body.date_created, null);
  await fixture.query("UPDATE media_assets SET public_use_status = 'restricted' WHERE id = ?", [asset.id]);
  assert.equal((await media("GET", `/${asset.id}`)).body.public_use_status, "restricted");
  assert.equal((await media("PATCH", `/${asset.id}`, { metadata_json: "{\"key\":1}" })).status, 400);
});

test("derivation requires an existing parent, rejects self and indirect cycles, and prevents parent deletion", async () => {
  assert.equal((await media("POST", "", { title: "Orphan", derived_from_asset_id: "18446744073709551616" })).status, 400);
  assert.equal((await media("POST", "", { title: "Orphan", derived_from_asset_id: "999" })).status, 400);
  const parent = await create();
  const child = await create({ title: "Child", derived_from_asset_id: parent.id });
  const grandchild = await create({ title: "Grandchild", derived_from_asset_id: child.id });
  assert.equal((await media("GET", `/${parent.id}`)).body.derived_asset_count, 1);
  assert.equal((await media("GET", `/${child.id}`)).body.derived_asset_count, 1);
  for (const next of [parent.id, child.id, grandchild.id]) {
    assert.equal((await media("PATCH", `/${parent.id}`, { derived_from_asset_id: next })).status, 400);
  }
  assert.equal((await media("DELETE", `/${parent.id}`)).status, 409);
  assert.equal((await media("DELETE", `/${child.id}`)).status, 409);
  assert.equal((await media("DELETE", `/${grandchild.id}`)).status, 204);
  assert.equal((await media("GET", `/${child.id}`)).body.derived_asset_count, 0);
  assert.equal((await media("PATCH", `/${child.id}`, { derived_from_asset_id: null })).body.derived_from_asset_id, null);
  assert.equal((await media("DELETE", `/${parent.id}`)).status, 204);
});

test("metadata PATCH retains all relationships, original attribution and protected fields", async () => {
  await seedVoucher();
  const parent = await create({ title: "Parent" });
  const asset = await create({ title: "Metadata", creator: "Original credit", derived_from_asset_id: parent.id,
    files: [{ repository_key: "hosting_public", storage_key: "specimen.jpg" }], associations: [
      { type: "specimen", specimen_reference_id: 1 }, { type: "character", character_id: 1 },
      { type: "character_state", character_state_id: 3 }, { type: "description", description_id: 1 },
      { type: "taxon", scientific_name: "Phoridae", taxon_rank: "family" },
    ] });
  await fixture.query("UPDATE media_assets SET public_use_status = 'restricted' WHERE id = ?", [asset.id]);
  const response = await media("PATCH", `/${asset.id}`, { title: "Revised", creator: null }, "other-admin");
  assert.equal(response.status, 200);
  for (const key of ["id", "uuid", "created_at", "created_by_uid", "derived_from_asset_id", "files",
    "specimens", "characters", "character_states", "descriptions", "taxa"]) assert.deepEqual(response.body[key], asset[key], key);
  assert.equal(response.body.creator, null);
  assert.equal(response.body.public_use_status, "restricted");
  for (const [field, value] of Object.entries({ id: parent.id, created_at: asset.created_at, updated_at: asset.updated_at,
    created_by_uid: "another", uuid: parent.uuid, public_use_status: "approved", derived_asset_count: 0 })) {
    assert.equal((await media("PATCH", `/${asset.id}`, { [field]: value })).status, 400, field);
  }
  assert.equal((await media("PATCH", `/${asset.id}`, { title: "Unauthorized" }, "non-admin")).status, 403);
  assert.equal((await media("DELETE", `/${asset.id}`, undefined, "non-admin")).status, 403);
  assert.equal((await fixture.query("SELECT id FROM media_assets")).length, 2);
});

test("detail batches lightweight summaries for only the parent and direct children", async (t) => {
  await fixture.query("INSERT INTO media_assets (id, uuid, title) VALUES (?, ?, ?)", [
    "9007199254740993", "7a7f93f4-7a39-4c2e-9d19-81927db92c2a", "Parent exposure",
  ]);
  const parentId = "9007199254740993";
  const middle = await create({ title: "Focus stack", derived_from_asset_id: parentId });
  const crop = await create({ title: "Wing crop", derived_from_asset_id: middle.id, files: [
    { repository_key: "external_url", storage_key: "https://example.test/wing.jpg", file_role: "thumbnail", mime_type: "image/jpeg" },
  ] });
  const secondary = await create({ title: "Second crop", derived_from_asset_id: middle.id });
  const distant = await create({ title: "Third generation", derived_from_asset_id: crop.id });
  const query = t.mock.method(fixture.db, "query");

  const response = await media("GET", `/${middle.id}`);
  assert.equal(response.status, 200);
  assert.equal(response.body.derived_from_asset_id, parentId);
  assert.deepEqual(response.body.derived_from_asset, {
    id: parentId, title: "Parent exposure", media_type: "StillImage", file_count: 0, preview_files: [],
  });
  assert.equal(response.body.derived_asset_count, 2);
  assert.deepEqual(response.body.derived_assets, [
    { id: crop.id, title: "Wing crop", media_type: "StillImage", file_count: 1, preview_files: [
      { id: crop.files[0].id, repository_key: "external_url", file_role: "thumbnail", mime_type: "image/jpeg",
        availability_status: "unverified", preview_url: "https://example.test/wing.jpg" },
    ] },
    { id: secondary.id, title: "Second crop", media_type: "StillImage", file_count: 0, preview_files: [] },
  ]);
  const lineageReads = query.mock.calls.filter(({ arguments: [sql] }) => sql.includes("LEFT JOIN media_files f"));
  assert.equal(lineageReads.length, 1);
  assert.deepEqual(lineageReads[0].arguments[1], [parentId, middle.id]);
  assert.equal((await media("GET", `/${distant.id}`)).body.derived_from_asset.id, crop.id);

  const patch = await media("PATCH", `/${crop.id}`, { title: "Revised wing crop" });
  assert.equal(patch.body.derived_from_asset.title, "Focus stack");
  assert.equal((await media("DELETE", `/${secondary.id}`)).status, 204);
  const refreshed = (await media("GET", `/${middle.id}`)).body;
  assert.equal(refreshed.derived_asset_count, 1);
  assert.deepEqual(refreshed.derived_assets.map(({ title }) => title), ["Revised wing crop"]);
  assert.equal((await media("DELETE", `/${middle.id}`)).status, 409);
});

test("each direct association independently blocks deletion, as does a registered missing file", async () => {
  await seedVoucher();
  for (const association of [
    { type: "specimen", specimen_reference_id: 1 }, { type: "character", character_id: 1 },
    { type: "character_state", character_state_id: 3 }, { type: "description", description_id: 1 },
    { type: "taxon", scientific_name: "Phoridae", taxon_rank: "family" },
  ]) {
    const asset = await create({ title: association.type, associations: [association] });
    assert.equal((await media("DELETE", `/${asset.id}`)).status, 409, association.type);
    assert.deepEqual((await media("GET", `/${asset.id}`)).body, asset);
  }
  const missing = await create({ title: "Missing specimen file", files: [{ repository_key: "hosting_public", storage_key: "missing.jpg" }] });
  await fixture.query("UPDATE media_files SET availability_status = 'missing' WHERE id = ?", [missing.files[0].id]);
  assert.equal((await media("DELETE", `/${missing.id}`)).status, 409);
  assert.equal((await media("GET", `/${missing.id}`)).body.files[0].availability_status, "missing");
  const parent = await create({ title: "Ancestor" });
  const leaf = await create({ title: "Derived leaf", derived_from_asset_id: parent.id });
  assert.equal((await media("GET", `/${parent.id}`)).body.derived_asset_count, 1);
  assert.equal((await media("DELETE", `/${leaf.id}`)).status, 204);
  assert.equal((await media("GET", `/${leaf.id}`)).status, 404);
  assert.deepEqual((await media("GET", `/${parent.id}`)).body, parent);
});

test("exact asset browse filtering composes with search and other filters", async () => {
  const asset = await create({ title: "Dorsal specimen", subject_part: "Wing" });
  await create({ title: "Dorsal specimen", subject_part: "Wing" });
  const matched = await search({ asset_id: asset.id, q: "dorsal", subject_part: "Wing", limit: 1 }, [asset.id]);
  assert.equal(matched.pagination.total, 1);
  await search({ asset_id: asset.id, q: "ventral" }, []);
  await search({ asset_id: asset.id, association_type: "specimen" }, []);
  assert.equal((await media("GET", "?asset_id=0")).status, 400);
});

test("files support multiple representations, large sizes, legacy filenames and authenticated attribution", async () => {
  const asset = await create({ title: "Representations", files: [
    { repository_key: "hosting_public", storage_key: "OLD file.JPG", original_filename: "OLD file.JPG" },
    { repository_key: "dropbox_archive", storage_key: "originals/OLD file.tiff", external_file_id: "id:AbCd", external_revision: "0189", sha256: "A".repeat(64) },
  ] });
  const response = await media("POST", `/${asset.id}/files`, { repository_key: "external_url",
    storage_key: "https://example.test/thumbnail.jpg?token=test", filename: "thumbnail.jpg", file_role: "thumbnail",
    width_px: 64, height_px: 48, size_bytes: "9007199254740993", sha256: "a".repeat(64) }, "other-admin");
  assert.equal(response.status, 201, response.body?.error || response.error?.message);
  const { files } = (await media("GET", `/${asset.id}`)).body;
  assert.equal(files.length, 3);
  assert.equal(files[0].filename, null);
  assert.equal(files[0].original_filename, "OLD file.JPG");
  assert.equal(files[0].file_role, "original");
  assert.equal(files[1].external_file_id, "id:AbCd");
  assert.equal(files[1].external_revision, "0189");
  assert.equal(files[1].preview_url, null);
  assert.equal(files[1].sha256, files[2].sha256);
  assert.equal(files[2].size_bytes, "9007199254740993");
  assert.equal(files[2].created_by_uid, "taxonomist-b");
  assert.equal(files[2].preview_url, "https://example.test/thumbnail.jpg?token=test");
  assert.equal(files[2].file_role, "thumbnail");
  for (const file of files) {
    assert.equal(file.availability_status, "unverified");
    assert.equal(file.last_checked_at, null);
    assert.equal(file.last_verified_at, null);
  }
});

test("rejects unsafe file locations and metadata, and encodes hosting URL segments", async () => {
  const asset = await create();
  const post = (body) => media("POST", `/${asset.id}/files`, body);
  for (const storage_key of ["/x.jpg", "../x.jpg", "media/../x", "C:/x", "media/a\\b", "media/%2e./x",
    "media/%252e%252e/x", "media/%252Fetc", "media/%5cx", "media/%00x", "media//x", "media/"]) {
    assert.equal((await post({ repository_key: "hosting_public", storage_key })).status, 400, storage_key);
  }
  for (const storage_key of ["file:///x", "ftp://example.test/x", "//example.test/x", "https:///example.test/x",
    "https://user:pass@example.test/x", "https://@example.test/x", "https://a.test\\@example.test/x"]) {
    assert.equal((await post({ repository_key: "external_url", storage_key })).status, 400, storage_key);
  }
  for (const [field, value] of Object.entries({ width_px: -1, height_px: 4294967296, size_bytes: 1.5,
    sha256: "bad", file_role: "master", availability_status: "available", last_checked_at: "2024-01-01", created_by_uid: "client" })) {
    assert.equal((await post({ repository_key: "hosting_public", storage_key: "x.jpg", [field]: value })).status, 400, field);
  }
  assert.equal((await post({ repository_key: "custom", storage_key: ".jpg" })).status, 400);
  assert.equal((await post({ repository_key: "dropbox_archive", storage_key: "originals/%252e%252e/a" })).status, 400);
  const env = { MEDIA_PUBLIC_BASE_URL: "https://example.test/images" };
  assert.equal(resolveMediaUrl("hosting_public", "media/weird #50% 雪.jpg", env),
    "https://example.test/images/media/weird%20%2350%25%20%E9%9B%AA.jpg");
  assert.equal(resolveMediaUrl("hosting_public", "legacy.jpg", env), "https://example.test/images/legacy.jpg");
  assert.equal(resolveMediaUrl("hosting_public", "media/%252e%252e/a", env), null);
  assert.equal(resolveMediaUrl("hosting_public", "media/exists.jpg", {}), null);
  assert.equal(resolveMediaUrl("hosting_public", "legacy.jpg", { MEDIA_PUBLIC_BASE_URL: "https://example.test/images?" }), null);
});

test("global duplicate detection uses Dropbox case folding and file edits preserve or clear checking metadata", async () => {
  const asset = await create({ title: "One", files: [{ repository_key: "dropbox_archive", storage_key: "originals/Wing.jpg" }] });
  const another = await create({ title: "Two", files: [{ repository_key: "hosting_public", storage_key: "legacy.jpg" }] });
  const post = (body) => media("POST", `/${another.id}/files`, body);
  const duplicate = await post({ repository_key: "dropbox_archive", storage_key: "Originals/WING.jpg" });
  assert.equal(duplicate.status, 409);
  assert.match(duplicate.body.error, new RegExp(`asset ${asset.id}, file ${asset.files[0].id}`));
  assert.equal((await post({ repository_key: "hosting_public", storage_key: "Legacy.jpg" })).status, 201);
  const [file] = another.files;
  const path = `/${another.id}/files/${file.id}`;
  await fixture.query(`UPDATE media_files SET availability_status = 'missing', last_checked_at = CURRENT_TIMESTAMP,
    last_verified_at = CURRENT_TIMESTAMP WHERE id = ?`, [file.id]);
  assert.equal((await search({ availability_status: "missing" }, [another.id])).assets[0].file_count, 2);
  assert.equal((await media("PATCH", path, { caption: "n/a" })).status, 400);
  const corrected = await media("PATCH", path, { original_filename: "original Ƒ.jpg", width_px: null });
  assert.equal(corrected.body.availability_status, "missing");
  assert.ok(corrected.body.last_checked_at);
  assert.ok(corrected.body.last_verified_at);
  assert.equal((await media("PATCH", path, { repository_key: "dropbox_archive" })).status, 200);
  assert.equal((await media("PATCH", path, { storage_key: "ORIGINALS/wing.jpg" })).status, 409);
  const moved = await media("PATCH", path, { storage_key: "originals/new.jpg" });
  assert.equal(moved.body.availability_status, "unverified");
  assert.equal(moved.body.last_checked_at, null);
  assert.equal(moved.body.last_verified_at, null);
  assert.equal((await media("DELETE", `/${asset.id}/files/${file.id}`)).status, 404);
  assert.equal((await media("DELETE", path)).status, 204);
  assert.equal((await media("GET", `/${another.id}`)).body.files.length, 1);
});

test("every association stays independent and includes contextual names, exact IDs and attribution", async () => {
  await seedVoucher();
  await fixture.query("UPDATE species_descriptions SET interpretation_label = 'Ventral comparison' WHERE id = 1");
  const asset = await create();
  const requests = [
    ["specimen", { specimen_reference_id: "1" }],
    ["character", { character_id: "1" }],
    ["character_state", { character_state_id: "3" }],
    ["description", { description_id: "1" }],
    ["taxon", { scientific_name: "Phoridae", taxon_rank: "family" }],
  ];
  for (const [type, values] of requests) {
    const response = await link(asset, type, { ...values, caption: type, display_order: 2 });
    assert.equal(response.status, 201, response.body?.error || response.error?.message);
    assert.equal(response.body.caption, type);
    assert.equal(response.body.display_order, 2);
    assert.equal(response.body.created_by_uid, "editor");
    assert.equal((await link(asset, type, values)).status, 409);
  }
  const detail = (await media("GET", `/${asset.id}`)).body;
  assert.equal(detail.specimens[0].voucher_identity, "LACM ENT P123");
  assert.equal(detail.specimens[0].gbif_occurrence_key, "9007199254740993");
  assert.deepEqual(detail.specimens[0].workspace_identifications.map(({ workspace_name, species_name }) => [workspace_name, species_name]),
    [["Canada", "Testphora alpha"], ["USA", "Otherphora sp. JH-04"]]);
  assert.equal(detail.characters[0].character_id, "1");
  assert.equal(detail.characters[0].character_name, "Setae");
  assert.equal(detail.character_states[0].character_state_id, "3");
  assert.equal(detail.character_states[0].character_id, "3");
  assert.equal(detail.character_states[0].character_name, "Color");
  assert.equal(detail.character_states[0].state_name, "Yellow");
  assert.equal(detail.descriptions[0].workspace_name, "Canada");
  assert.equal(detail.descriptions[0].species_name, "Testphora alpha");
  assert.equal(detail.descriptions[0].interpretation_label, "Ventral comparison");
  assert.equal(detail.descriptions[0].sex_scope, "female");
  assert.equal(detail.taxa[0].scientific_name, "Phoridae");
  assert.equal(detail.taxa[0].species_id, null);
  assert.equal((await fixture.query("SELECT * FROM specimen_observations")).length, 0);
  assert.equal((await fixture.query("SELECT * FROM character_observations")).length, 0);
  assert.equal((await fixture.query("SELECT * FROM workspace_specimen_identifications")).length, 2);

  const associationId = detail.taxa[0].id;
  const patch = await media("PATCH", `/${asset.id}/associations/taxon/${associationId}`, { caption: null, notes: "Curated context" });
  assert.equal(patch.body.caption, null);
  assert.equal(patch.body.notes, "Curated context");
  const characterPath = `/${asset.id}/associations/character/1`;
  assert.equal((await media("PATCH", characterPath, { character_id: 3 })).status, 400);
  assert.equal((await media("PATCH", characterPath, { caption: "Exact definition", display_order: 5 })).body.display_order, 5);
  assert.equal((await media("DELETE", characterPath)).status, 204);
  assert.equal((await media("DELETE", characterPath)).status, 404);
  assert.equal((await media("DELETE", `/${asset.id}/associations/taxon/${associationId}`)).status, 204);
  assert.equal((await media("GET", `/${asset.id}`)).body.character_states.length, 1);
  assert.equal((await link(asset, "constructor", {})).status, 400);
  assert.equal((await link(asset, "character_state", { character_state_id: "200" })).status, 400);
  assert.equal((await link({ id: "999" }, "description", { description_id: "1" })).status, 404);
});

test("taxon-only records support genus, family, other ranks and consistent local working names", async () => {
  await seedVoucher();
  const asset = await create({ title: "Taxa", associations: [
    { type: "taxon", scientific_name: "Otherphora", taxon_rank: "genus", gbif_taxon_key: "704", col_xr_key: "tA" },
    { type: "taxon", scientific_name: "Phoridae", taxon_rank: "family" },
    { type: "taxon", scientific_name: "Cyclorrhapha", taxon_rank: "unranked" },
    { type: "taxon", scientific_name: "Otherphora sp. JH-04", taxon_rank: "species", species_id: "2" },
  ] });
  assert.equal(asset.specimens.length, 0);
  assert.equal(asset.taxa.length, 4);
  assert.equal((await link(asset, "taxon", { scientific_name: "otherPHORA", taxon_rank: "GENUS" })).status, 409);
  assert.equal((await link(asset, "taxon", { scientific_name: "Different name", taxon_rank: "genus", gbif_taxon_key: 704 })).status, 409);
  assert.equal((await link(asset, "taxon", { scientific_name: "Different name", taxon_rank: "genus", col_xr_key: "tA" })).status, 409);
  assert.equal((await link(asset, "taxon", { scientific_name: "Otherphora sp. JH-04", taxon_rank: "species", species_id: 2 })).status, 409);
  for (const fields of [{ species_id: "999" }, { taxon_rank: "genus" }, { scientific_name: "Otherphora sp. wrong" }, { col_xr_key: "Wrong" }]) {
    assert.equal((await link(asset, "taxon", { scientific_name: "Otherphora sp. JH-04", taxon_rank: "species", species_id: 2, ...fields })).status, 400);
  }
  await fixture.query("UPDATE species SET working_name = 'JH-05' WHERE id = 2");
  assert.equal((await media("GET", `/${asset.id}`)).body.taxa[3].scientific_name, "Otherphora sp. JH-04");
});

test("restrictive deletions report media conflicts and preserve links, including indirect cascades", async () => {
  await seedVoucher();
  const asset = await create({ title: "Protected", associations: [
    { type: "specimen", specimen_reference_id: 1 },
    { type: "character", character_id: 1 },
    { type: "character_state", character_state_id: 3 },
    { type: "description", description_id: 1 },
    { type: "taxon", scientific_name: "Otherphora sp. JH-04", taxon_rank: "species", species_id: 2 },
  ] });
  const fileAsset = await create({ title: "Protected by file", files: [{ repository_key: "hosting_public", storage_key: "old.jpg" }] });
  assert.equal((await media("DELETE", `/${fileAsset.id}`)).status, 409);
  assert.equal((await media("DELETE", `/${asset.id}`)).status, 409);
  for (const path of ["/specimen-references/1", "/characters/1", "/characters/3/states/3", "/characters/3",
    "/descriptions/1", "/species/1", "/species/2", "/workspaces/1", "/workspaces/1/species/1"]) {
    const response = await fixture.request("DELETE", path);
    assert.equal(response.status, 409, path);
    assert.match(response.body.error, /media/i, path);
  }
  assert.deepEqual((await media("GET", `/${asset.id}`)).body, asset);
});

test("search matches curated metadata and all association types, preserving competing workspace reasons", async () => {
  await seedVoucher();
  await fixture.query("INSERT INTO species (id, genus, specific_epithet) VALUES (3, 'Descriptionphora', 'beta')");
  await fixture.query("INSERT INTO workspace_species (workspace_id, species_id) VALUES (1, 3)");
  await fixture.query("UPDATE species_descriptions SET species_id = 3, interpretation_label = 'Alternate diagnosis' WHERE id = 1");
  const asset = await create({ title: "Section 10%", description: "Extended focus", creator: "Creator A",
    rights_holder: "Rights B", credit_line: "Credit C", subject_part: "forewing", subject_orientation: "dorsal",
    source_reference: "Paper D", imaging_method: "stacking", media_subtype: "macro",
    files: [{ repository_key: "dropbox_archive", storage_key: "incoming/set-one.raw",
      filename: "working.png", original_filename: "DSC_123.png", external_file_id: "id:run7" }],
    associations: [
      { type: "specimen", specimen_reference_id: 1 },
      { type: "character", character_id: 1 },
      { type: "character_state", character_state_id: 3 },
      { type: "description", description_id: 1 },
      { type: "taxon", scientific_name: "Phoridae", taxon_rank: "family", gbif_taxon_key: 704, col_xr_key: "TaxA" },
    ] });
  for (const query of ["focus", "creator a", "Rights B", "credit c", "forewing", "dorsal", "PAPER D", "stacking"]) {
    assert.deepEqual((await search({ q: query }, [asset.id])).assets[0].match_reasons, [{ type: "asset_metadata" }]);
  }
  for (const [query, type] of [
    ["dsc_123", "original_filename"], ["working.png", "file_metadata"], ["set-one", "file_metadata"], ["ID:RUN7", "file_metadata"],
    ["phoridae", "taxon"], ["704", "taxon"], ["taxa", "taxon"], ["lacm ENT p123", "specimen"], ["9007199254740993", "specimen"],
    ["setae", "character"], ["yellow", "character_state"], ["descriptionphora beta", "description"], ["alternate diagnosis", "description"],
  ]) assert.equal((await search({ q: query }, [asset.id])).assets[0].match_reasons[0].type, type);
  const published = (await search({ q: "TESTPHORA ALPHA" }, [asset.id])).assets[0].match_reasons;
  const working = (await search({ q: "OTHERPHORA SP. JH-04" }, [asset.id])).assets[0].match_reasons;
  assert.deepEqual(published, [{ type: "specimen_identification", association_id: "1", workspace_id: "1",
    workspace_name: "Canada", species_id: "1", species_name: "Testphora alpha" }]);
  assert.equal(working[0].workspace_name, "USA");
  assert.equal(working[0].species_name, "Otherphora sp. JH-04");
  for (const params of [
    { specimen_reference_id: 1, gbif_occurrence_key: "9007199254740993" },
    { character_id: 1, character_state_id: 3 },
    { description_id: 1, species_id: 3 },
    { species_id: 1, gbif_taxon_key: 123456 },
    { species_id: 2, col_xr_key: "wIP7" },
    { gbif_taxon_key: 704, col_xr_key: "TaxA", association_type: "taxon" },
    { media_type: "StillImage", media_subtype: "macro", subject_part: "forewing", subject_orientation: "dorsal", public_use_status: "pending" },
    { q: "10%" },
  ]) await search(params, [asset.id]);
  for (const params of [{ col_xr_key: "taxa" }, { q: "SECT_ON" }, { gbif_taxon_key: 704, col_xr_key: "wIP7" },
    { character_state_id: 2 }, { q: "DSC%123" }]) await search(params, []);
  for (const params of ["limit=101", "page=0", "sort=unknown", "q[x]=unused&association_type=constructor"]) {
    assert.equal((await media("GET", `?${params}`)).status, 400);
  }
});

test("search paginates distinct assets and reports each matching workspace and file", async () => {
  await seedVoucher();
  const first = await create({ title: "Photo", files: [
    { repository_key: "hosting_public", storage_key: "p1.jpg", original_filename: "phora 1.jpg" },
    { repository_key: "hosting_public", storage_key: "p2.jpg", original_filename: "phora 2.jpg" },
  ], associations: [{ type: "specimen", specimen_reference_id: 1 }] });
  const second = await create({ title: "Photo", description: "a phora" });
  await create({ title: "Unrelated" });
  const browse = await search({ q: "phora", limit: 1, sort: "title_asc" }, [first.id]);
  assert.deepEqual(browse.pagination, { page: 1, limit: 1, total: 2, total_pages: 2 });
  assert.deepEqual(browse.assets[0].match_reasons.filter((reason) => reason.type === "specimen_identification")
    .map(({ workspace_name }) => workspace_name), ["Canada", "USA"]);
  assert.equal(browse.assets[0].match_reasons.filter((reason) => reason.type === "original_filename").length, 2);
  await search({ q: "phora", limit: 1, page: 2, sort: "title_asc" }, [second.id]);
  await search({ q: "phora", limit: 1, page: 3, sort: "title_asc" }, []);
});

test("initial file and association records roll back with the parent after a failed database write", async () => {
  const initial = {
    title: "Contextual asset",
    files: [{ repository_key: "hosting_public", storage_key: "media/correct.jpg" }],
    associations: [{ type: "character", character_id: 1 }],
  };
  for (const extra of [
    { associations: [...initial.associations, { type: "specimen", specimen_reference_id: "404" }] },
    { associations: [...initial.associations, ...initial.associations] },
    { files: [...initial.files, { repository_key: "external_url", storage_key: "javascript:alert(1)" }] },
    { files: [...initial.files, ...initial.files] },
  ]) {
    const response = await media("POST", "", { ...initial, ...extra });
    assert.ok([400, 409].includes(response.status), response.error?.message);
    for (const table of ["media_assets", "media_files", "character_media"]) assert.equal((await fixture.query(`SELECT * FROM ${table}`)).length, 0);
  }
  const asset = await create(initial);
  assert.equal(asset.files.length, 1);
  assert.equal(asset.characters.length, 1);
  assert.equal(fixture.connections.acquired, fixture.connections.released);
});

test("description regeneration preserves the exact media association", async () => {
  await seedVoucher();
  const asset = await create({ title: "Interpretation figure", associations: [
    { type: "description", description_id: 1, caption: "Antenna in profile", display_order: 4 },
  ] });
  const scored = await fixture.request("POST", "/specimen-references/1/observations", { character_id: "1", state_ids: ["1"] });
  assert.equal(scored.status, 201);
  const regenerated = await fixture.request("PUT", "/workspaces/1/species/1/descriptions/1/synthesis", {
    specimen_reference_ids: ["1"], character_ids: ["1"],
  });
  assert.equal(regenerated.status, 200, regenerated.body?.error || regenerated.error?.message);
  assert.deepEqual((await media("GET", `/${asset.id}`)).body.descriptions, asset.descriptions);
});

test("browse adds creator and lightweight file summaries in one query for the selected page", async (t) => {
  const originalBase = process.env.MEDIA_PUBLIC_BASE_URL;
  process.env.MEDIA_PUBLIC_BASE_URL = "https://example.test/images/";
  t.after(() => {
    if (originalBase === undefined) delete process.env.MEDIA_PUBLIC_BASE_URL;
    else process.env.MEDIA_PUBLIC_BASE_URL = originalBase;
  });

  const withFiles = await create({ title: "A media asset", creator: "Photographer", files: [
    { repository_key: "hosting_public", storage_key: "media/full image.jpg", file_role: "web", mime_type: "image/jpeg", external_file_id: "detail only" },
    { repository_key: "dropbox_archive", storage_key: "originals/full.tif", mime_type: "image/tiff" },
  ] });
  const metadataOnly = await create({ title: "B metadata asset" });
  await create({ title: "C other page", files: [
    { repository_key: "external_url", storage_key: "https://example.test/thumbnail.png", file_role: "thumbnail" },
  ] });

  const query = t.mock.method(fixture.db, "query");
  const result = await search({ limit: 2, sort: "title_asc" }, [withFiles.id, metadataOnly.id]);
  assert.equal(result.pagination.total, 3);
  assert.equal(result.assets[0].creator, "Photographer");
  assert.equal(result.assets[0].file_count, 2);
  assert.deepEqual(result.assets[0].preview_files, [
    { id: withFiles.files[0].id, file_role: "web", repository_key: "hosting_public", mime_type: "image/jpeg",
      availability_status: "unverified", preview_url: "https://example.test/images/media/full%20image.jpg" },
    { id: withFiles.files[1].id, file_role: "original", repository_key: "dropbox_archive", mime_type: "image/tiff",
      availability_status: "unverified", preview_url: null },
  ]);
  assert.deepEqual(result.assets[1].preview_files, []);
  assert.equal(result.assets[1].file_count, 0);
  const fileReads = query.mock.calls.filter(({ arguments: [sql] }) => sql.includes("FROM media_files"));
  assert.equal(fileReads.length, 1);
  assert.deepEqual(fileReads[0].arguments[1], [withFiles.id, metadataOnly.id]);
});

test("browse batches named associations for the current page and preserves distinct definitions and workspace interpretations", async (t) => {
  await seedVoucher();
  await fixture.query("UPDATE species_descriptions SET interpretation_label = 'Ventral comparison' WHERE id = 1");
  await fixture.query("INSERT INTO characters (id, name) VALUES (9007199254740993, 'Setae')");
  await fixture.query("INSERT INTO character_states (id, character_id, name) VALUES (9007199254740994, 9007199254740993, 'Bare')");
  const primary = await create({ title: "A linked asset", associations: [
    { type: "specimen", specimen_reference_id: "1", caption: "Full detail only" },
    { type: "character", character_id: "1", display_order: 4 },
    { type: "character", character_id: "9007199254740993", display_order: 2 },
    { type: "character_state", character_state_id: "1", display_order: 3 },
    { type: "character_state", character_state_id: "9007199254740994", display_order: 1 },
    { type: "description", description_id: "1" },
    { type: "taxon", scientific_name: "Testphora alpha", taxon_rank: "species", species_id: "1" },
  ] });
  const second = await create({ title: "B shares a voucher", associations: [{ type: "specimen", specimen_reference_id: "1" }] });
  const third = await create({ title: "C other page" });

  const query = t.mock.method(fixture.db, "query");
  const browse = await search({ sort: "title_asc", limit: 2 }, [primary.id, second.id]);
  const associationReads = query.mock.calls.filter(({ arguments: [sql] }) =>
    /FROM (specimen_media|character_media|character_state_media|description_media|taxon_media) m\b/.test(sql));
  assert.equal(associationReads.length, 6);
  for (const { arguments: [sql, bindings] } of associationReads) {
    assert.match(sql, /m\.media_asset_id IN \(\?, \?\)/);
    assert.deepEqual(bindings, [primary.id, second.id]);
  }
  assert.deepEqual(browse.pagination, { page: 1, limit: 2, total: 3, total_pages: 2 });
  const [asset, shared] = browse.assets;
  assert.deepEqual(asset.association_counts, { specimen: 1, character: 2, character_state: 2, description: 1, taxon: 1 });
  assert.deepEqual(asset.match_reasons, []);
  const { specimens, characters, character_states, descriptions, taxa } = asset.association_summaries;
  assert.equal(specimens[0].voucher_identity, "LACM ENT P123");
  assert.equal(Object.hasOwn(specimens[0], "caption"), false);
  assert.deepEqual(specimens[0].workspace_identifications, [
    { workspace_id: "1", workspace_name: "Canada", species_id: "1", species_name: "Testphora alpha" },
    { workspace_id: "2", workspace_name: "USA", species_id: "2", species_name: "Otherphora sp. JH-04" },
  ]);
  assert.deepEqual(shared.association_summaries.specimens, specimens);
  assert.deepEqual(shared.association_summaries.taxa, []);
  assert.deepEqual(characters, [
    { character_id: "9007199254740993", character_name: "Setae" },
    { character_id: "1", character_name: "Setae" },
  ]);
  assert.deepEqual(character_states, [
    { character_state_id: "9007199254740994", character_id: "9007199254740993", character_name: "Setae", state_name: "Bare" },
    { character_state_id: "1", character_id: "1", character_name: "Setae", state_name: "Bare" },
  ]);
  assert.deepEqual(descriptions, [
    { description_id: "1", species_id: "1", species_name: "Testphora alpha", workspace_id: "1",
      workspace_name: "Canada", sex_scope: "female", interpretation_label: "Ventral comparison" },
  ]);
  assert.deepEqual(taxa, [
    { id: primary.taxa[0].id, scientific_name: "Testphora alpha", taxon_rank: "species", species_id: "1" },
  ]);

  const next = await search({ sort: "title_asc", limit: 2, page: 2 }, [third.id]);
  assert.deepEqual(next.assets[0].association_summaries, { specimens: [], taxa: [], characters: [], character_states: [], descriptions: [] });
  const matched = await search({ q: "Testphora alpha", sort: "title_asc", limit: 1 }, [primary.id]);
  assert.equal(matched.pagination.total, 2);
  assert.deepEqual(matched.assets[0].association_summaries, asset.association_summaries);
});
