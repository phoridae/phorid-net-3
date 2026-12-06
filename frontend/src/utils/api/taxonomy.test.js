import { auth } from "../../firebase";
import { apiUrl } from "./config";
import { addCharacterState, addWorkspaceCharacter, createCharacterWithStates, fetchCharacterUsage, fetchTaxonomyCharacter, fetchTaxonomyWorkspaces, fetchWorkspaceCharacters, importWorkspaceSpecies, removeCharacterState, removeWorkspaceCharacter, removeWorkspaceSpecies, searchTaxonomyCharacters, updateTaxonomyCharacter } from "./taxonomy";
import { createTaxonomySpecimen, fetchTaxonomySpecimen, findSpecimenDuplicates, importTaxonomySpecimen, importTaxonomySpecies, lookupGbifSpecimens, searchTaxonomySpecimens, updateTaxonomySpecimen, fetchWorkspaceSpecimens, fetchWorkspaceSpecimenIdentification, putWorkspaceSpecimenIdentification, fetchSpecimenExternalTaxonomy } from "./taxonomy";
import { createTaxonomyWorkspace, fetchSpecimenIdentificationSuggestion, updateTaxonomyWorkspace } from "./taxonomy";

jest.mock("../../firebase", () => ({ auth: { currentUser: null } }));
const originalFetch = global.fetch;
beforeEach(() => {
  auth.currentUser = { getIdToken: jest.fn().mockResolvedValue("firebase-token") };
  global.fetch = jest.fn();
});
afterAll(() => { global.fetch = originalFetch; });

test("uses the configured API URL, Firebase bearer token and cancellation signal", async () => {
  const data = [{ id: "9007199254740993", name: "Revision" }];
  fetch.mockResolvedValue({ ok: true, json: async () => data });
  const controller = new AbortController();
  expect(await fetchTaxonomyWorkspaces({ signal: controller.signal })).toEqual(data);
  expect(fetch).toHaveBeenCalledWith(apiUrl("/api/taxonomy/workspaces"), {
    headers: { Authorization: "Bearer firebase-token" }, signal: controller.signal,
  });
});

test("does not send unauthenticated requests", async () => {
  auth.currentUser = null;
  await expect(fetchTaxonomyWorkspaces()).rejects.toThrow("You must be signed in.");
  expect(fetch).not.toHaveBeenCalled();
});

test.each([
  [401, "Your session could not be verified"],
  [403, "Admin access is required"],
  [500, "Database unavailable"],
])("reports HTTP %s as a controlled error", async (status, message) => {
  fetch.mockResolvedValue({ ok: false, status, json: async () => ({ error: "Database unavailable" }) });
  await expect(fetchTaxonomyWorkspaces()).rejects.toThrow(message);
});

test("handles malformed/error responses without displaying server HTML", async () => {
  fetch.mockResolvedValueOnce({ ok: false, status: 502, json: async () => { throw new Error("HTML response"); } });
  await expect(fetchTaxonomyWorkspaces()).rejects.toThrow("Could not load taxonomy workspaces");
  fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ unexpected: true }) });
  await expect(fetchTaxonomyWorkspaces()).rejects.toThrow("unexpected response");
});

test("creates and edits workspace metadata with Firebase authentication and exact workspace IDs", async () => {
  const controller = new AbortController();
  const id = "9007199254740993";
  const create = { name: "Revision", description: null };
  const edit = { name: "Revised", description: "Field notes" };
  const created = { ...create, id, owner_uid: "editor", visibility: "private" };
  const updated = { ...created, ...edit };
  fetch.mockResolvedValueOnce({ ok: true, status: 201, json: async () => created });
  fetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => updated });
  await expect(createTaxonomyWorkspace(create, { signal: controller.signal })).resolves.toEqual(created);
  await expect(updateTaxonomyWorkspace(id, edit, { signal: controller.signal })).resolves.toEqual(updated);
  const options = { headers: { Authorization: "Bearer firebase-token", "Content-Type": "application/json" }, signal: controller.signal };
  expect(fetch).toHaveBeenNthCalledWith(1, apiUrl("/api/taxonomy/workspaces"), { ...options, method: "POST", body: JSON.stringify(create) });
  expect(fetch).toHaveBeenNthCalledWith(2, apiUrl(`/api/taxonomy/workspaces/${id}`), { ...options, method: "PATCH", body: JSON.stringify(edit) });
});

