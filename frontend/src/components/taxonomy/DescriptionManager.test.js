import React from "react";
import { act, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useOutletContext } from "react-router-dom";
import DescriptionManager from "./DescriptionManager";
import * as api from "../../utils/api/taxonomy";

jest.mock("react-router-dom", () => ({ useOutletContext: jest.fn() }));
jest.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { uid: "editor" } }) }));
jest.mock("../../utils/api/taxonomy", () => ({
  fetchWorkspaceSpecies: jest.fn(),
  fetchWorkspaceDescriptions: jest.fn(),
  fetchDescriptionCandidates: jest.fn(),
  previewDescriptionSynthesis: jest.fn(),
  fetchSpeciesDescription: jest.fn(),
  updateDescriptionSynthesis: jest.fn(),
  createSpeciesDescription: jest.fn(),
}));

const canada = { id: "1", name: "Canada" };
const usa = { id: "2", name: "USA" };
const alpha = { id: "1", genus: "Testphora", specific_epithet: "alpha" };
const beta = { id: "2", genus: "Testphora", specific_epithet: "beta" };
const firstVoucher = { id: "11", specimen_label: "A voucher" };
const length = { id: "12", name: "Length", data_type: "numeric_range", unit: "mm" };
const color = { id: "13", name: "Color", data_type: "categorical" };
const oldAssertion = { id: "22", specimen_reference_id: "11", character_id: "12", numeric_min: 3, numeric_max: 3,
  numeric_min_decimal_places: 2, numeric_max_decimal_places: 2, observation_basis: "direct_exam", states: [], specimen_reference: firstVoucher };
const replacement = { ...oldAssertion, id: "23", numeric_max: 5 };
const candidateList = (observations = []) => ({ specimens: [firstVoucher], characters: [length], observations });

configure({ asyncUtilTimeout: 8000 });
jest.setTimeout(60000);

