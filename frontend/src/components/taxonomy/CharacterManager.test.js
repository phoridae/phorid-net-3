import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useOutletContext } from "react-router-dom";
import CharacterManager from "./CharacterManager";
import { addCharacterState, addWorkspaceCharacter, addWorkspaceCharacters, createCharacterWithStates, fetchCharacterLibrary, fetchCharacterUsage, fetchTaxonomyCharacter, fetchWorkspaceCharacters, removeCharacterState, removeWorkspaceCharacter, searchTaxonomyCharacters, updateTaxonomyCharacter } from "../../utils/api/taxonomy";

jest.mock("react-router-dom", () => ({ ...jest.requireActual("react-router-dom"), useOutletContext: jest.fn() }));
jest.mock("../../utils/api/taxonomy", () => ({ addCharacterState: jest.fn(), addWorkspaceCharacter: jest.fn(), addWorkspaceCharacters: jest.fn(), createCharacterWithStates: jest.fn(), fetchCharacterLibrary: jest.fn(), fetchCharacterUsage: jest.fn(), fetchTaxonomyCharacter: jest.fn(), fetchWorkspaceCharacters: jest.fn(), removeCharacterState: jest.fn(), removeWorkspaceCharacter: jest.fn(), searchTaxonomyCharacters: jest.fn(), updateTaxonomyCharacter: jest.fn() }));

// Ant Design portal/form interactions can take longer than Jest's default 5s on CI.
jest.setTimeout(15000);

const categorical = { id: "1", name: "Anepisternal setae", description: "Setation of the anepisternum.", anatomical_region: "Thorax", data_type: "categorical", unit: null, visibility: "shared", display_order: 0,
  states: [{ id: "11", name: "bare", description: "No setae", display_order: 0 }, { id: "12", name: "setose", description: "Setae present", display_order: 1 }] };
const numeric = { id: "2", name: "Body length", anatomical_region: "General", data_type: "numeric_range", unit: "mm", visibility: "private", display_order: 1, states: [] };
const usage = { workspace_count: 2, specimen_observation_count: 24, description_observation_count: 7, key_count: 2,
  states: [{ id: "11", specimen_observation_count: 2, description_observation_count: 1 }, { id: "12", specimen_observation_count: 0, description_observation_count: 0 }] };
const wing = { ...numeric, id: "3", name: "Wing length", anatomical_region: "Wing", in_workspace: false, observed_specimen_count: 7 };
const alternativeWing = { ...wing, id: "9007199254740993", description: "Alternative endpoints", observed_specimen_count: 2 };
const library = (characters, page = 1, total = characters.length) => ({
  characters, regions: ["Thorax", "Wing"], source_workspaces: [{ id: "9", name: "Reference workspace" }],
  pagination: { page, page_size: 2, total_characters: total },
});
const computed = window.getComputedStyle;
beforeEach(() => {
  window.matchMedia = jest.fn().mockImplementation((query) => ({ matches: false, media: query, addListener: jest.fn(), removeListener: jest.fn(), addEventListener: jest.fn(), removeEventListener: jest.fn() }));
  jest.spyOn(window, "getComputedStyle").mockImplementation((node) => computed(node));
  useOutletContext.mockReturnValue({ currentWorkspace: { id: "4", name: "Canada" } });
  fetchWorkspaceCharacters.mockResolvedValue([categorical, numeric]);
  fetchCharacterLibrary.mockResolvedValue(library([]));
  searchTaxonomyCharacters.mockResolvedValue([]);
  fetchTaxonomyCharacter.mockResolvedValue(categorical);
  fetchCharacterUsage.mockResolvedValue(usage);
  addWorkspaceCharacter.mockResolvedValue({});
  createCharacterWithStates.mockResolvedValue({ ...categorical, id: "3" });
  updateTaxonomyCharacter.mockResolvedValue(categorical);
  removeWorkspaceCharacter.mockResolvedValue(null);
  addCharacterState.mockResolvedValue({ id: "13" });
  removeCharacterState.mockResolvedValue(null);
});
afterEach(() => jest.restoreAllMocks());