test("imports only the selected COL ID using JSON and a Firebase bearer token", async () => {
  fetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ species: { id: "2" } }) });
  await importWorkspaceSpecies("4", "FQL6");
  expect(fetch).toHaveBeenCalledWith(apiUrl("/api/taxonomy/workspaces/4/species/import"), expect.objectContaining({
    method: "POST", body: JSON.stringify({ col_xr_taxon_key: "FQL6" }),
    headers: { Authorization: "Bearer firebase-token", "Content-Type": "application/json" },
  }));
});

test("membership DELETE handles an empty 204 response and preserves controlled conflict status", async () => {
  fetch.mockResolvedValueOnce({ ok: true, status: 204 });
  expect(await removeWorkspaceSpecies("4", "2")).toBeNull();
  expect(fetch).toHaveBeenCalledWith(apiUrl("/api/taxonomy/workspaces/4/species/2"), expect.objectContaining({ method: "DELETE" }));
  fetch.mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ error: "Descriptions are used by an identification key" }) });
  await expect(removeWorkspaceSpecies("4", "2")).rejects.toMatchObject({ status: 409 });
});

test.each([
  [() => fetchWorkspaceCharacters("4"), "/workspaces/4/characters"],
  [() => searchTaxonomyCharacters("Thorax setae"), "/characters/search?q=Thorax%20setae"],
  [() => fetchTaxonomyCharacter("9007199254740993"), "/characters/9007199254740993"],
  [() => fetchCharacterUsage("1"), "/characters/1/usage"],
])("character reads use authenticated taxonomy requests (%#)", async (request, path) => {
  fetch.mockResolvedValue({ ok: true, json: async () => [] });
  await request();
  expect(fetch).toHaveBeenCalledWith(apiUrl(`/api/taxonomy${path}`), expect.objectContaining({ headers: { Authorization: "Bearer firebase-token" } }));
});

test.each([
  [() => createCharacterWithStates({ name: "Setae", workspace_id: "4", states: [{ name: "bare" }] }), "/characters/with-states", "POST", { name: "Setae", workspace_id: "4", states: [{ name: "bare" }] }],
  [() => updateTaxonomyCharacter("1", { description: "Definition" }), "/characters/1", "PATCH", { description: "Definition" }],
  [() => addWorkspaceCharacter("4", "1"), "/workspaces/4/characters", "POST", { character_id: "1" }],
  [() => addCharacterState("1", { name: "bare", display_order: 0 }), "/characters/1/states", "POST", { name: "bare", display_order: 0 }],
])("character writes preserve JSON bodies and server authorization (%#)", async (request, path, method, body) => {
  fetch.mockResolvedValue({ ok: true, json: async () => ({ id: "1" }) });
  await request();
  expect(fetch).toHaveBeenCalledWith(apiUrl(`/api/taxonomy${path}`), expect.objectContaining({ method, body: JSON.stringify(body), headers: { Authorization: "Bearer firebase-token", "Content-Type": "application/json" } }));
});

test("character membership and state DELETEs handle 204 without deleting the global character", async () => {
  fetch.mockResolvedValue({ ok: true, status: 204 });
  await expect(removeWorkspaceCharacter("4", "1")).resolves.toBeNull();
  await expect(removeCharacterState("1", "2")).resolves.toBeNull();
  expect(fetch).toHaveBeenNthCalledWith(1, apiUrl("/api/taxonomy/workspaces/4/characters/1"), expect.objectContaining({ method: "DELETE" }));
  expect(fetch).toHaveBeenNthCalledWith(2, apiUrl("/api/taxonomy/characters/1/states/2"), expect.objectContaining({ method: "DELETE" }));
});