function result(display) {
  return {
    characters: [{ character: length, display, scored_specimen_count: 1, selected_specimen_count: 1, evidence: [] }],
    unresolved_competing_assertions: [], invalid_numeric_ranges: [], can_save: true,
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

async function chooseSpecies(name) {
  fireEvent.mouseDown(screen.getByLabelText("Species"));
  fireEvent.click(await screen.findByRole("option", { name }));
}

function button(name) {
  return screen.queryByLabelText(name, { selector: "button" })
    || screen.getByText(name, { selector: "button, button span" }).closest("button");
}

beforeEach(() => {
  jest.resetAllMocks();
  useOutletContext.mockReturnValue({ currentWorkspace: canada });
  api.fetchWorkspaceSpecies.mockResolvedValue([alpha, beta]);
  api.fetchWorkspaceDescriptions.mockResolvedValue([]);
  api.fetchDescriptionCandidates.mockResolvedValue(candidateList());
  window.matchMedia = jest.fn().mockImplementation((query) => ({ matches: false, media: query, addListener: jest.fn(), removeListener: jest.fn(), addEventListener: jest.fn(), removeEventListener: jest.fn() }));
});

test("requires an active workspace", () => {
  useOutletContext.mockReturnValue({ currentWorkspace: null });
  render(<DescriptionManager />);
  expect(api.fetchWorkspaceDescriptions).not.toHaveBeenCalled();
  expect(screen.queryByRole("heading", { name: "Descriptions" })).not.toBeInTheDocument();
});

test("ignores out-of-order previews, obsolete species candidates, and previews from the previous workspace", async () => {
  const obsoletePreview = deferred();
  const obsoleteCandidates = deferred();
  const previousWorkspacePreview = deferred();
  api.previewDescriptionSynthesis
    .mockReturnValueOnce(obsoletePreview.promise)
    .mockResolvedValueOnce(result("New selection result"))
    .mockReturnValueOnce(previousWorkspacePreview.promise);
  api.fetchDescriptionCandidates.mockResolvedValueOnce(candidateList())
    .mockReturnValueOnce(obsoleteCandidates.promise)
    .mockResolvedValueOnce(candidateList());
  api.fetchWorkspaceDescriptions.mockImplementation(async (id) => id === "2" ? [
    { id: "88", species_id: "1", interpretation_label: "USA interpretation", specimens_examined_count: 1, scored_characters_count: 1 },
  ] : []);

  const { rerender } = render(<DescriptionManager />);
  await waitFor(() => expect(button("New description")).toBeEnabled());
  fireEvent.click(button("New description"));
  await chooseSpecies("Testphora alpha");
  await waitFor(() => expect(api.previewDescriptionSynthesis).toHaveBeenCalledTimes(1));
  const firstSignal = api.previewDescriptionSynthesis.mock.calls[0][3].signal;
  fireEvent.click(screen.getByLabelText("Include specimen A voucher"));
  expect(button("Save description")).toBeDisabled();
  expect(await screen.findByText("New selection result")).toBeInTheDocument();
  expect(firstSignal.aborted).toBe(true);
  await act(async () => obsoletePreview.resolve(result("Obsolete selection result")));
  expect(screen.queryByText("Obsolete selection result")).not.toBeInTheDocument();

  await chooseSpecies("Testphora beta");
  await waitFor(() => expect(api.fetchDescriptionCandidates).toHaveBeenCalledTimes(2));
  const candidateSignal = api.fetchDescriptionCandidates.mock.calls[1][2].signal;
  await chooseSpecies("Testphora alpha");
  await waitFor(() => expect(api.previewDescriptionSynthesis).toHaveBeenCalledTimes(3));
  expect(candidateSignal.aborted).toBe(true);
  await act(async () => obsoleteCandidates.resolve({ ...candidateList(), specimens: [{ id: "90", specimen_label: "Wrong species" }] }));
  expect(screen.queryByText("Wrong species")).not.toBeInTheDocument();

  const workspaceSignal = api.previewDescriptionSynthesis.mock.calls[2][3].signal;
  useOutletContext.mockReturnValue({ currentWorkspace: usa });
  rerender(<DescriptionManager />);
  expect(await screen.findByText("USA interpretation")).toBeInTheDocument();
  expect(workspaceSignal.aborted).toBe(true);
  await act(async () => previousWorkspacePreview.resolve(result("Wrong workspace")));
  expect(screen.queryByText("Wrong workspace")).not.toBeInTheDocument();
  expect(api.fetchWorkspaceDescriptions).toHaveBeenLastCalledWith("2", expect.objectContaining({ speciesId: "" }));
});

test("shows historical publication and assertion links and requires an intentional adjustment to unavailable evidence", async () => {
  const publication = { id: "4", citation: "Original species treatment" };
  const detail = {
    id: "40", workspace: canada, species: alpha, interpretation_label: "Historical interpretation", basis: "mixed", sex_scope: "general",
    publications: [publication], specimen_references: [firstVoucher],
    character_observations: [
      { id: "77", character: length, numeric_display: "3.00 mm", numeric_coverage: { scored_specimen_count: 1 },
        specimen_evidence: [oldAssertion], publication_evidence: [publication] },
      { id: "78", character: color, states: [{ id: "1", name: "Yellow" }], specimen_evidence: [], publication_evidence: [publication],
        categorical_summary: { display: "Brown", state_frequencies: [{ state_id: "2", state_name: "Brown", specimen_count: 1 }] } },
    ],
  };
  api.fetchWorkspaceDescriptions.mockResolvedValue([{
    id: detail.id, species_id: alpha.id, interpretation_label: detail.interpretation_label, basis: "mixed",
  }]);
  api.fetchSpeciesDescription.mockResolvedValue(detail);
  api.fetchDescriptionCandidates.mockResolvedValue(candidateList([replacement]));
  api.previewDescriptionSynthesis.mockRejectedValueOnce(new Error("Temporary preview failure")).mockResolvedValue(result("New synthesis"));
  const update = deferred();
  api.updateDescriptionSynthesis.mockReturnValue(update.promise);
  render(<DescriptionManager />);
  await screen.findByText("Historical interpretation");
  fireEvent.click(button("View description"));
  expect(await screen.findByRole("heading", { name: "Historical interpretation" })).toBeInTheDocument();
  expect(screen.getByText("Original species treatment")).toBeInTheDocument();
  expect(screen.getByText("Yellow")).toBeInTheDocument();
  expect(screen.getByText("0/1")).toBeInTheDocument();
  expect(screen.getByText("1/1")).toBeInTheDocument();
  fireEvent.click(button("Review saved observations for Length"));
  expect(screen.getAllByText("3.00 mm")).toHaveLength(2);
  expect(api.fetchDescriptionCandidates).not.toHaveBeenCalled();
  expect(api.previewDescriptionSynthesis).not.toHaveBeenCalled();

  fireEvent.click(button("Edit synthesis"));
  expect(await screen.findByText("Outside workspace")).toBeInTheDocument();
  expect(button("Save synthesis")).toBeDisabled();
  expect(api.previewDescriptionSynthesis).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText("Include character Color"));
  expect(await screen.findByText("Temporary preview failure")).toBeInTheDocument();
  fireEvent.click(button("Retry preview"));
  expect(await screen.findByText("1/1")).toBeInTheDocument();
  expect(screen.getByText("Saved observations — review required")).toBeInTheDocument();
  expect(button("Save synthesis")).toBeDisabled();
  fireEvent.click(button("Show observations needing review"));
  const group = screen.getByLabelText("Observations for Length on A voucher");
  expect(screen.getByText("Saved observation unavailable for synthesis")).toBeInTheDocument();
  const choice = within(group).getByLabelText("3.00–5.00 mm");
  expect(within(group).getByText("23")).toBeInTheDocument();
  expect(choice).not.toBeChecked();
  fireEvent.click(choice);
  expect(choice).toBeChecked();
  await waitFor(() => expect(api.previewDescriptionSynthesis).toHaveBeenLastCalledWith("1", "1",
    expect.objectContaining({ evidence: [{ specimen_reference_id: "11", character_id: "12", specimen_observation_id: "23" }] }),
    expect.any(Object)));
  await waitFor(() => expect(button("Save synthesis")).toBeEnabled());
  const submit = button("Save synthesis");
  fireEvent.click(submit);
  fireEvent.click(submit);
  expect(api.updateDescriptionSynthesis).toHaveBeenCalledTimes(1);
  expect(api.updateDescriptionSynthesis).toHaveBeenCalledWith("1", "1", "40", {
    specimen_reference_ids: ["11"], character_ids: ["12"],
    evidence: [{ specimen_reference_id: "11", character_id: "12", specimen_observation_id: "23" }],
  });
  await act(async () => update.resolve({ description: { id: "40" } }));
  expect(await screen.findByText("Synthesis saved.")).toBeInTheDocument();
});