async function openAdd() {
  const mounted = render(<CharacterManager />);
  const button = screen.getByRole("button", { name: "Add character" });
  await waitFor(() => expect(button).not.toBeDisabled());
  fireEvent.click(button);
  return mounted;
}
async function openEditor() {
  render(<CharacterManager />);
  await screen.findByText(categorical.name);
  fireEvent.click(screen.getAllByRole("button", { name: "View/edit character" })[0]);
  await screen.findByText("Shared global character");
}

test("workspace table shows global categorical states and numeric units", async () => {
  render(<CharacterManager />);
  expect(await screen.findByText("Anepisternal setae")).toBeInTheDocument();
  expect(screen.getByText("Thorax")).toBeInTheDocument();
  expect(screen.getByText("bare")).toBeInTheDocument();
  expect(screen.getByText("setose")).toBeInTheDocument();
  const numericRow = screen.getByText("Body length").closest("tr");
  expect(numericRow).toHaveTextContent("Numeric range · mm");
  expect(numericRow).not.toHaveTextContent("No states defined");
  expect(fetchWorkspaceCharacters).toHaveBeenCalledWith("4", expect.objectContaining({ signal: expect.any(AbortSignal) }));
});

test("browses from an empty query and preserves multiple exact IDs across pages and filters", async () => {
  const member = { ...categorical, in_workspace: true, observed_specimen_count: 0 };
  fetchCharacterLibrary.mockImplementation(async (_, { query, page }) => {
    if (query) return library([wing, alternativeWing]);
    return page === 1 ? library([member, wing], 1, 3) : library([alternativeWing], 2, 3);
  });
  addWorkspaceCharacters.mockResolvedValue({ added_character_ids: [wing.id, alternativeWing.id], existing_character_ids: [] });
  await openAdd();
  const modal = within(screen.getByRole("dialog"));
  expect(await modal.findByText("Wing length")).toBeInTheDocument();
  expect(modal.getByRole("button", { name: "Browse existing characters" })).toBeEnabled();
  expect(fetchCharacterLibrary).toHaveBeenCalledWith("4", expect.objectContaining({ query: "", page: 1, filter: "all" }));
  expect(modal.getByText("Already in this workspace")).toBeInTheDocument();
  expect(modal.getByText(categorical.description)).toBeInTheDocument();
  expect(modal.getByLabelText("Select Anepisternal setae (#1)")).toBeDisabled();
  expect(within(modal.getByText("Wing length").closest("tr")).getByText("7")).toBeInTheDocument();
  fireEvent.click(modal.getByLabelText("Select all on this page"));
  expect(modal.getByLabelText("Select Wing length (#3)")).toBeChecked();
  fireEvent.click(modal.getByTitle("2"));
  const alternative = await modal.findByLabelText(`Select Wing length (#${alternativeWing.id})`);
  expect(modal.getByText("1 selected")).toBeInTheDocument();
  fireEvent.click(alternative);
  expect(modal.getByText("2 selected")).toBeInTheDocument();

  const input = modal.getByLabelText("Search global characters");
  fireEvent.change(input, { target: { value: "Wi" } });
  fireEvent.change(input, { target: { value: "Wing" } });
  expect(await modal.findByLabelText("Select Wing length (#3)")).toBeChecked();
  expect(modal.getByLabelText(`Select Wing length (#${alternativeWing.id})`)).toBeChecked();
  expect(fetchCharacterLibrary).not.toHaveBeenCalledWith("4", expect.objectContaining({ query: "Wi" }));
  expect(fetchCharacterLibrary).toHaveBeenLastCalledWith("4", expect.objectContaining({ query: "Wing", page: 1 }));

  async function filter(label, option) {
    fireEvent.mouseDown(modal.getByLabelText(label));
    fireEvent.click(await screen.findByRole("option", { name: option }));
  }
  await filter("Anatomical region", "Wing");
  await filter("Used in workspace", "Reference workspace");
  await filter("Availability", "With observations and available to add");
  await waitFor(() => expect(fetchCharacterLibrary).toHaveBeenLastCalledWith("4", expect.objectContaining({
    query: "Wing", page: 1, filter: "observed", region: "Wing", sourceWorkspaceId: "9",
  })));
  expect(modal.getByText("2 selected")).toBeInTheDocument();
  fireEvent.click(modal.getByRole("button", { name: "Add selected characters" }));
  expect(await screen.findByText("Added 2 characters to this workspace.")).toBeInTheDocument();
  expect(addWorkspaceCharacters).toHaveBeenCalledWith("4", [wing.id, alternativeWing.id], expect.objectContaining({ signal: expect.any(AbortSignal) }));
  await waitFor(() => expect(fetchWorkspaceCharacters).toHaveBeenCalledTimes(2));
  expect(addWorkspaceCharacter).not.toHaveBeenCalled();
  expect(createCharacterWithStates).not.toHaveBeenCalled();
});

