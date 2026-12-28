import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useOutletContext } from "react-router-dom";
import TaxonomyDataEntry from "./TaxonomyDataEntry";
import { createSpecimenObservation, deleteSpecimenObservation, fetchWorkspaceSpecimenMatrix, updateSpecimenObservation } from "../../utils/api/taxonomy";

jest.mock("react-router-dom", () => ({ useOutletContext: jest.fn() }));
jest.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { uid: "editor", displayName: "Sam Researcher" } }) }));
jest.mock("../../utils/api/taxonomy", () => ({ fetchWorkspaceSpecimenMatrix: jest.fn(), createSpecimenObservation: jest.fn(), updateSpecimenObservation: jest.fn(), deleteSpecimenObservation: jest.fn() }));

const published = { id: "1", genus: "Fixturephora", specific_epithet: "alpha", species_status: "published" };
const working = { id: "2", genus: "Fixturephora", working_name: "Beta", species_status: "work_in_progress" };
const original = {
  id: "7", name: "Setae", description: "Original definition", anatomical_region: "Thorax", data_type: "categorical",
  states: [{ id: "3", name: "Bare" }, { id: "4", name: "Setose" }],
};
const alternative = {
  ...original, id: "9007199254740993", description: "Alternative state boundaries",
  states: [{ id: "5", name: "Intermediate", description: "Sparse setae" }],
};
const numeric = { id: "9", name: "Length", data_type: "numeric_range", unit: "mm", states: [] };
const specimen = {
  id: "18", institution_code: "TST", collection_code: "ENT", catalog_number: "0042",
  workspace_identification: { species: published }, external_taxonomy: { accepted_scientific_name: "External name" },
};
const secondSpecimen = { id: "19", specimen_label: "Local voucher", workspace_identification: { species: working } };
const categorical = { id: "50", specimen_reference_id: "18", character_id: "7", state_ids: ["3", "4"] };
const matrix = {
  workspace: { id: "55", name: "Fixture revision" },
  species: [published, working],
  specimens: [specimen, secondSpecimen],
  characters: [original, alternative, numeric],
  observations: [
    { ...categorical, observation_basis: "direct_exam", observed_by_uid: "observer-1", attribution_text: "Researcher A", notes: "First assertion",
      created_at: "2025-01-02T00:00:00Z", updated_at: "2025-01-03T00:00:00Z" },
    { ...categorical, id: "51", state_ids: ["4"], observation_basis: "publication", attribution_text: "Researcher B",
      source_publication: { id: "14", short_label: "Author 2024", citation: "Example specimen citation", doi: "10.1000/demo" } },
    { id: "52", specimen_reference_id: "18", character_id: "9", numeric_min: 0, numeric_max: 0, observation_basis: "direct_exam", observed_by_uid: "editor" },
    { ...categorical, id: "53", specimen_reference_id: "19", observed_by_uid: "editor", evidence_linked: true },
    { id: "54", specimen_reference_id: "19", character_id: "9", numeric_min: 2.1, numeric_max: 2.6 },
  ],
  pagination: { page: 1, page_size: 25, total_specimens: 2 },
};

beforeEach(() => {
  useOutletContext.mockReturnValue({ currentWorkspace: matrix.workspace });
  fetchWorkspaceSpecimenMatrix.mockReset().mockResolvedValue(matrix);
  createSpecimenObservation.mockReset().mockImplementation(async (specimenId, { state_ids = [], ...fields }) => {
    const response = { ...fields, id: "55", specimen_reference_id: specimenId, observed_by_uid: "editor", states: state_ids.map((id) => ({ id })) };
    for (const bound of ["numeric_min", "numeric_max"]) {
      response[`${bound}_decimal_places`] = typeof fields[bound] === "string" ? (fields[bound].split(".")[1] || "").length : null;
      response[bound] = fields[bound] == null ? null : Number(fields[bound]);
    }
    return response;
  });
  updateSpecimenObservation.mockReset();
  deleteSpecimenObservation.mockReset().mockResolvedValue(null);
  window.matchMedia = jest.fn().mockImplementation((query) => ({ matches: false, media: query, addListener: jest.fn(), removeListener: jest.fn(), addEventListener: jest.fn(), removeEventListener: jest.fn() }));
});

