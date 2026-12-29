import React from "react";
import { act, fireEvent, render as renderReact, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import TaxonomyWorkbench from "./TaxonomyWorkbench";
import TaxonomySection, { taxonomySections } from "../components/taxonomy/TaxonomySection";
import SpeciesManager from "../components/taxonomy/SpeciesManager";
import CharacterManager from "../components/taxonomy/CharacterManager";
import SpecimenManager from "../components/taxonomy/SpecimenManager";
import TaxonomyDataEntry from "../components/taxonomy/TaxonomyDataEntry";
import DescriptionManager from "../components/taxonomy/DescriptionManager";
import KeyManager from "../components/taxonomy/KeyManager";
import { useAuth } from "../auth/AuthContext";
import { createTaxonomyWorkspace, fetchIdentificationKeys, fetchTaxonomyWorkspaces, fetchWorkspaceCharacters, fetchWorkspaceDescriptions, fetchWorkspaceSpecies, searchTaxonomySpecimens, fetchWorkspaceSpecimens, fetchWorkspaceSpecimenMatrix, fetchTaxonomySpecimen, putWorkspaceSpecimenIdentification, searchTaxonomySpecies, updateTaxonomyWorkspace } from "../utils/api/taxonomy";

jest.mock("../auth/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("../utils/api/taxonomy", () => ({ createTaxonomyWorkspace: jest.fn(), fetchIdentificationKeys: jest.fn(), fetchTaxonomyWorkspaces: jest.fn(), fetchWorkspaceSpecies: jest.fn(), fetchWorkspaceCharacters: jest.fn(), fetchWorkspaceDescriptions: jest.fn(), searchTaxonomySpecimens: jest.fn(), fetchWorkspaceSpecimens: jest.fn(), fetchWorkspaceSpecimenMatrix: jest.fn(), fetchTaxonomySpecimen: jest.fn(), putWorkspaceSpecimenIdentification: jest.fn(), searchTaxonomySpecies: jest.fn(), updateTaxonomyWorkspace: jest.fn() }));

const sectionComponents = { species: SpeciesManager, characters: CharacterManager, specimens: SpecimenManager, "data-entry": TaxonomyDataEntry, descriptions: DescriptionManager, keys: KeyManager };
const emptyMatrix = { species: [], specimens: [], characters: [], observations: [], pagination: { page: 1, page_size: 25, total_specimens: 0 } };

const workspaces = [
  { id: "9007199254740993", name: "Canada revision", description: "Canadian research", visibility: "private", owner_uid: "another-researcher" },
  { id: "2", name: "USA revision", description: null, visibility: "shared", owner_uid: "editor" },
];

let initialPath;
function NavigationProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <div aria-label="Current path">{location.pathname}</div>
      <button onClick={() => navigate(-1)}>Back a section</button>
    </>
  );
}
function TestRouter({ children }) {
  return (
    <MemoryRouter initialEntries={[initialPath]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <NavigationProbe />
      <Routes>
        <Route path="/admin/taxonomy" element={children}>
          <Route index element={<Navigate to="species" replace />} />
          {taxonomySections.map(({ key }) => {
            const Section = sectionComponents[key] || TaxonomySection;
            return <Route key={key} path={key} element={<Section sectionKey={key} />} />;
          })}
          <Route path="*" element={<Navigate to="/admin/taxonomy/species" replace />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}
function render(ui) {
  return renderReact(ui, { wrapper: TestRouter });
}

beforeEach(() => {
  jest.resetAllMocks();
  window.matchMedia = jest.fn().mockImplementation((query) => ({ matches: false, media: query, addListener: jest.fn(), removeListener: jest.fn(), addEventListener: jest.fn(), removeEventListener: jest.fn() }));
  initialPath = "/admin/taxonomy";
  sessionStorage.clear();
  useAuth.mockReturnValue({ user: { uid: "editor" }, authLoading: false });
  fetchTaxonomyWorkspaces.mockResolvedValue(workspaces);
  fetchWorkspaceSpecies.mockResolvedValue([]);
  fetchWorkspaceCharacters.mockResolvedValue([]);
  fetchWorkspaceDescriptions.mockResolvedValue([]);
  fetchIdentificationKeys.mockResolvedValue([]);
  searchTaxonomySpecimens.mockResolvedValue([]);
  fetchWorkspaceSpecimens.mockResolvedValue([]);
  fetchWorkspaceSpecimenMatrix.mockResolvedValue(emptyMatrix);
});
afterEach(() => jest.restoreAllMocks());

async function chooseWorkspace(name) {
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Workspace:" })).not.toBeDisabled());
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Workspace:" }));
  fireEvent.click(await screen.findByText(name));
}

test("loads workspaces and permits selection regardless of owner without exposing UIDs", async () => {
  let resolve;
  fetchTaxonomyWorkspaces.mockReturnValue(new Promise((done) => { resolve = done; }));
  render(<TaxonomyWorkbench />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading workspaces");
  expect(screen.getByRole("combobox")).toBeDisabled();
  resolve(workspaces);
  await chooseWorkspace("Canada revision");
  const summary = screen.getByLabelText("Current workspace");
  expect(within(summary).getByRole("heading", { name: "Canada revision" })).toBeInTheDocument();
  expect(summary).toHaveTextContent("Canadian research");
  expect(summary).toHaveTextContent("Visibility: private");
  expect(screen.queryByText("another-researcher")).not.toBeInTheDocument();
  expect(sessionStorage.getItem("taxonomy-workspace:editor")).toBe("9007199254740993");
});

test("an empty database offers workspace creation and disables all six sections", async () => {
  initialPath = "/admin/taxonomy/specimens";
  fetchTaxonomyWorkspaces.mockResolvedValue([]);
  render(<TaxonomyWorkbench />);
  expect(await screen.findByRole("heading", { name: "No workspaces yet" })).toBeInTheDocument();
  expect(screen.getByText("Create your first workspace to begin curating taxonomy data.")).toBeInTheDocument();
  expect(screen.getByRole("combobox")).toBeDisabled();
  expect(screen.getByRole("button", { name: "New workspace" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Edit workspace" })).not.toBeInTheDocument();
  expect(screen.getAllByRole("tab")).toHaveLength(6);
  for (const tab of screen.getAllByRole("tab")) expect(tab).toHaveAttribute("aria-disabled", "true");
  expect(screen.queryByRole("button", { name: "Add specimen" })).not.toBeInTheDocument();
  expect(fetchWorkspaceSpecimens).not.toHaveBeenCalled();
});

test("creating a workspace validates the name, refreshes the selector and opens the current section", async () => {
  initialPath = "/admin/taxonomy/specimens";
  const created = { id: "9007199254740994", name: "First workspace", description: "Research notes", visibility: "private", owner_uid: "editor" };
  fetchTaxonomyWorkspaces.mockResolvedValueOnce([]).mockResolvedValueOnce([created]);
  createTaxonomyWorkspace.mockResolvedValue(created);
  render(<TaxonomyWorkbench />);
  await screen.findByRole("heading", { name: "No workspaces yet" });
  fireEvent.click(screen.getByRole("button", { name: "New workspace" }));
  const dialog = within(await screen.findByRole("dialog", { name: "New workspace" }));
  const create = dialog.getByRole("button", { name: "Create workspace" });
  fireEvent.click(create);
  expect(await dialog.findByText("Enter a workspace name.")).toBeInTheDocument();
  fireEvent.change(dialog.getByRole("textbox", { name: "Name" }), { target: { value: "   " } });
  fireEvent.click(create);
  expect(await dialog.findByText("Enter a workspace name.")).toBeInTheDocument();
  expect(createTaxonomyWorkspace).not.toHaveBeenCalled();
  fireEvent.change(dialog.getByRole("textbox", { name: "Name" }), { target: { value: " First workspace " } });
  fireEvent.change(dialog.getByRole("textbox", { name: "Description" }), { target: { value: "Research notes" } });
  fireEvent.click(create);

  expect(await screen.findByRole("heading", { name: "Specimens in First workspace" })).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(createTaxonomyWorkspace).toHaveBeenCalledWith({ name: created.name, description: created.description }, { signal: expect.any(AbortSignal) });
  expect(fetchTaxonomyWorkspaces).toHaveBeenCalledTimes(2);
  await waitFor(() => expect(fetchWorkspaceSpecimens).toHaveBeenCalledWith(created.id, "", expect.any(Object)));
  const summary = screen.getByLabelText("Current workspace");
  expect(summary).toHaveTextContent("First workspace");
  expect(summary).toHaveTextContent("Research notes");
  expect(summary).toHaveTextContent("Visibility: private");
  expect(summary).toHaveTextContent("All taxonomy admins can access this workspace.");
  for (const tab of screen.getAllByRole("tab")) expect(tab).not.toHaveAttribute("aria-disabled", "true");
  fireEvent.click(screen.getByRole("tab", { name: "Species" }));
  expect(await screen.findByRole("heading", { name: "Species in this workspace" })).toBeInTheDocument();
  expect(fetchWorkspaceSpecies).toHaveBeenCalledWith(created.id, expect.any(Object));
  expect(sessionStorage.getItem("taxonomy-workspace:editor")).toBe(created.id);
});

test("workspace creation prevents duplicate submissions and keeps input available after a failure", async () => {
  fetchTaxonomyWorkspaces.mockResolvedValue([]);
  let reject;
  createTaxonomyWorkspace.mockReturnValueOnce(new Promise((_, failure) => { reject = failure; }));
  createTaxonomyWorkspace.mockRejectedValueOnce(new Error("Still unavailable"));
  render(<TaxonomyWorkbench />);
  await screen.findByRole("heading", { name: "No workspaces yet" });
  fireEvent.click(screen.getByRole("button", { name: "New workspace" }));
  const dialog = within(await screen.findByRole("dialog"));
  const name = dialog.getByRole("textbox", { name: "Name" });
  const create = dialog.getByRole("button", { name: "Create workspace" });
  fireEvent.change(name, { target: { value: "First workspace" } });
  fireEvent.click(create);
  fireEvent.click(create);
  await waitFor(() => expect(name).toBeDisabled());
  expect(dialog.getByRole("button", { name: /Create workspace/ })).toBeDisabled();
  expect(createTaxonomyWorkspace).toHaveBeenCalledTimes(1);
  expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
  reject(new Error("Database unavailable"));
  expect(await dialog.findByRole("alert")).toHaveTextContent("Database unavailable");
  expect(name).toHaveValue("First workspace");
  expect(name).toBeEnabled();
  expect(fetchTaxonomyWorkspaces).toHaveBeenCalledTimes(1);
  const retry = await dialog.findByRole("button", { name: "Create workspace" });
  expect(retry).toBeEnabled();
  fireEvent.click(retry);
  expect(await dialog.findByText("Still unavailable")).toBeInTheDocument();
  expect(createTaxonomyWorkspace).toHaveBeenCalledTimes(2);
  expect(createTaxonomyWorkspace).toHaveBeenLastCalledWith({ name: "First workspace", description: null }, expect.any(Object));
});

test("editing refreshes the selected workspace name, description and available options", async () => {
  sessionStorage.setItem("taxonomy-workspace:editor", workspaces[0].id);
  const edited = { ...workspaces[0], name: "Canadian revision", description: "Updated notes" };
  updateTaxonomyWorkspace.mockResolvedValue(edited);
  fetchTaxonomyWorkspaces.mockResolvedValueOnce(workspaces)
    .mockResolvedValueOnce([edited, { ...workspaces[1], name: "Refreshed USA revision" }]);
  render(<TaxonomyWorkbench />);
  await screen.findByLabelText("Current workspace");
  fireEvent.click(screen.getByRole("button", { name: "Edit workspace" }));
  const dialog = within(await screen.findByRole("dialog", { name: "Edit workspace" }));
  const name = dialog.getByRole("textbox", { name: "Name" });
  const description = dialog.getByRole("textbox", { name: "Description" });
  expect(name).toHaveValue(workspaces[0].name);
  expect(description).toHaveValue(workspaces[0].description);
  fireEvent.change(name, { target: { value: edited.name } });
  fireEvent.change(description, { target: { value: edited.description } });
  fireEvent.click(dialog.getByRole("button", { name: "Save changes" }));
  expect(await within(screen.getByLabelText("Current workspace")).findByText(edited.description)).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(updateTaxonomyWorkspace).toHaveBeenCalledWith(edited.id, { name: edited.name, description: edited.description }, { signal: expect.any(AbortSignal) });
  expect(fetchTaxonomyWorkspaces).toHaveBeenCalledTimes(2);
  expect(screen.getByRole("combobox").closest(".ant-select")).toHaveTextContent(edited.name);
  await chooseWorkspace("Refreshed USA revision");
  expect(screen.getByLabelText("Current workspace")).toHaveTextContent("Refreshed USA revision");
});

test("shows errors and retries loading", async () => {
  fetchTaxonomyWorkspaces.mockRejectedValueOnce(new Error("Admin access required"));
  render(<TaxonomyWorkbench />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Admin access required");
  expect(screen.getByRole("combobox")).toBeDisabled();
  expect(screen.queryByRole("heading", { name: "No workspaces yet" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await chooseWorkspace("USA revision");
  expect(screen.getByLabelText("Current workspace")).toHaveTextContent("No workspace description provided.");
  expect(fetchTaxonomyWorkspaces).toHaveBeenCalledTimes(2);
});

test("restores valid selection on return, but removes IDs absent from the latest API list", async () => {
  sessionStorage.setItem("taxonomy-workspace:editor", "2");
  const view = render(<TaxonomyWorkbench />);
  expect(await screen.findByLabelText("Current workspace")).toHaveTextContent("USA revision");
  view.unmount();
  fetchTaxonomyWorkspaces.mockResolvedValue([workspaces[0]]);
  render(<TaxonomyWorkbench />);
  expect(await screen.findByText("Select a workspace to begin working with taxonomy data.")).toBeInTheDocument();
  expect(sessionStorage.getItem("taxonomy-workspace:editor")).toBeNull();
  for (const tab of screen.getAllByRole("tab")) expect(tab).toHaveAttribute("aria-disabled", "true");
});

test("waits for Firebase auth and scopes stored selection to the current user", async () => {
  sessionStorage.setItem("taxonomy-workspace:other-user", "2");
  useAuth.mockReturnValue({ user: null, authLoading: true });
  const view = render(<TaxonomyWorkbench />);
  expect(fetchTaxonomyWorkspaces).not.toHaveBeenCalled();
  useAuth.mockReturnValue({ user: { uid: "editor" }, authLoading: false });
  view.rerender(<TaxonomyWorkbench />);
  expect(await screen.findByText("Select a workspace to begin working with taxonomy data.")).toBeInTheDocument();
  expect(screen.queryByLabelText("Current workspace")).not.toBeInTheDocument();
});

test("selection works when session storage is blocked", async () => {
  jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("Blocked"); });
  jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Blocked"); });
  render(<TaxonomyWorkbench />);
  await chooseWorkspace("USA revision");
  expect(await screen.findByLabelText("Current workspace")).toHaveTextContent("USA revision");
});

test("aborts requests on unmount", async () => {
  fetchTaxonomyWorkspaces.mockReturnValue(new Promise(() => {}));
  const view = render(<TaxonomyWorkbench />);
  const signal = fetchTaxonomyWorkspaces.mock.calls[0][0].signal;
  view.unmount();
  expect(signal.aborted).toBe(true);
});

test("the base route defaults to Species and every section requires workspace selection", async () => {
  render(<TaxonomyWorkbench />);
  expect(await screen.findByText("Select a workspace to begin working with taxonomy data.")).toBeInTheDocument();
  expect(screen.getByLabelText("Current path")).toHaveTextContent("/admin/taxonomy/species");
  for (const tab of screen.getAllByRole("tab")) expect(tab).toHaveAttribute("aria-disabled", "true");
  expect(screen.queryByRole("heading", { name: "Species in this workspace" })).not.toBeInTheDocument();
  expect(fetchWorkspaceSpecies).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("tab", { name: "Specimens" }));
  expect(screen.getByLabelText("Current path")).toHaveTextContent("/admin/taxonomy/species");
  await chooseWorkspace("Canada revision");
  expect(screen.getByRole("tab", { name: "Species" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("heading", { name: "Species in this workspace" })).toBeInTheDocument();
});

test.each(["species", "specimens", "characters", "data-entry", "descriptions", "keys"])("a direct %s link shows instructions when no workspace is selected", async (section) => {
  initialPath = `/admin/taxonomy/${section}`;
  render(<TaxonomyWorkbench />);
  expect(await screen.findByText("Select a workspace to begin working with taxonomy data.")).toBeInTheDocument();
  expect(screen.getByLabelText("Current path")).toHaveTextContent(initialPath);
  expect(screen.queryByRole("button", { name: /^Add (species|specimen|character)$/ })).not.toBeInTheDocument();
  expect(fetchWorkspaceSpecies).not.toHaveBeenCalled();
  expect(fetchWorkspaceSpecimens).not.toHaveBeenCalled();
  expect(fetchWorkspaceCharacters).not.toHaveBeenCalled();
  expect(fetchWorkspaceSpecimenMatrix).not.toHaveBeenCalled();
});

test("section URLs and browser history stay in sync while sharing workspace state", async () => {
  render(<TaxonomyWorkbench />);
  await chooseWorkspace("Canada revision");
  for (const [name, path] of [["Specimens", "specimens"], ["Characters", "characters"], ["Data Entry", "data-entry"], ["Descriptions", "descriptions"], ["Keys", "keys"]]) {
    fireEvent.click(screen.getByRole("tab", { name }));
    expect(await screen.findByRole("heading", { name: name === "Characters" ? "Characters in this workspace" : name === "Specimens" ? "Specimens in Canada revision" : name })).toBeInTheDocument();
    if (path === "data-entry") await screen.findByText("0 possible cells");
    expect(screen.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByLabelText("Current path")).toHaveTextContent(`/admin/taxonomy/${path}`);
    expect(screen.getByLabelText("Current workspace")).toHaveTextContent("Canada revision");
    expect(screen.getByRole("combobox", { name: "Workspace:" })).toBeInTheDocument();
  }
  expect(screen.getAllByRole("heading", { name: "Taxonomy Workbench" })).toHaveLength(1);
  expect(fetchTaxonomyWorkspaces).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Back a section" }));
  expect(await screen.findByRole("heading", { name: "Descriptions" })).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "Descriptions" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByLabelText("Current workspace")).toHaveTextContent("Canada revision");
});

test("a direct section link restores the workspace and permits changing it without changing section", async () => {
  initialPath = "/admin/taxonomy/specimens";
  sessionStorage.setItem("taxonomy-workspace:editor", "2");
  render(<TaxonomyWorkbench />);
  expect(await screen.findByRole("heading", { name: "Specimens in USA revision" })).toBeInTheDocument();
  expect(screen.getByText("These are global specimen records currently being interpreted in this workspace.")).toBeInTheDocument();
  expect(await screen.findByLabelText("Current workspace")).toHaveTextContent("USA revision");
  await chooseWorkspace("Canada revision");
  expect(screen.getByLabelText("Current path")).toHaveTextContent("/admin/taxonomy/specimens");
  expect(screen.getByLabelText("Current workspace")).toHaveTextContent("Canada revision");
  expect(fetchTaxonomyWorkspaces).toHaveBeenCalledTimes(1);
});

test("Data Entry loads specimen scoring and shows literature digitization as a future workflow", async () => {
  initialPath = "/admin/taxonomy/data-entry";
  sessionStorage.setItem("taxonomy-workspace:editor", "2");
  render(<TaxonomyWorkbench />);
  expect(await screen.findByRole("heading", { name: "Data Entry" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Specimen scoring" })).toBeInTheDocument();
  expect(screen.getByText("Literature digitization planned")).toBeInTheDocument();
  expect(await screen.findByText("No specimens have an identification in this workspace. No characters are selected in this workspace.")).toBeInTheDocument();
  expect(fetchWorkspaceSpecimenMatrix).toHaveBeenCalledWith("2", expect.objectContaining({ page: 1, signal: expect.anything() }));
});

test("Data Entry resets the filter and ignores a late response when the workspace changes", async () => {
  initialPath = "/admin/taxonomy/data-entry";
  sessionStorage.setItem("taxonomy-workspace:editor", "2");
  const firstSpecies = { id: "9", genus: "Fixturephora", specific_epithet: "alpha" };
  const nextSpecies = { id: "10", genus: "Fixturephora", working_name: "Beta", species_status: "work_in_progress" };
  const character = { id: "6", name: "Length", data_type: "numeric_range", states: [], unit: "mm" };
  const matrixFor = (species, name) => ({
    ...emptyMatrix,
    species: [species],
    specimens: [{ id: "17", specimen_label: name, workspace_identification: { species } }],
    characters: [character],
    pagination: { ...emptyMatrix.pagination, total_specimens: 1 },
  });
  let resolveLate;
  fetchWorkspaceSpecimenMatrix.mockImplementation((id, { speciesId }) => {
    if (id !== "2") return Promise.resolve(matrixFor(nextSpecies, "New workspace voucher"));
    if (!speciesId) return Promise.resolve(matrixFor(firstSpecies, "First workspace voucher"));
    return new Promise((resolve) => { resolveLate = resolve; });
  });
  render(<TaxonomyWorkbench />);
  await screen.findByText("First workspace voucher");
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Species" }));
  fireEvent.click(await screen.findByText("Fixturephora alpha", { selector: ".ant-select-item-option-content" }));
  const filteredRequest = fetchWorkspaceSpecimenMatrix.mock.calls.at(-1)[1];
  expect(filteredRequest).toEqual(expect.objectContaining({ speciesId: "9", page: 1 }));
  expect(screen.queryByText("First workspace voucher")).not.toBeInTheDocument();
  await chooseWorkspace("Canada revision");
  expect(await screen.findByText("New workspace voucher")).toBeInTheDocument();
  expect(screen.getByText("Fixturephora sp. Beta")).toBeInTheDocument();
  expect(screen.getByText("All species")).toBeInTheDocument();
  expect(fetchWorkspaceSpecimenMatrix).toHaveBeenLastCalledWith("9007199254740993", expect.objectContaining({ speciesId: undefined, page: 1 }));
  expect(filteredRequest.signal.aborted).toBe(true);
  await act(async () => resolveLate(matrixFor(firstSpecies, "Late workspace voucher")));
  expect(screen.queryByText("Late workspace voucher")).not.toBeInTheDocument();
  expect(screen.getByText("New workspace voucher")).toBeInTheDocument();
});

test("normal specimen list requires workspace selection and preserves its query when workspace changes", async () => {
  initialPath = "/admin/taxonomy/specimens";
  fetchWorkspaceSpecimens.mockResolvedValue([{ id: "17", specimen_label: "Global voucher", reference_type: "local" }]);
  render(<TaxonomyWorkbench />);
  await screen.findByText("Select a workspace to begin working with taxonomy data.");
  expect(fetchWorkspaceSpecimens).not.toHaveBeenCalled();
  expect(screen.queryByLabelText("Search curated specimens")).not.toBeInTheDocument();
  await chooseWorkspace("Canada revision");
  await screen.findByText("Global voucher");
  fireEvent.change(screen.getByLabelText("Search curated specimens"), { target: { value: "USNM" } });
  await waitFor(() => expect(fetchWorkspaceSpecimens).toHaveBeenLastCalledWith("9007199254740993", "USNM", expect.any(Object)));
  await chooseWorkspace("USA revision");
  expect(screen.getByLabelText("Search curated specimens")).toHaveValue("USNM");
  await waitFor(() => expect(fetchWorkspaceSpecimens).toHaveBeenLastCalledWith("2", "USNM", expect.any(Object)));
  expect(searchTaxonomySpecimens).not.toHaveBeenCalled();
});

test("saving a workspace specimen identification makes its species available in the Species tab", async () => {
  initialPath = "/admin/taxonomy/specimens";
  sessionStorage.setItem("taxonomy-workspace:editor", "2");
  const working = { id: "9", genus: "Myriophora", working_name: "JH-04", species_status: "work_in_progress" };
  const specimen = { id: "17", specimen_label: "Global voucher", reference_type: "local", workspace_identification: { workspace_id: "2", species_id: "1", species: { id: "1", genus: "Phoragenus", specific_epithet: "alpha", species_status: "published" } } };
  let assigned = false;
  fetchWorkspaceSpecimens.mockResolvedValue([specimen]);
  fetchTaxonomySpecimen.mockResolvedValue(specimen);
  searchTaxonomySpecies.mockResolvedValue([working]);
  putWorkspaceSpecimenIdentification.mockImplementation(async () => { assigned = true; return { workspace_id: "2", species_id: "9", species: working }; });
  fetchWorkspaceSpecies.mockImplementation(async () => assigned ? [working] : []);
  render(<TaxonomyWorkbench />);
  await screen.findByText("Global voucher");
  fireEvent.click(screen.getByRole("button", { name: "View/edit specimen" }));
  const picker = await screen.findByRole("combobox", { name: "Identification in USA revision" });
  fireEvent.mouseDown(picker);
  fireEvent.change(picker, { target: { value: "JH-04" } });
  fireEvent.click(await screen.findByText("Myriophora sp. JH-04 · WIP", { selector: ".ant-select-item-option-content" }));
  fireEvent.click(screen.getByRole("button", { name: "Save workspace identification" }));
  await screen.findByText("Specimen saved. Existing observations and evidence are unchanged.");
  expect(putWorkspaceSpecimenIdentification).toHaveBeenCalledWith("2", "17", { species_id: "9", notes: null });
  fireEvent.click(screen.getByRole("tab", { name: "Species" }));
  expect(await screen.findByText("Myriophora sp. JH-04")).toBeInTheDocument();
});