test("bulk reuse preserves the selection on failure and handles a membership added concurrently", async () => {
  fetchCharacterLibrary.mockResolvedValue(library([wing]));
  addWorkspaceCharacters.mockRejectedValueOnce(new Error("Temporary error"))
    .mockResolvedValueOnce({ added_character_ids: [], existing_character_ids: [wing.id] });
  await openAdd();
  const selection = await screen.findByLabelText("Select Wing length (#3)");
  fireEvent.click(selection);
  const add = screen.getByLabelText("Add selected characters");
  fireEvent.click(add);
  expect(await screen.findByText("Temporary error")).toBeInTheDocument();
  expect(selection).toBeChecked();
  const retry = screen.getByLabelText("Add selected characters");
  await waitFor(() => expect(retry).toBeEnabled());
  fireEvent.click(retry);
  expect(await screen.findByText("The selected characters are already in this workspace.")).toBeInTheDocument();
  expect(addWorkspaceCharacters).toHaveBeenCalledTimes(2);
  expect(createCharacterWithStates).not.toHaveBeenCalled();
});

test("switching workspaces discards a stale library response and selection", async () => {
  let resolveSearch;
  fetchCharacterLibrary.mockResolvedValueOnce(library([wing]))
    .mockReturnValueOnce(new Promise((resolve) => { resolveSearch = resolve; }))
    .mockResolvedValueOnce(library([alternativeWing]));
  const mounted = await openAdd();
  fireEvent.click(await screen.findByLabelText("Select Wing length (#3)"));
  fireEvent.change(screen.getByLabelText("Search global characters"), { target: { value: "Old workspace query" } });
  await waitFor(() => expect(fetchCharacterLibrary).toHaveBeenCalledTimes(2));
  const signal = fetchCharacterLibrary.mock.calls[1][1].signal;
  useOutletContext.mockReturnValue({ currentWorkspace: { id: "5", name: "USA" } });
  mounted.rerender(<CharacterManager />);
  expect(signal.aborted).toBe(true);
  const open = screen.getByRole("button", { name: "Add character" });
  await waitFor(() => expect(open).toBeEnabled());
  fireEvent.click(open);
  expect(await screen.findByText("Alternative endpoints")).toBeInTheDocument();
  await act(async () => resolveSearch(library([{ ...wing, name: "Stale result" }])));
  expect(screen.queryByText("Stale result")).not.toBeInTheDocument();
  expect(screen.getByText("0 selected")).toBeInTheDocument();
  expect(fetchCharacterLibrary).toHaveBeenLastCalledWith("5", expect.objectContaining({ query: "", filter: "all" }));
});

test("categorical creation sends ordered state definitions in one atomic request", async () => {
  await openAdd();
  fireEvent.click(screen.getByRole("button", { name: "Create new character" }));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Frons setation" } });
  fireEvent.click(screen.getByRole("button", { name: "Add state" }));
  fireEvent.change(screen.getByLabelText("State 1 name"), { target: { value: "bare" } });
  fireEvent.click(screen.getByRole("button", { name: "Add state" }));
  fireEvent.change(screen.getByLabelText("State 2 name"), { target: { value: "setose" } });
  fireEvent.change(screen.getByLabelText("State 2 description"), { target: { value: "Setae present" } });
  fireEvent.click(screen.getByRole("button", { name: "Move state 2 up" }));
  expect(screen.getByLabelText("State 1 name")).toHaveValue("setose");
  fireEvent.click(screen.getByRole("button", { name: "Create and add to workspace" }));
  await screen.findByText("Anepisternal setae added to workspace.");
  expect(createCharacterWithStates).toHaveBeenCalledWith(expect.objectContaining({ name: "Frons setation", workspace_id: "4", data_type: "categorical", unit: null,
    states: [{ name: "setose", description: "Setae present" }, { name: "bare", description: null }] }));
  expect(addCharacterState).not.toHaveBeenCalled();
  expect(addWorkspaceCharacter).not.toHaveBeenCalled();
});