test.each([
  [() => searchTaxonomySpecimens("USNM 123"), "/specimen-references/search?q=USNM+123"],
  [() => fetchTaxonomySpecimen("9007199254740993"), "/specimen-references/9007199254740993"],
  [() => findSpecimenDuplicates({ institution_code: "USNM", catalog_number: "123" }), "/specimen-references/duplicates?institution_code=USNM&catalog_number=123"],
  [() => findSpecimenDuplicates({ institution_code: "LACM", collection_code: "ENT", catalog_number: "12345" }), "/specimen-references/duplicates?institution_code=LACM&collection_code=ENT&catalog_number=12345"],
  [() => lookupGbifSpecimens("LACM wellsorum"), "/lookup/gbif/specimens?q=LACM+wellsorum&source=cache"],
  [() => lookupGbifSpecimens("4021395742", "live_gbif"), "/lookup/gbif/specimens?q=4021395742&source=live_gbif"],
])("global specimen reads use authenticated backend URLs without workspace IDs (%#)", async (request, path) => {
  fetch.mockResolvedValue({ ok: true, json: async () => [] });
  await request();
  expect(fetch).toHaveBeenCalledWith(apiUrl(`/api/taxonomy${path}`), expect.objectContaining({ headers: { Authorization: "Bearer firebase-token" } }));
});

test.each([
  [() => createTaxonomySpecimen({ workspace_id: "2", species_id: "9", reference_type: "local" }), "/specimen-references", "POST", { workspace_id: "2", species_id: "9", reference_type: "local" }],
  [() => createTaxonomySpecimen({ workspace_id: "2", species_id: "9", reference_type: "local", collection_code: "ENT" }), "/specimen-references", "POST", { workspace_id: "2", species_id: "9", reference_type: "local", collection_code: "ENT" }],
  [() => importTaxonomySpecimen({ workspace_id: "2", species_id: "4", gbif_occurrence_key: "4021395742" }), "/specimen-references/import", "POST", { workspace_id: "2", species_id: "4", gbif_occurrence_key: "4021395742" }],
  [() => updateTaxonomySpecimen("17", { notes: "Voucher condition" }), "/specimen-references/17", "PATCH", { notes: "Voucher condition" }],
  [() => updateTaxonomySpecimen("17", { collection_code: null }), "/specimen-references/17", "PATCH", { collection_code: null }],
  [() => importTaxonomySpecies("8CYC6"), "/species/import", "POST", { col_xr_taxon_key: "8CYC6" }],
])("global specimen/species writes preserve string IDs and JSON (%#)", async (request, path, method, body) => {
  fetch.mockResolvedValue({ ok: true, json: async () => ({ id: "17" }) });
  await request();
  expect(fetch).toHaveBeenCalledWith(apiUrl(`/api/taxonomy${path}`), expect.objectContaining({ method, body: JSON.stringify(body), headers: { Authorization: "Bearer firebase-token", "Content-Type": "application/json" } }));
});

test.each([
  [() => fetchWorkspaceSpecimens("2", "LACM"), "/workspaces/2/specimens?q=LACM", "GET"],
  [() => lookupGbifSpecimens("LACM", "cache", { workspaceId: "2" }), "/lookup/gbif/specimens?q=LACM&source=cache&workspace_id=2", "GET"],
  [() => fetchWorkspaceSpecimenIdentification("2", "17"), "/workspaces/2/specimens/17/identification", "GET"],
  [() => fetchSpecimenIdentificationSuggestion("2", "17"), "/workspaces/2/specimens/17/identification-suggestion", "GET"],
  [() => putWorkspaceSpecimenIdentification("2", "17", { species_id: "9", notes: "WIP interpretation" }), "/workspaces/2/specimens/17/identification", "PUT"],
  [() => searchTaxonomySpecimens("LACM", { workspaceId: "2" }), "/specimen-references/search?q=LACM&workspace_id=2", "GET"],
  [() => fetchTaxonomySpecimen("17", { workspaceId: "2" }), "/specimen-references/17?workspace_id=2", "GET"],
  [() => fetchSpecimenExternalTaxonomy("17", "live_gbif"), "/specimen-references/17/external-taxonomy?source=live_gbif", "GET"],
])("workspace specimen and external taxonomy APIs (%#)", async (request, path, method) => {
  fetch.mockResolvedValue({ ok: true, json: async () => ({}) });
  await request();
  expect(fetch).toHaveBeenCalledWith(apiUrl(`/api/taxonomy${path}`), expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer firebase-token" }), ...(method === "GET" ? {} : { method, body: JSON.stringify({ species_id: "9", notes: "WIP interpretation" }) }) }));
});
