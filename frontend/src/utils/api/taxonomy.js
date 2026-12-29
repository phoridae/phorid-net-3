import { auth } from "../../firebase";
import { apiUrl } from "./config";

async function taxonomyRequest(path, { signal, method = "GET", body, fallback = "Taxonomy request failed. Please try again.", forbidden = "Admin access is required for taxonomy tools." } = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error("You must be signed in.");

  const token = await user.getIdToken();
  const response = await fetch(apiUrl(`/api/taxonomy${path}`), {
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    signal, ...(method !== "GET" ? { method } : {}), ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    if (response.status === 401) throw new Error("Your session could not be verified. Please sign in again.");
    if (response.status === 403) throw Object.assign(new Error(forbidden), { status: 403 });
    throw Object.assign(new Error(typeof data?.error === "string" ? data.error : fallback), { status: response.status });
  }
  return data;
}

export async function fetchTaxonomyWorkspaces({ signal } = {}) {
  const data = await taxonomyRequest("/workspaces", { signal, fallback: "Could not load taxonomy workspaces. Please try again." });
  if (!Array.isArray(data)) throw new Error("The workspace API returned an unexpected response.");
  return data;
}

export const createTaxonomyWorkspace = (body, options) => taxonomyRequest("/workspaces", { ...options, method: "POST", body });
export const updateTaxonomyWorkspace = (id, body, options) => taxonomyRequest(`/workspaces/${encodeURIComponent(id)}`, { ...options, method: "PATCH", body });

export const fetchWorkspaceSpecies = (id, options) => taxonomyRequest(`/workspaces/${encodeURIComponent(id)}/species`, options);
export const searchTaxonomySpecies = (q, options) => taxonomyRequest(`/species/search?q=${encodeURIComponent(q)}`, options);
export async function lookupTaxonomyTaxa(q, rank = "SPECIES", options) {
  const data = await taxonomyRequest(`/lookup/gbif/taxa?${new URLSearchParams({ q, rank })}`, options);
  return data.results;
}
export const createTaxonomySpecies = (body) => taxonomyRequest("/species", { method: "POST", body });
export const addWorkspaceSpecies = (id, speciesId) => taxonomyRequest(`/workspaces/${encodeURIComponent(id)}/species`, { method: "POST", body: { species_id: speciesId } });
export const importWorkspaceSpecies = (id, colId) => taxonomyRequest(`/workspaces/${encodeURIComponent(id)}/species/import`, { method: "POST", body: { col_xr_taxon_key: colId } });
export const removeWorkspaceSpecies = (id, speciesId) => taxonomyRequest(`/workspaces/${encodeURIComponent(id)}/species/${encodeURIComponent(speciesId)}`, { method: "DELETE" });

export const fetchWorkspaceCharacters = (id, options) => taxonomyRequest(`/workspaces/${encodeURIComponent(id)}/characters`, options);
export function fetchCharacterLibrary(id, { query = "", filter = "all", region, sourceWorkspaceId, page = 1, signal } = {}) {
  const params = new URLSearchParams({ filter, page });
  if (query) params.set("q", query);
  if (region) params.set("region", region);
  if (sourceWorkspaceId) params.set("source_workspace_id", sourceWorkspaceId);
  return taxonomyRequest(`/workspaces/${encodeURIComponent(id)}/character-library?${params}`, { signal });
}
export const searchTaxonomyCharacters = (q, options) => taxonomyRequest(`/characters/search?q=${encodeURIComponent(q)}`, options);
export const fetchTaxonomyCharacter = (id, options) => taxonomyRequest(`/characters/${encodeURIComponent(id)}`, options);
export const fetchIdentificationKeys = (options) => taxonomyRequest("/keys", options);
const keyPath = (id) => `/keys/${encodeURIComponent(id)}`;
export const fetchKeyDraft = (id, options) => taxonomyRequest(`${keyPath(id)}/draft`, options);
export const createKeyDraft = (body) => taxonomyRequest("/keys", { method: "POST", body });
export const updateKeyDraft = (id, body) => taxonomyRequest(`${keyPath(id)}/draft`, { method: "PUT", body });
export const deleteKeyDraft = (id) => taxonomyRequest(keyPath(id), { method: "DELETE" });
export const previewKeySelection = (body, options) => taxonomyRequest("/keys/preview", { ...options, method: "POST", body });
export const fetchKeyDescriptionOptions = ({ signal, ...filters }) => taxonomyRequest(
  `/keys/description-options?${new URLSearchParams(Object.entries(filters).filter(([, value]) => value != null && value !== ""))}`, { signal },
);
export const searchKeySourcePublications = (q, options) => taxonomyRequest(`/keys/source-publications?${new URLSearchParams({ q })}`, options);
export const fetchCharacterUsage = (id, options) => taxonomyRequest(`/characters/${encodeURIComponent(id)}/usage`, options);
export const createCharacterWithStates = (body) => taxonomyRequest("/characters/with-states", { method: "POST", body });
export const updateTaxonomyCharacter = (id, body) => taxonomyRequest(`/characters/${encodeURIComponent(id)}`, { method: "PATCH", body });
export const addCharacterState = (id, body) => taxonomyRequest(`/characters/${encodeURIComponent(id)}/states`, { method: "POST", body });
export const removeCharacterState = (id, stateId) => taxonomyRequest(`/characters/${encodeURIComponent(id)}/states/${encodeURIComponent(stateId)}`, { method: "DELETE" });
export const addWorkspaceCharacter = (id, characterId) => taxonomyRequest(`/workspaces/${encodeURIComponent(id)}/characters`, { method: "POST", body: { character_id: characterId } });
export const addWorkspaceCharacters = (id, characterIds, options) =>
  taxonomyRequest(`/workspaces/${encodeURIComponent(id)}/characters/bulk`, {
    ...options, method: "POST", body: { character_ids: characterIds },
  });
export const removeWorkspaceCharacter = (id, characterId) => taxonomyRequest(`/workspaces/${encodeURIComponent(id)}/characters/${encodeURIComponent(characterId)}`, { method: "DELETE" });

export const searchTaxonomySpecimens = (q, { workspaceId, ...options } = {}) => taxonomyRequest(`/specimen-references/search?${new URLSearchParams({ q, ...(workspaceId ? { workspace_id: workspaceId } : {}) })}`, options);
export const fetchTaxonomySpecimen = (id, { workspaceId, ...options } = {}) => taxonomyRequest(`/specimen-references/${encodeURIComponent(id)}${workspaceId ? `?workspace_id=${encodeURIComponent(workspaceId)}` : ""}`, options);
export const findSpecimenDuplicates = (metadata) => taxonomyRequest(`/specimen-references/duplicates?${new URLSearchParams(metadata)}`);
export const lookupGbifSpecimens = (q, source = "cache", { workspaceId, ...options } = {}) => taxonomyRequest(`/lookup/gbif/specimens?${new URLSearchParams({ q, source, ...(workspaceId ? { workspace_id: workspaceId } : {}) })}`, options);
export const createTaxonomySpecimen = (body) => taxonomyRequest("/specimen-references", { method: "POST", body });
export const importTaxonomySpecimen = (body) => taxonomyRequest("/specimen-references/import", { method: "POST", body });
export const updateTaxonomySpecimen = (id, body) => taxonomyRequest(`/specimen-references/${encodeURIComponent(id)}`, { method: "PATCH", body });
export const importTaxonomySpecies = (colId) => taxonomyRequest("/species/import", { method: "POST", body: { col_xr_taxon_key: colId } });

export const fetchWorkspaceSpecimenIdentification = (workspaceId, specimenId, options) => taxonomyRequest(`/workspaces/${encodeURIComponent(workspaceId)}/specimens/${encodeURIComponent(specimenId)}/identification`, options);
export const fetchSpecimenIdentificationSuggestion = (workspaceId, specimenId, options) => taxonomyRequest(`/workspaces/${encodeURIComponent(workspaceId)}/specimens/${encodeURIComponent(specimenId)}/identification-suggestion`, options);
export const putWorkspaceSpecimenIdentification = (workspaceId, specimenId, body) => taxonomyRequest(`/workspaces/${encodeURIComponent(workspaceId)}/specimens/${encodeURIComponent(specimenId)}/identification`, { method: "PUT", body });
export const fetchSpecimenExternalTaxonomy = (id, source = "cache", options) => taxonomyRequest(`/specimen-references/${encodeURIComponent(id)}/external-taxonomy?source=${encodeURIComponent(source)}`, options);

export const fetchWorkspaceSpecimens = (workspaceId, q = "", options) => taxonomyRequest(`/workspaces/${encodeURIComponent(workspaceId)}/specimens?${new URLSearchParams({ q })}`, options);

export function fetchWorkspaceSpecimenMatrix(workspaceId, { speciesId, page = 1, pageSize, signal } = {}) {
  const query = new URLSearchParams({ page });
  if (speciesId) query.set("species_id", speciesId);
  if (pageSize != null) query.set("page_size", pageSize);
  return taxonomyRequest(`/workspaces/${encodeURIComponent(workspaceId)}/specimen-matrix?${query}`, {
    signal, fallback: "Could not load the specimen scoring matrix. Please try again.",
  });
}

export const createSpecimenObservation = (specimenId, body) => taxonomyRequest(`/specimen-references/${encodeURIComponent(specimenId)}/observations`, { method: "POST", body });

export const updateSpecimenObservation = (id, body) => taxonomyRequest(`/specimen-observations/${encodeURIComponent(id)}`, {
  method: "PATCH", body, forbidden: "Only the researcher who recorded this observation can edit it.",
});

export const deleteSpecimenObservation = (id) => taxonomyRequest(`/specimen-observations/${encodeURIComponent(id)}`, {
  method: "DELETE", fallback: "Could not delete the observation. Please try again.",
  forbidden: "Only the researcher who recorded this observation can delete it.",
});

const workspaceDescriptions = (workspaceId) => `/workspaces/${encodeURIComponent(workspaceId)}/descriptions`;
const speciesSynthesis = (workspaceId, speciesId) => `/workspaces/${encodeURIComponent(workspaceId)}/species/${encodeURIComponent(speciesId)}`;
const descriptionPath = (id) => `/descriptions/${encodeURIComponent(id)}`;

export const fetchWorkspaceDescriptions = (workspaceId, { speciesId, ...options } = {}) =>
  taxonomyRequest(`${workspaceDescriptions(workspaceId)}${speciesId ? `?${new URLSearchParams({ species_id: speciesId })}` : ""}`, options);
export const fetchSpeciesDescription = (id, options) => taxonomyRequest(descriptionPath(id), options);
export const fetchDescriptionCandidates = (workspaceId, speciesId, options) =>
  taxonomyRequest(`${speciesSynthesis(workspaceId, speciesId)}/synthesis-candidates`, options);
export const previewDescriptionSynthesis = (workspaceId, speciesId, body, options) =>
  taxonomyRequest(`${speciesSynthesis(workspaceId, speciesId)}/synthesis-preview`, { ...options, method: "POST", body });
export const createSpeciesDescription = (workspaceId, speciesId, body) =>
  taxonomyRequest(`${speciesSynthesis(workspaceId, speciesId)}/descriptions`, { method: "POST", body });
export const updateDescriptionSynthesis = (workspaceId, speciesId, id, body) =>
  taxonomyRequest(`${speciesSynthesis(workspaceId, speciesId)}/descriptions/${encodeURIComponent(id)}/synthesis`, { method: "PUT", body });
export const updateDescriptionMetadata = (id, body) => taxonomyRequest(descriptionPath(id), { method: "PATCH", body });
export const duplicateSpeciesDescription = (id, body) => taxonomyRequest(`${descriptionPath(id)}/duplicate`, { method: "POST", body });
export const deleteSpeciesDescription = (id) => taxonomyRequest(descriptionPath(id), { method: "DELETE" });