test("renders the workspace identifications, exact character IDs, sparse scores and completion totals", async () => {
  render(<TaxonomyDataEntry />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading specimen scoring matrix");
  const firstRow = (await screen.findByText("TST ENT 0042")).closest("tr");
  const secondRow = screen.getByText("Local voucher").closest("tr");
  expect(within(firstRow).getByText("#18")).toBeInTheDocument();
  expect(within(firstRow).getByText("Fixturephora alpha")).toBeInTheDocument();
  expect(within(secondRow).getByText("Fixturephora sp. Beta")).toBeInTheDocument();
  expect(within(secondRow).getByText("WIP")).toBeInTheDocument();
  expect(screen.queryByText("External name")).not.toBeInTheDocument();
  expect(within(firstRow).getByRole("button", { name: /2 observations/ })).toBeInTheDocument();
  expect(within(secondRow).getByRole("button", { name: /Bare, Setose/ })).toBeInTheDocument();
  expect(within(firstRow).getByText("0 mm")).toBeInTheDocument();
  expect(within(secondRow).getByText("2.1–2.6 mm")).toBeInTheDocument();
  expect(screen.getAllByTitle("Unscored")).toHaveLength(2);
  const totals = screen.getByRole("group", { name: "Displayed scoring totals" });
  for (const text of ["2 specimens", "3 characters", "6 possible cells", "4 populated cells", "2 unscored cells", "5 assertions"]) {
    expect(within(totals).getByText(text)).toBeInTheDocument();
  }

  expect(screen.getByRole("button", { name: "Setae #7" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Setae #9007199254740993" }));
  expect(await screen.findByText("Alternative state boundaries")).toBeInTheDocument();
  expect(screen.getByText("Anatomical region: Thorax")).toBeInTheDocument();
  expect(screen.getByText("Intermediate — Sparse setae")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Length (mm)" }));
  expect(await screen.findByText("Numeric unit: mm")).toBeInTheDocument();
});

test("shows independent read-only assertions with states and provenance in the drawer", async () => {
  render(<TaxonomyDataEntry />);
  fireEvent.click(await screen.findByRole("button", { name: /2 observations.*TST ENT 0042/ }));
  const drawer = within(await screen.findByRole("dialog"));
  const first = drawer.getByRole("heading", { name: "Observation #50" }).closest("section");
  const second = drawer.getByRole("heading", { name: "Observation #51" }).closest("section");
  for (const value of ["Bare, Setose", "Researcher A", "Another researcher", "Direct examination", "First assertion"]) {
    expect(within(first).getByText(value)).toBeInTheDocument();
  }
  expect(first.querySelector('time[datetime="2025-01-02T00:00:00.000Z"]')).toBeInTheDocument();
  expect(first.querySelector('time[datetime="2025-01-03T00:00:00.000Z"]')).toBeInTheDocument();
  for (const value of ["Setose", "Researcher B", "Publication", "Author 2024", "Example specimen citation", "Publication #14"]) {
    expect(within(second).getByText(value)).toBeInTheDocument();
  }
  expect(drawer.queryByText("observer-1")).not.toBeInTheDocument();
  expect(drawer.queryByRole("button", { name: "Edit observation" })).not.toBeInTheDocument();
  expect(drawer.queryByRole("button", { name: "Delete observation" })).not.toBeInTheDocument();
  expect(within(first).getByText("Only the researcher who recorded this observation can delete it.")).toBeInTheDocument();
  expect(within(second).getByText("Observations without a recorded researcher are protected from deletion.")).toBeInTheDocument();
  expect(drawer.getByRole("button", { name: "Add observation" })).toBeEnabled();
  fireEvent.click(drawer.getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test.each([
  [null, 0, "Max 0 mm"], [0, null, "Min 0 mm"], [null, null, "Unknown range"],
])("preserves missing numeric bounds (%s, %s)", async (min, max, label) => {
  fetchWorkspaceSpecimenMatrix.mockResolvedValue({ ...matrix, observations: [
    { ...categorical, state_ids: [] },
    { id: "52", specimen_reference_id: "18", character_id: "9", numeric_min: min, numeric_max: max },
  ] });
  render(<TaxonomyDataEntry />);
  expect(await screen.findByText(label)).toBeInTheDocument();
  expect(screen.getByText("Unknown states")).toBeInTheDocument();
  expect(screen.getByText("2 populated cells")).toBeInTheDocument();
});

test("paginates specimens on the server and resets to page one when filtering by a WIP species", async () => {
  fetchWorkspaceSpecimenMatrix.mockImplementation(async (_, { page, speciesId }) => {
    if (speciesId) return { ...matrix, specimens: [], observations: [], pagination: { page, page_size: 1, total_specimens: 0 } };
    const row = matrix.specimens[page - 1];
    return { ...matrix, specimens: [row], observations: matrix.observations.filter(({ specimen_reference_id }) => specimen_reference_id === row.id),
      pagination: { page, page_size: 1, total_specimens: 2 } };
  });
  render(<TaxonomyDataEntry />);
  expect(await screen.findByText("1–1 of 2 specimens")).toBeInTheDocument();
  fireEvent.click(screen.getByTitle("Next Page"));
  expect(await screen.findByText("Local voucher")).toBeInTheDocument();
  expect(screen.queryByText("TST ENT 0042")).not.toBeInTheDocument();
  expect(screen.getByText("2–2 of 2 specimens")).toBeInTheDocument();
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Species" }));
  fireEvent.click(await screen.findByText("Fixturephora sp. Beta (WIP)"));
  expect(await screen.findByText("No specimens are identified as this species in this workspace.")).toBeInTheDocument();
  expect(fetchWorkspaceSpecimenMatrix).toHaveBeenLastCalledWith("55", expect.objectContaining({ speciesId: "2", page: 1 }));
  expect(screen.getByText("0 unscored cells")).toBeInTheDocument();
});

test("reports a failed load and supports a retry into a workspace without selected characters", async () => {
  fetchWorkspaceSpecimenMatrix.mockRejectedValueOnce(new Error("Matrix temporarily unavailable"))
    .mockResolvedValueOnce({ ...matrix, characters: [], observations: [] });
  render(<TaxonomyDataEntry />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Matrix temporarily unavailable");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByText("No characters are selected in this workspace.")).toBeInTheDocument();
  expect(screen.getByText("2 specimens")).toBeInTheDocument();
  expect(screen.getByText("0 possible cells")).toBeInTheDocument();
});

async function selectOption(label, option, scope = screen) {
  fireEvent.mouseDown(scope.getByRole("combobox", { name: label }));
  fireEvent.click(await screen.findByText(option, { selector: ".ant-select-item-option-content" }));
}

async function openEmpty(label) {
  fireEvent.click(await screen.findByRole("button", { name: label }));
  return within(await screen.findByRole("dialog"));
}

test("Publication is disabled in both selectors and a per-observation override preserves the session default", async () => {
  render(<TaxonomyDataEntry />);
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Default observation basis" }));
  const defaultPublication = await screen.findByRole("option", { name: "Publication — coming later" });
  expect(defaultPublication).toHaveAttribute("aria-disabled", "true");
  fireEvent.click(defaultPublication);
  fireEvent.click(screen.getByRole("option", { name: "Other" }));
  const drawer = await openEmpty(/Add observation.*TST ENT 0042.*9007199254740993/);
  expect(drawer.getByLabelText("Source attribution")).toBeInTheDocument();
  expect(drawer.queryByRole("checkbox", { name: "Bare" })).not.toBeInTheDocument();
  fireEvent.mouseDown(drawer.getByRole("combobox", { name: "Observation basis" }));
  const editorPublication = await screen.findByRole("option", { name: "Publication — coming later" });
  expect(editorPublication).toHaveAttribute("aria-disabled", "true");
  fireEvent.click(editorPublication);
  fireEvent.click(screen.getByRole("option", { name: "Direct examination" }));
  fireEvent.click(drawer.getByRole("checkbox", { name: "Intermediate" }));
  fireEvent.change(drawer.getByLabelText("Observation notes"), { target: { value: "Examined left side" } });
  fireEvent.click(drawer.getByRole("button", { name: "Save observation" }));
  expect(await drawer.findByText("Observation saved.")).toBeInTheDocument();
  expect(createSpecimenObservation).toHaveBeenCalledWith("18", { character_id: alternative.id, state_ids: ["5"], observation_basis: "direct_exam", attribution_text: null, notes: "Examined left side" });
  expect(screen.getByText("5 populated cells")).toBeInTheDocument();
  expect(screen.getByText("6 assertions")).toBeInTheDocument();
  fireEvent.click(drawer.getByRole("button", { name: "Close" }));
  const nextEditor = await openEmpty(/Add observation.*Local voucher.*9007199254740993/);
  expect(nextEditor.getByLabelText("Source attribution")).toBeInTheDocument();
  expect(fetchWorkspaceSpecimenMatrix).toHaveBeenCalledTimes(1);
});

test("adds a numeric range with textual attribution, rejects invalid values, and retries without duplicate submissions", async () => {
  let rejectSave;
  createSpecimenObservation.mockImplementationOnce(() => new Promise((_, reject) => { rejectSave = reject; }));
  render(<TaxonomyDataEntry />);
  fireEvent.click(await screen.findByRole("button", { name: /0 mm.*TST ENT 0042/ }));
  const drawer = within(await screen.findByRole("dialog"));
  fireEvent.click(drawer.getByRole("button", { name: "Add observation" }));
  await selectOption("Observation basis", "Other", drawer);
  fireEvent.click(drawer.getByRole("button", { name: "Save observation" }));
  expect(drawer.getByRole("alert")).toHaveTextContent("Enter a source attribution");
  fireEvent.change(drawer.getByLabelText("Source attribution"), { target: { value: "Collection record supplied by curator" } });
  fireEvent.click(drawer.getByRole("radio", { name: "Range" }));
  fireEvent.change(drawer.getByLabelText("Minimum (mm)"), { target: { value: "2" } });
  fireEvent.change(drawer.getByLabelText("Maximum (mm)"), { target: { value: "0" } });
  fireEvent.click(drawer.getByRole("button", { name: "Save observation" }));
  expect(drawer.getByRole("alert")).toHaveTextContent("Minimum must be less than or equal to maximum.");
  expect(createSpecimenObservation).not.toHaveBeenCalled();
  fireEvent.change(drawer.getByLabelText("Minimum (mm)"), { target: { value: "0.00" } });
  fireEvent.change(drawer.getByLabelText("Maximum (mm)"), { target: { value: "2.123450" } });
  fireEvent.change(drawer.getByLabelText("Observation notes"), { target: { value: "Check right wing" } });
  const form = drawer.getByRole("form", { name: "Add observation" });
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(createSpecimenObservation).toHaveBeenCalledTimes(1);
  expect(drawer.queryByText("Observation saved.")).not.toBeInTheDocument();
  await act(async () => rejectSave(new Error("Service unavailable. Retry to save.")));
  expect(drawer.getByRole("alert")).toHaveTextContent("Service unavailable");
  expect(drawer.getByLabelText("Minimum (mm)")).toHaveValue("0.00");
  expect(drawer.getByLabelText("Maximum (mm)")).toHaveValue("2.123450");
  expect(drawer.getByLabelText("Source attribution")).toHaveValue("Collection record supplied by curator");
  expect(drawer.getByLabelText("Observation notes")).toHaveValue("Check right wing");
  fireEvent.submit(form);
  expect(await drawer.findByText("Observation saved.")).toBeInTheDocument();
  expect(createSpecimenObservation).toHaveBeenLastCalledWith("18", { character_id: "9", observation_basis: "other",
    attribution_text: "Collection record supplied by curator", notes: "Check right wing", numeric_min: "0.00", numeric_max: "2.123450" });
  expect(drawer.getByText("0.00–2.123450 mm")).toBeInTheDocument();
  expect(drawer.getByRole("heading", { name: "Observation #52" })).toBeInTheDocument();
  expect(drawer.getByRole("heading", { name: "Observation #55" })).toBeInTheDocument();
  expect(screen.getByText("4 populated cells")).toBeInTheDocument();
  expect(screen.getByText("6 assertions")).toBeInTheDocument();
});

test("corrects the exact owned observation ID and respects evidence and publication protections", async () => {
  const saved = { ...matrix.observations[2], notes: "Corrected", numeric_min: 3.2, numeric_max: 3.2, numeric_min_decimal_places: 1, numeric_max_decimal_places: 1, states: [] };
  updateSpecimenObservation.mockResolvedValue(saved);
  fetchWorkspaceSpecimenMatrix.mockResolvedValue({ ...matrix, observations: matrix.observations.map((item) => item.id === "51" ? { ...item, observed_by_uid: "editor" } : item) });
  render(<TaxonomyDataEntry />);
  fireEvent.click(await screen.findByRole("button", { name: /0 mm.*TST ENT 0042/ }));
  const drawer = within(await screen.findByRole("dialog"));
  fireEvent.click(drawer.getByRole("button", { name: "Edit observation" }));
  fireEvent.change(drawer.getByLabelText("Value (mm)"), { target: { value: "3.2" } });
  fireEvent.change(drawer.getByLabelText("Observation notes"), { target: { value: "Corrected" } });
  fireEvent.click(drawer.getByRole("button", { name: "Save observation" }));
  expect(await drawer.findByText("Observation corrected.")).toBeInTheDocument();
  expect(updateSpecimenObservation).toHaveBeenCalledWith("52", { observation_basis: "direct_exam", attribution_text: null, notes: "Corrected", numeric_min: "3.2", numeric_max: "3.2" });
  expect(createSpecimenObservation).not.toHaveBeenCalled();
  fireEvent.click(drawer.getByRole("button", { name: "Close" }));
  fireEvent.click(screen.getByRole("button", { name: /Bare, Setose.*Local voucher/ }));
  const linked = within(await screen.findByRole("dialog"));
  expect(linked.getByText("This observation supports a species description and cannot be deleted.")).toBeInTheDocument();
  expect(linked.queryByRole("button", { name: "Edit observation" })).not.toBeInTheDocument();
  expect(linked.queryByRole("button", { name: "Delete observation" })).not.toBeInTheDocument();
  fireEvent.click(linked.getByRole("button", { name: "Close" }));
  fireEvent.click(screen.getByRole("button", { name: /2 observations.*TST ENT 0042/ }));
  const publication = within(await screen.findByRole("dialog"));
  expect(publication.getByText("Example specimen citation")).toBeInTheDocument();
  expect(publication.queryByRole("button", { name: "Edit observation" })).not.toBeInTheDocument();
  expect(publication.getByRole("button", { name: "Delete observation" })).toBeEnabled();
  expect(updateSpecimenObservation).toHaveBeenCalledTimes(1);
});

test("preserves a legacy bound on notes-only and one-sided corrections", async () => {
  const legacy = { ...matrix.observations[2], numeric_min: 3, numeric_max: 3.5, numeric_min_decimal_places: null, numeric_max_decimal_places: null };
  fetchWorkspaceSpecimenMatrix.mockResolvedValue({ ...matrix, observations: [legacy] });
  updateSpecimenObservation.mockResolvedValueOnce({ ...legacy, notes: "Verified", states: [] })
    .mockResolvedValueOnce({ ...legacy, notes: "Verified", numeric_min: null, numeric_max_decimal_places: 2, states: [] });
  render(<TaxonomyDataEntry />);
  fireEvent.click(await screen.findByRole("button", { name: /3–3.5 mm.*TST ENT 0042/ }));
  const drawer = within(await screen.findByRole("dialog"));
  fireEvent.click(drawer.getByRole("button", { name: "Edit observation" }));
  expect(drawer.getByLabelText("Minimum (mm)")).toHaveValue("3");
  expect(drawer.getByLabelText("Maximum (mm)")).toHaveValue("3.5");
  fireEvent.change(drawer.getByLabelText("Observation notes"), { target: { value: "Verified" } });
  fireEvent.click(drawer.getByRole("button", { name: "Save observation" }));
  expect(await drawer.findByText("Observation corrected.")).toBeInTheDocument();
  expect(updateSpecimenObservation).toHaveBeenNthCalledWith(1, "52", { observation_basis: "direct_exam", attribution_text: null, notes: "Verified" });
  fireEvent.click(drawer.getByRole("button", { name: "Edit observation" }));
  fireEvent.change(drawer.getByLabelText("Minimum (mm)"), { target: { value: "" } });
  fireEvent.change(drawer.getByLabelText("Maximum (mm)"), { target: { value: "3.50" } });
  fireEvent.click(drawer.getByRole("button", { name: "Save observation" }));
  expect(await drawer.findByText("Max 3.50 mm")).toBeInTheDocument();
  expect(updateSpecimenObservation).toHaveBeenNthCalledWith(2, "52", { observation_basis: "direct_exam", attribution_text: null, notes: "Verified", numeric_min: null, numeric_max: "3.50" });
  fireEvent.click(drawer.getByRole("button", { name: "Edit observation" }));
  expect(drawer.getByLabelText("Minimum (mm)")).toHaveValue("");
  expect(drawer.getByLabelText("Maximum (mm)")).toHaveValue("3.50");
});

test("shows and reopens an equal-valued range with different reported decimal places", async () => {
  const range = { ...matrix.observations[2], numeric_min: 3, numeric_max: 3, numeric_min_decimal_places: 1, numeric_max_decimal_places: 2 };
  fetchWorkspaceSpecimenMatrix.mockResolvedValue({ ...matrix, observations: [range] });
  render(<TaxonomyDataEntry />);
  fireEvent.click(await screen.findByRole("button", { name: /3.0–3.00 mm.*TST ENT 0042/ }));
  const drawer = within(await screen.findByRole("dialog"));
  expect(drawer.getByText("3.0–3.00 mm")).toBeInTheDocument();
  fireEvent.click(drawer.getByRole("button", { name: "Edit observation" }));
  expect(drawer.getByRole("radio", { name: "Range" })).toBeChecked();
  expect(drawer.getByLabelText("Minimum (mm)")).toHaveValue("3.0");
  expect(drawer.getByLabelText("Maximum (mm)")).toHaveValue("3.00");
});

test("cancels deletion and later removes only the selected assertion from a cell with competing observations", async () => {
  const competing = { ...matrix.observations[2], id: "59", observed_by_uid: "another-uid", numeric_min: 3.5, numeric_max: 3.5 };
  fetchWorkspaceSpecimenMatrix.mockResolvedValue({ ...matrix, observations: [...matrix.observations, competing] });
  render(<TaxonomyDataEntry />);
  fireEvent.click(await screen.findByRole("button", { name: /2 observations.*TST ENT 0042.*Character #9/ }));
  const drawer = within(await screen.findByRole("dialog"));
  fireEvent.click(drawer.getByRole("button", { name: "Edit observation" }));
  fireEvent.change(drawer.getByLabelText("Observation notes"), { target: { value: "Draft note" } });
  fireEvent.click(drawer.getByRole("button", { name: "Delete observation" }));
  expect(await screen.findByText(/permanently removes this individual assertion from every workspace/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Keep observation" }));
  expect(deleteSpecimenObservation).not.toHaveBeenCalled();
  expect(drawer.getByLabelText("Observation notes")).toHaveValue("Draft note");
  fireEvent.click(drawer.getByRole("button", { name: "Delete observation" }));
  fireEvent.click(await screen.findByRole("button", { name: "Permanently delete" }));
  expect(await drawer.findByText("Observation deleted.")).toBeInTheDocument();
  expect(deleteSpecimenObservation).toHaveBeenCalledTimes(1);
  expect(deleteSpecimenObservation).toHaveBeenCalledWith("52");
  expect(drawer.getByRole("heading", { name: "Observation #59" })).toBeInTheDocument();
  expect(drawer.queryByRole("heading", { name: "Observation #52" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /3.5 mm.*TST ENT 0042/ })).toBeInTheDocument();
  expect(screen.getByText("4 populated cells")).toBeInTheDocument();
  expect(screen.getByText("5 assertions")).toBeInTheDocument();
  expect(fetchWorkspaceSpecimenMatrix).toHaveBeenCalledTimes(1);
});

test("a failed deletion keeps the assertion and a confirmed retry leaves the last cell unscored in place", async () => {
  fetchWorkspaceSpecimenMatrix.mockImplementation(async (_, { page, speciesId }) => ({
    ...matrix, specimens: [page === 2 ? specimen : secondSpecimen], observations: page === 2 ? [matrix.observations[2]] : [],
    pagination: { page, page_size: 1, total_specimens: speciesId ? 2 : 1 },
  }));
  deleteSpecimenObservation.mockRejectedValueOnce(new Error("This observation supports a species description and cannot be deleted."));
  render(<TaxonomyDataEntry />);
  await screen.findByText("Local voucher");
  await selectOption("Species", "Fixturephora alpha");
  await screen.findByText("1–1 of 2 specimens");
  fireEvent.click(screen.getByTitle("Next Page"));
  fireEvent.click(await screen.findByRole("button", { name: /0 mm.*TST ENT 0042/ }));
  const drawer = within(await screen.findByRole("dialog"));
  fireEvent.click(drawer.getByRole("button", { name: "Edit observation" }));
  fireEvent.click(drawer.getByRole("button", { name: "Delete observation" }));
  fireEvent.click(await screen.findByRole("button", { name: "Permanently delete" }));
  expect(await drawer.findByRole("alert")).toHaveTextContent("supports a species description");
  expect(drawer.getByLabelText("Value (mm)")).toHaveValue("0");
  expect(screen.getByText("1 populated cells")).toBeInTheDocument();
  expect(screen.getByText("1 assertions")).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole("button", { name: "Permanently delete" })).not.toBeInTheDocument());
  fireEvent.click(await drawer.findByRole("button", { name: "Delete observation" }));
  fireEvent.click(await screen.findByRole("button", { name: "Permanently delete" }));
  expect(await drawer.findByText("Observation deleted.")).toBeInTheDocument();
  expect(deleteSpecimenObservation.mock.calls).toEqual([["52"], ["52"]]);
  expect(fetchWorkspaceSpecimenMatrix).toHaveBeenCalledTimes(3);
  expect(fetchWorkspaceSpecimenMatrix).toHaveBeenLastCalledWith("55", expect.objectContaining({ speciesId: "1", page: 2 }));
  expect(screen.getByText("2–2 of 2 specimens")).toBeInTheDocument();
  expect(screen.getByText("0 populated cells")).toBeInTheDocument();
  expect(screen.getByText("3 unscored cells")).toBeInTheDocument();
  expect(screen.getByText("0 assertions")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Add observation · TST ENT 0042 · Character #9" })).toHaveAttribute("title", "Unscored");
});

test("filters cell previews by recorder and toggles sources without altering page completion or access to assertions", async () => {
  render(<TaxonomyDataEntry />);
  await screen.findByText("TST ENT 0042");
  expect(screen.queryByText(/Publication · Author 2024/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("switch", { name: "Show observation sources" }));
  expect(screen.getByText(/Publication · Author 2024/)).toBeInTheDocument();
  expect(screen.getByText("Direct examination · Sam Researcher")).toBeInTheDocument();
  await selectOption("Observation display", "My observations");
  const hidden = screen.getByRole("button", { name: /Observations hidden.*TST ENT 0042.*Character #7$/ });
  expect(hidden.closest("td")).toHaveTextContent("2 hidden");
  expect(screen.getByText("4 populated cells")).toBeInTheDocument();
  expect(screen.getByText("5 assertions")).toBeInTheDocument();
  fireEvent.click(hidden);
  const drawer = within(await screen.findByRole("dialog"));
  expect(drawer.getByText("Example specimen citation")).toBeInTheDocument();
  fireEvent.click(drawer.getByRole("button", { name: "Close" }));
  await selectOption("Observation display", "Other researchers");
  expect(screen.getByRole("button", { name: /Bare, Setose.*TST ENT 0042/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Observations hidden.*Local voucher.*Character #9$/ })).toBeInTheDocument();
  expect(screen.getByText("2 unscored cells")).toBeInTheDocument();
});

test("a save in flight stays on its exact specimen and character when switching workspaces", async () => {
  let resolveSave;
  createSpecimenObservation.mockImplementationOnce(() => new Promise((resolve) => { resolveSave = resolve; }));
  const { rerender } = render(<TaxonomyDataEntry />);
  const drawer = await openEmpty(/Add observation.*TST ENT 0042.*9007199254740993/);
  fireEvent.click(drawer.getByRole("checkbox", { name: "Intermediate" }));
  fireEvent.click(drawer.getByRole("button", { name: "Save observation" }));
  const nextWorkspace = { id: "99", name: "Alternative" };
  fetchWorkspaceSpecimenMatrix.mockResolvedValueOnce({ ...matrix, workspace: nextWorkspace, specimens: [secondSpecimen], observations: [] });
  useOutletContext.mockReturnValue({ currentWorkspace: nextWorkspace });
  rerender(<TaxonomyDataEntry />);
  await screen.findByText("Local voucher");
  await act(async () => resolveSave({ id: "55", specimen_reference_id: "18", character_id: alternative.id, states: [{ id: "5" }] }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.getByText("0 populated cells")).toBeInTheDocument();
  expect(createSpecimenObservation).toHaveBeenCalledTimes(1);
  expect(createSpecimenObservation).toHaveBeenCalledWith("18", expect.objectContaining({ character_id: alternative.id, state_ids: ["5"] }));
  expect(fetchWorkspaceSpecimenMatrix).toHaveBeenLastCalledWith("99", expect.objectContaining({ page: 1 }));
});

test("saves a multi-state assertion in place on the selected species and page", async () => {
  fetchWorkspaceSpecimenMatrix.mockImplementation(async (_, { page, speciesId }) => ({
    ...matrix, specimens: [page === 2 ? specimen : secondSpecimen], observations: [],
    pagination: { page, page_size: 1, total_specimens: speciesId ? 2 : 1 },
  }));
  render(<TaxonomyDataEntry />);
  await screen.findByText("Local voucher");
  await selectOption("Species", "Fixturephora alpha");
  await screen.findByText("1–1 of 2 specimens");
  fireEvent.click(screen.getByTitle("Next Page"));
  const drawer = await openEmpty(/Add observation.*TST ENT 0042.*Character #7$/);
  fireEvent.click(drawer.getByRole("checkbox", { name: "Bare" }));
  fireEvent.click(drawer.getByRole("checkbox", { name: "Setose" }));
  fireEvent.click(drawer.getByRole("button", { name: "Save observation" }));
  expect(await drawer.findByText("Observation saved.")).toBeInTheDocument();
  expect(createSpecimenObservation).toHaveBeenCalledWith("18", expect.objectContaining({ character_id: "7", state_ids: ["3", "4"] }));
  expect(fetchWorkspaceSpecimenMatrix).toHaveBeenCalledTimes(3);
  expect(fetchWorkspaceSpecimenMatrix).toHaveBeenLastCalledWith("55", expect.objectContaining({ speciesId: "1", page: 2 }));
  expect(screen.getByText("2–2 of 2 specimens")).toBeInTheDocument();
  expect(screen.getByText("1 populated cells")).toBeInTheDocument();
});