test("numeric creation omits categorical states and retains form values after a controlled error", async () => {
  createCharacterWithStates.mockRejectedValueOnce(new Error("Edit conflicts with existing data"));
  await openAdd();
  fireEvent.click(screen.getByRole("button", { name: "Create new character" }));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Wing length" } });
  fireEvent.mouseDown(screen.getByLabelText("Data type"));
  fireEvent.click(await screen.findByText("Numeric range", { selector: ".ant-select-item-option-content" }));
  fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "mm" } });
  expect(screen.queryByRole("button", { name: "Add state" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Create and add to workspace" }));
  expect(await screen.findByText("Edit conflicts with existing data")).toBeInTheDocument();
  expect(screen.getByLabelText("Name")).toHaveValue("Wing length");
  expect(createCharacterWithStates).toHaveBeenCalledWith(expect.objectContaining({ data_type: "numeric_range", unit: "mm", states: [] }));
  fireEvent.click(screen.getByRole("button", { name: "Create and add to workspace" }));
  await screen.findByText("Anepisternal setae added to workspace.");
});

test("editing waits for usage, warns about shared effects and requires acknowledgement", async () => {
  await openEditor();
  expect(fetchCharacterUsage).toHaveBeenCalledWith("1", expect.objectContaining({ signal: expect.any(AbortSignal) }));
  expect(screen.getByText("This is a shared global character. Changes affect every workspace and observation that uses it.")).toBeInTheDocument();
  expect(screen.getByText(/24 specimen observation/)).toBeInTheDocument();
  expect(screen.getByLabelText("Name")).toBeDisabled();
  fireEvent.click(screen.getByRole("checkbox", { name: /I understand/ }));
  expect(screen.getByRole("button", { name: "State in use" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Clarified definition" } });
  fireEvent.click(screen.getByRole("button", { name: "Save global changes" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(updateTaxonomyCharacter).toHaveBeenCalledWith("1", expect.objectContaining({ description: "Clarified definition" }));
});

test("new interpretation starts with source fields and states but never updates original IDs", async () => {
  await openEditor();
  fireEvent.click(screen.getByRole("button", { name: "Create a new interpretation" }));
  expect(screen.getByLabelText("Name")).toHaveValue(categorical.name);
  expect(screen.getByLabelText("Description")).toHaveValue(categorical.description);
  expect(screen.getByLabelText("Anatomical region")).toHaveValue("Thorax");
  expect(screen.getByLabelText("State 1 name")).toHaveValue("bare");
  expect(screen.getByLabelText("State 2 description")).toHaveValue("Setae present");
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Anepisternal setae — alternative" } });
  fireEvent.change(screen.getByLabelText("State 1 name"), { target: { value: "no visible setae" } });
  fireEvent.click(screen.getByRole("button", { name: "Create and add to workspace" }));
  await screen.findByText("Anepisternal setae added to workspace.");
  const sent = createCharacterWithStates.mock.calls[0][0];
  expect(sent.name).toBe("Anepisternal setae — alternative");
  expect(sent.states).toEqual([{ name: "no visible setae", description: "No setae" }, { name: "setose", description: "Setae present" }]);
  expect(sent).not.toHaveProperty("id");
  expect(updateTaxonomyCharacter).not.toHaveBeenCalled();
  expect(removeCharacterState).not.toHaveBeenCalled();
});

test("state deletion preserves controlled conflicts and state additions use the existing API", async () => {
  removeCharacterState.mockRejectedValue(Object.assign(new Error("State is used by specimen observations"), { status: 409 }));
  await openEditor();
  fireEvent.click(screen.getByRole("checkbox", { name: /I understand/ }));
  fireEvent.click(screen.getByRole("button", { name: "Remove state" }));
  fireEvent.click(await screen.findByRole("button", { name: "OK" }));
  expect(await screen.findByText("State is used by specimen observations")).toBeInTheDocument();
  expect(removeCharacterState).toHaveBeenCalledWith("1", "12");
  fireEvent.change(screen.getByLabelText("New state name"), { target: { value: "one large seta" } });
  fireEvent.click(screen.getByRole("button", { name: "Add state to global character" }));
  await waitFor(() => expect(addCharacterState).toHaveBeenCalledWith("1", { name: "one large seta", description: null, display_order: 2 }));
  await waitFor(() => expect(fetchCharacterUsage).toHaveBeenCalledTimes(2));
  await screen.findByText("Shared global character");
});

test("removal confirmation preserves global data and displays observation conflicts", async () => {
  removeWorkspaceCharacter.mockRejectedValueOnce(new Error("Workspace character has observations"));
  render(<CharacterManager />);
  await screen.findByText(categorical.name);
  fireEvent.click(screen.getAllByRole("button", { name: "Remove from workspace" })[0]);
  expect(await screen.findByText(/It will not be removed from other workspaces/)).toBeInTheDocument();
  expect(removeWorkspaceCharacter).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "OK" }));
  expect(await screen.findByText("Workspace character has observations")).toBeInTheDocument();
  expect(removeWorkspaceCharacter).toHaveBeenCalledWith("4", "1");
  expect(removeCharacterState).not.toHaveBeenCalled();
});

test("workspace and usage failures have retry paths and do not expose an unguarded editor", async () => {
  fetchWorkspaceCharacters.mockRejectedValueOnce(new Error("Workspace unavailable"));
  render(<CharacterManager />);
  expect(await screen.findByText("Workspace unavailable")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText(categorical.name);
  fetchCharacterUsage.mockRejectedValueOnce(new Error("Usage unavailable"));
  fireEvent.click(screen.getAllByRole("button", { name: "View/edit character" })[0]);
  expect(await screen.findByText("Usage unavailable")).toBeInTheDocument();
  expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("Shared global character");
});

test("global character search failures can be retried", async () => {
  fetchCharacterLibrary.mockRejectedValueOnce(new Error("Search unavailable")).mockResolvedValueOnce(library([categorical]));
  await openAdd();
  expect(await screen.findByText("Search unavailable")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry search" }));
  expect(await within(screen.getByRole("dialog")).findByText(categorical.description)).toBeInTheDocument();
});

async function openCreate(name) {
  await openAdd();
  fireEvent.click(screen.getByRole("button", { name: "Create new character" }));
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: name } });
}

test("creation debounces name lookup and warns about normalized exact names with definition details", async () => {
  searchTaxonomyCharacters.mockResolvedValue([categorical]);
  await openCreate("Anepisternal");
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "  ANEPISTERNAL—setae  " } });
  expect(searchTaxonomyCharacters).not.toHaveBeenCalled();
  await screen.findByText("A global character with the same name already exists.");
  expect(searchTaxonomyCharacters).toHaveBeenCalledWith("anepisternal setae", expect.objectContaining({ signal: expect.any(AbortSignal) }));
  expect(searchTaxonomyCharacters).toHaveBeenCalledTimes(2);
  const warning = within(screen.getByRole("alert"));
  expect(warning.getByText(categorical.name)).toBeInTheDocument();
  expect(warning.getByText("Thorax · Categorical")).toBeInTheDocument();
  expect(warning.getByText("bare")).toBeInTheDocument();
  expect(warning.getByText("setose")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Create and add to workspace" })).toBeEnabled();
});

test("creation suggests fuzzy names and shows numeric units", async () => {
  // The full search misses the different inflection; the broader prefix finds it.
  searchTaxonomyCharacters.mockImplementation(async (q) => q === "lengt" ? [numeric] : []);
  await openCreate("Body lengths");
  await screen.findByText("A similar global character may already exist.");
  const suggestion = within(screen.getByRole("alert"));
  expect(suggestion.getByText("Body length")).toBeInTheDocument();
  expect(suggestion.getByText("General · Numeric range")).toBeInTheDocument();
  expect(suggestion.getByText("Unit: mm")).toBeInTheDocument();
  expect(screen.queryByText("A global character with the same name already exists.")).not.toBeInTheDocument();
});

test("reuse from the creation warning adds the selected existing ID without creating a record", async () => {
  const alternative = { ...categorical, id: "33", anatomical_region: "Head" };
  searchTaxonomyCharacters.mockResolvedValue([categorical, alternative]);
  await openCreate(categorical.name);
  await screen.findByText("A global character with the same name already exists.");
  const warning = within(screen.getByRole("alert"));
  // Separate records with the same name are all preserved for selection.
  expect(warning.getAllByText(categorical.name)).toHaveLength(2);
  fireEvent.click(warning.getAllByRole("button", { name: "Use existing character" })[1]);
  await screen.findByText(`${categorical.name} added to workspace.`);
  expect(addWorkspaceCharacter).toHaveBeenCalledWith("4", "33");
  expect(createCharacterWithStates).not.toHaveBeenCalled();
});

test("continue creating new dismisses the warning and permits a duplicate name", async () => {
  searchTaxonomyCharacters.mockResolvedValue([categorical]);
  await openCreate(categorical.name);
  await screen.findByText("A global character with the same name already exists.");
  fireEvent.change(screen.getByLabelText("Description"), { target: { value: "A distinct interpretation" } });
  fireEvent.click(screen.getByRole("button", { name: "Continue creating new" }));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Name")).toHaveValue(categorical.name);
  fireEvent.click(screen.getByRole("button", { name: "Create and add to workspace" }));
  await screen.findByText(`${categorical.name} added to workspace.`);
  expect(createCharacterWithStates).toHaveBeenCalledWith(expect.objectContaining({ name: categorical.name, description: "A distinct interpretation", workspace_id: "4" }));
  expect(addWorkspaceCharacter).not.toHaveBeenCalled();
});

test("duplicate names can also be created directly while the warning is visible", async () => {
  searchTaxonomyCharacters.mockResolvedValue([categorical]);
  await openCreate(categorical.name);
  await screen.findByText("A global character with the same name already exists.");
  fireEvent.click(screen.getByRole("button", { name: "Create and add to workspace" }));
  await screen.findByText(`${categorical.name} added to workspace.`);
  expect(createCharacterWithStates).toHaveBeenCalledWith(expect.objectContaining({ name: categorical.name }));
});

test.each([{ results: [] }, { results: [categorical] }])("no similar name shows no warning even if search matches other metadata (%j)", async ({ results }) => {
  searchTaxonomyCharacters.mockResolvedValue(results);
  await openCreate("Thorax dimensions");
  await waitFor(() => expect(searchTaxonomyCharacters).toHaveBeenCalled());
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("changing names clears the warning and ignores stale search results", async () => {
  let resolveOld;
  searchTaxonomyCharacters.mockImplementation(() => new Promise((resolve) => { resolveOld = resolve; }));
  // Use a two-character query so only one request is needed.
  await openCreate("Ab");
  await waitFor(() => expect(searchTaxonomyCharacters).toHaveBeenCalledTimes(1));
  const signal = searchTaxonomyCharacters.mock.calls[0][1].signal;
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Z" } });
  expect(signal.aborted).toBe(true);
  await act(async () => resolveOld([{ ...categorical, name: "Ab" }]));
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("a failed advisory search does not prevent creation", async () => {
  searchTaxonomyCharacters.mockRejectedValue(new Error("Search unavailable"));
  await openCreate(categorical.name);
  await screen.findByText("Similar global characters could not be checked. You can still create this character.");
  fireEvent.click(screen.getByRole("button", { name: "Create and add to workspace" }));
  await screen.findByText(`${categorical.name} added to workspace.`);
  expect(createCharacterWithStates).toHaveBeenCalledWith(expect.objectContaining({ name: categorical.name }));
});
