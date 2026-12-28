import React from "react";
import { fork } from "child_process";
import path from "path";
import { configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useOutletContext } from "react-router-dom";
import DescriptionManager from "./DescriptionManager";

jest.mock("react-router-dom", () => ({ useOutletContext: jest.fn() }));
jest.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { uid: "editor", displayName: "Fixture Researcher" } }) }));
jest.mock("../../firebase", () => ({ auth: { currentUser: { getIdToken: async () => "admin" } } }));

configure({ asyncUtilTimeout: 8000 });

let fixture;
let fixtureExit;
let nextId = 0;
const pending = new Map();
const originalFetch = global.fetch;
let failNextSave;

function actorRequest(method, url, body, token = "admin") {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    fixture.send({ id, method, url, body, token }, (error) => {
      if (!error) return;
      pending.delete(id);
      reject(error);
    });
  });
}

async function request(method, url, body, status = 200, token) {
  const response = await actorRequest(method, url, body, token);
  expect(response).toMatchObject({ status });
  return response.body;
}

beforeAll(() => {
  fixture = fork(path.resolve(process.cwd(), "../backend/tests/fixtures/taxonomyRouteFixture.js"), [], { stdio: ["ignore", "ignore", "inherit", "ipc"] });
  fixtureExit = new Promise((resolve) => fixture.once("exit", resolve));
  fixture.on("message", ({ id, status, body, error }) => {
    const waiter = pending.get(id);
    pending.delete(id);
    if (error) waiter.reject(new Error(error));
    else waiter.resolve({ status, body });
  });
});

beforeEach(() => {
  failNextSave = false;
  useOutletContext.mockReturnValue({ currentWorkspace: { id: "1", name: "Canada" } });
  global.fetch = jest.fn(async (url, { method = "GET", body, headers }) => {
    const { pathname, search } = new URL(url);
    if (failNextSave && method === "POST" && pathname.endsWith("/species/1/descriptions")) {
      failNextSave = false;
      return { status: 503, ok: false, json: async () => ({ error: "Temporary save failure" }) };
    }
    const result = await actorRequest(method, pathname.slice("/api/taxonomy".length) + search, body ? JSON.parse(body) : undefined, headers.Authorization.split(" ")[1]);
    return { status: result.status, ok: result.status < 400, json: async () => result.body };
  });
  window.matchMedia = jest.fn().mockImplementation((query) => ({ matches: false, media: query, addListener: jest.fn(), removeListener: jest.fn(), addEventListener: jest.fn(), removeEventListener: jest.fn() }));
});

afterAll(async () => {
  global.fetch = originalFetch;
  if (fixture?.connected) fixture.disconnect();
  await fixtureExit;
});

const voucher = (label, species_id = "1") => request("POST", "/specimen-references", {
  reference_type: "local", specimen_label: label, workspace_id: "1", species_id,
}, 201);
const assertion = (specimen, character_id, fields, token) =>
  request("POST", `/specimen-references/${specimen.id}/observations`, { character_id, ...fields }, 201, token);
const openMenu = async (label, option) => {
  fireEvent.mouseDown(screen.getByLabelText(label));
  fireEvent.click(await screen.findByRole("option", { name: option }));
};
function button(name, scope = screen) {
  return scope.queryByLabelText(name, { selector: "button" })
    || scope.getByText(name, { selector: "button, button span" }).closest("button");
}
const click = (name, scope) => fireEvent.click(button(name, scope));
const rowFor = (value) => within(screen.getByText(value).closest("tr"));
const didPreview = () => fetch.mock.calls.some(([url]) => url.endsWith("/synthesis-preview"));
const score = (saved, characterId) => saved.character_observations.find(({ character }) => character.id === characterId);
const previewSettles = async () => waitFor(() => expect(screen.queryByText("Updating synthesis preview…")).not.toBeInTheDocument());

test("takes real fixture observations through scoring, saved reads, explicit regeneration, and independent duplication", async () => {
  const a = await voucher("Voucher A");
  const b = await voucher("Voucher B");
  const c = await voucher("Voucher C");
  const d = await voucher("Voucher D");
  await assertion(a, "1", { state_ids: ["1"] });
  await assertion(b, "1", { state_ids: ["1"] });
  const chosenState = await assertion(c, "1", { state_ids: ["2"], observation_basis: "other", attribution_text: "Collection ledger", notes: "Voucher confirmed" });
  await assertion(c, "1", { state_ids: ["1"] }, "other-admin");
  const chosenLength = await assertion(a, "2", { numeric_min: "0.00", numeric_max: null });
  const excludedLength = await assertion(b, "2", { numeric_min: "3.50", numeric_max: "3.50" });

  const mounted = render(<DescriptionManager />);
  await waitFor(() => expect(button("New description")).toBeEnabled());
  expect(screen.getByText("Literature digitization is planned.")).toBeInTheDocument();
  click("New description");
  await openMenu("Species", "Testphora alpha");
  await screen.findByText("Specimens examined (4 selected)");
  expect(screen.getByLabelText("Include specimen Voucher D")).toBeChecked();
  expect(rowFor("Voucher D").getByText("0")).toBeInTheDocument();
  expect(await screen.findByText("Competing observations — selection required")).toBeInTheDocument();
  expect(screen.getByText("Resolve competing observations before saving.")).toBeInTheDocument();
  expect(button("Save description")).toBeDisabled();
  const synthesisTable = screen.getByText("Proposed synthesis").closest("table");
  expect([...synthesisTable.querySelectorAll("th")].map((header) => header.textContent)).toEqual([
    "Include", "Character", "Proposed synthesis", "Specimens contributing", "Observations",
  ]);

  fireEvent.click(screen.getByLabelText("Include specimen Voucher C"));
  await previewSettles();
  expect(rowFor("Setae").getByText("2/3")).toBeInTheDocument();
  expect(button("Save description")).toBeEnabled();
  fireEvent.click(screen.getByLabelText("Include specimen Voucher C"));
  fireEvent.click(screen.getByLabelText("Include character Setae"));
  await previewSettles();
  expect(rowFor("Setae").getByText("Character excluded")).toBeInTheDocument();
  expect(button("Save description")).toBeEnabled();
  fireEvent.click(screen.getByLabelText("Include character Setae"));
  fireEvent.click(await screen.findByText("Show observations needing review"));
  expect(screen.getByText("Collection ledger")).toBeInTheDocument();
  expect(screen.getByText("Voucher confirmed")).toBeInTheDocument();
  expect(screen.getByText("taxonomist-b")).toBeInTheDocument();
  const setose = within(screen.getByLabelText("Observations for Setae on Voucher C")).getByLabelText("Setose");
  expect(setose).toHaveAttribute("value", chosenState.id);
  fireEvent.click(setose);
  expect(await screen.findByText("Usually Bare, sometimes Setose")).toBeInTheDocument();
  expect(screen.getByText("Bare · 2 specimens")).toBeInTheDocument();
  expect(screen.getByText("Setose · 1 specimen")).toBeInTheDocument();
  expect(rowFor("Setae").getByText("3/4")).toBeInTheDocument();
  click("Review observations for Setae");

  click("Clear selected specimens");
  fireEvent.click(screen.getByLabelText("Include specimen Voucher D"));
  expect(await rowFor("Length").findByText("No observations available")).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Include specimen Voucher B"));
  click("Review observations for Length");
  const lengthGroup = screen.getByLabelText("Observations for Length on Voucher B");
  expect(within(lengthGroup).getByText("3.50 mm")).toBeInTheDocument();
  const lengthChoice = within(lengthGroup).getByLabelText("3.50 mm");
  expect(lengthChoice).toHaveAttribute("value", excludedLength.id);
  expect(lengthChoice).toBeChecked();
  fireEvent.click(within(lengthGroup).getByLabelText("Do not use this specimen's observation"));
  expect(await rowFor("Length").findByText("No observations selected")).toBeInTheDocument();
  expect(rowFor("Length").getByText("0/2")).toHaveAttribute("title",
    "Specimens contributing a value out of all specimens in the material examined");
  click("Select all specimens");
  expect(await screen.findByText("Min 0.00 mm (incomplete bounds)")).toBeInTheDocument();
  expect(rowFor("Length").getByText("1/4")).toBeInTheDocument();
  click("Review observations for Length");
  fireEvent.change(screen.getByLabelText("Interpretation label"), { target: { value: "Comprehensive description" } });
  fireEvent.change(screen.getByLabelText("Remarks"), { target: { value: "Measured from vouchers" } });
  failNextSave = true;
  click("Save description");
  expect(await screen.findByText("Temporary save failure")).toBeInTheDocument();
  expect(screen.getByLabelText("Interpretation label")).toHaveValue("Comprehensive description");
  expect(screen.getByLabelText("Remarks")).toHaveValue("Measured from vouchers");
  click("Review observations for Length");
  expect(within(screen.getByLabelText("Observations for Length on Voucher B"))
    .getByLabelText("Do not use this specimen's observation")).toBeChecked();
  click("Review observations for Length");
  await waitFor(() => expect(button("Save description")).toBeEnabled());
  click("Save description");
  expect(await screen.findByText("Description created.")).toBeInTheDocument();
  expect(await screen.findByRole("heading", { name: "Comprehensive description" })).toBeInTheDocument();
  expect(screen.getByText("Material examined (4)")).toBeInTheDocument();
  expect(screen.getByText("Fixture Researcher")).toBeInTheDocument();
  const savedId = (await request("GET", "/workspaces/1/descriptions")).find((row) => row.interpretation_label === "Comprehensive description").id;
  const originalUrl = `/descriptions/${savedId}`;
  const original = await request("GET", originalUrl);
  expect(score(original, "2").specimen_evidence.map(({ id }) => id)).toEqual([chosenLength.id]);
  expect(score(original, "2").numeric_min_decimal_places).toBe(2);
  mounted.unmount();

  const newVoucher = await voucher("Voucher E");
  await assertion(newVoucher, "2", { numeric_min: "100.00", numeric_max: "100.00" });
  const additional = await assertion(d, "2", { numeric_min: "4.500", numeric_max: "4.500" });
  const competitor = await assertion(a, "2", { numeric_min: "2.0", numeric_max: "2.0" });
  await request("POST", "/workspaces/1/characters", { character_id: "3" }, 201);
  expect(await request("GET", originalUrl)).toEqual(original);

  fetch.mockClear();
  render(<DescriptionManager />);
  await screen.findByText("Comprehensive description");
  click("View description", rowFor("Comprehensive description"));
  expect(await screen.findByRole("heading", { name: "Comprehensive description" })).toBeInTheDocument();
  expect(screen.queryByText("Voucher E")).not.toBeInTheDocument();
  expect(screen.getByText("Min 0.00 mm (incomplete bounds)")).toBeInTheDocument();
  click("Review saved observations for Length");
  expect(screen.getByText("Min 0.00 mm")).toBeInTheDocument();
  expect(screen.queryByText("4.500 mm")).not.toBeInTheDocument();
  expect(didPreview()).toBe(false);

  click("Edit synthesis");
  expect(await screen.findByText("Min 0.00 mm (incomplete bounds)")).toBeInTheDocument();
  expect(screen.getByLabelText("Include specimen Voucher E")).not.toBeChecked();
  expect(screen.getByLabelText("Include character Color")).not.toBeChecked();
  click("Review observations for Length");
  expect(screen.getByLabelText("Min 0.00 mm")).toBeChecked();
  expect(screen.getByLabelText("2.0 mm")).toHaveAttribute("value", competitor.id);
  expect(screen.getByLabelText("2.0 mm")).not.toBeChecked();
  const newLengthChoice = screen.getByLabelText("4.500 mm");
  expect(newLengthChoice).not.toBeChecked();
  for (const label of ["Voucher B", "Voucher D"]) {
    const group = screen.getByLabelText(`Observations for Length on ${label}`);
    expect(within(group).getByLabelText("Do not use this specimen's observation")).toBeChecked();
  }
  expect(screen.getAllByText("No observation from this specimen was used for this character in the saved description."))
    .toHaveLength(2);
  fireEvent.click(newLengthChoice);
  expect(await screen.findByText("0.00–4.500 mm (incomplete bounds)")).toBeInTheDocument();
  expect(await request("GET", originalUrl)).toEqual(original);
  click("Save synthesis");
  expect(await screen.findByText("Synthesis saved.")).toBeInTheDocument();
  expect(await screen.findByText("0.00–4.500 mm (incomplete bounds)")).toBeInTheDocument();
  const regenerated = await request("GET", originalUrl);
  expect(score(regenerated, "2").specimen_evidence.map(({ id }) => id)).toEqual([chosenLength.id, additional.id]);

  fetch.mockClear();
  click("Duplicate description");
  let dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("New interpretation label (optional)"), { target: { value: "California population" } });
  click("Duplicate", dialog);
  expect(await screen.findByRole("heading", { name: "California population" })).toBeInTheDocument();
  expect(screen.getByText("0.00–4.500 mm (incomplete bounds)")).toBeInTheDocument();
  expect(didPreview()).toBe(false);
  const copy = (await request("GET", "/workspaces/1/descriptions")).find((row) => row.interpretation_label === "California population");
  expect(copy.id).not.toBe(savedId);
  const copyUrl = `/descriptions/${copy.id}`;
  expect(score(await request("GET", copyUrl), "2").specimen_evidence.map(({ id }) => id)).toEqual([chosenLength.id, additional.id]);
  click("Edit metadata");
  fireEvent.change(screen.getByLabelText("Interpretation label"), { target: { value: "California vouchers" } });
  click("Save metadata");
  expect(await screen.findByRole("heading", { name: "California vouchers" })).toBeInTheDocument();
  expect(await request("GET", originalUrl)).toEqual(regenerated);
  expect(didPreview()).toBe(false);

  click("Delete description");
  dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText(/underlying specimens and specimen observations/)).toBeInTheDocument();
  click("Delete", dialog);
  expect(await screen.findByText("Description deleted.")).toBeInTheDocument();
  await screen.findByText("Comprehensive description");
  expect(screen.queryByText("California vouchers")).not.toBeInTheDocument();
  await request("GET", copyUrl, undefined, 404);

  const other = await request("POST", "/species", { genus: "Testphora", working_name: "WIP-1", species_status: "work_in_progress" }, 201);
  await request("POST", "/workspaces/1/species", { species_id: other.id }, 201);
  await request("PUT", `/workspaces/1/specimens/${a.id}/identification`, { species_id: other.id });
  click("View description", rowFor("Comprehensive description"));
  await screen.findByRole("heading", { name: "Comprehensive description" });
  expect(screen.getByText("Voucher A")).toBeInTheDocument();
  expect(screen.getByText("0.00–4.500 mm (incomplete bounds)")).toBeInTheDocument();
  click("Edit synthesis");
  expect(await screen.findByText("No longer identified as this species here")).toBeInTheDocument();
  expect(button("Save synthesis")).toBeDisabled();
  fireEvent.click(screen.getByLabelText("Include specimen Voucher A"));
  expect(await screen.findByText("4.500 mm")).toBeInTheDocument();
  expect(button("Save synthesis")).toBeEnabled();
  click("Cancel");
  expect(screen.getByText("0.00–4.500 mm (incomplete bounds)")).toBeInTheDocument();
  expect(await request("GET", originalUrl)).toEqual(regenerated);
}, 120000);

test("filters independent saved interpretations by species and shows controlled key relationship conflicts", async () => {
  await request("PATCH", "/descriptions/1", { interpretation_label: "Key reference", basis: "publication" });
  const other = await request("POST", "/species", { genus: "Testphora", working_name: "Filtered WIP", species_status: "work_in_progress" }, 201);
  await request("POST", "/workspaces/1/species", { species_id: other.id }, 201);
  for (const interpretation_label of ["First WIP interpretation", "Second WIP interpretation"]) {
    await request("POST", `/workspaces/1/species/${other.id}/descriptions`,
      { interpretation_label, sex_scope: "female", specimen_reference_ids: [], character_ids: [] }, 201);
  }

  render(<DescriptionManager />);
  expect(await screen.findByText("Key reference")).toBeInTheDocument();
  expect(screen.getByText("Characters described")).toBeInTheDocument();
  await openMenu("Filter by species", "Testphora sp. Filtered WIP");
  expect(await screen.findByText("First WIP interpretation")).toBeInTheDocument();
  expect(rowFor("First WIP interpretation").getByText("Female")).toBeInTheDocument();
  expect(rowFor("Second WIP interpretation").getByText("Female")).toBeInTheDocument();
  expect(screen.queryByText("Key reference")).not.toBeInTheDocument();
  await openMenu("Filter by species", "Testphora alpha");
  expect(await screen.findByText("Key reference")).toBeInTheDocument();
  expect(screen.queryByText("First WIP interpretation")).not.toBeInTheDocument();

  click("View description", rowFor("Key reference"));
  expect(await screen.findByRole("heading", { name: "Key reference" })).toBeInTheDocument();
  expect(screen.getByText("Publication")).toBeInTheDocument();
  click("Delete description");
  const dialog = within(await screen.findByRole("dialog"));
  click("Delete", dialog);
  expect(await dialog.findByText("Cannot delete description: it is referenced by an identification key")).toBeInTheDocument();
  click("Cancel", dialog);
  expect(screen.getByRole("heading", { name: "Key reference" })).toBeInTheDocument();
}, 30000);

test("adding a specimen regenerates five characters and persists its exact evidence", async () => {
  const species = await request("POST", "/species", { genus: "Myriophora", specific_epithet: "harwoodi" }, 201);
  await request("POST", "/workspaces/1/species", { species_id: species.id }, 201);
  const scope = `/workspaces/1/species/${species.id}`;
  const length = await request("POST", "/characters/with-states", {
    name: "Body length", data_type: "numeric_range", unit: "mm", workspace_id: "1",
  }, 201);
  const frons = await request("POST", "/characters/with-states", {
    name: "Frons color", data_type: "categorical", workspace_id: "1",
    states: [{ name: "yellow" }, { name: "brown" }],
  }, 201);
  const dimensions = [];
  for (const name of ["Wing length", "Frons width", "Hind femur length"]) {
    dimensions.push(await request("POST", "/characters/with-states", {
      name, data_type: "numeric_range", unit: "mm", workspace_id: "1",
    }, 201));
  }
  const characters = [length, frons, ...dimensions];
  const yellow = frons.states.find(({ name }) => name === "yellow").id;
  const brown = frons.states.find(({ name }) => name === "brown").id;
  async function scoreVoucher(specimen, min, max, stateId) {
    const lengthAssertion = await assertion(specimen, length.id, { numeric_min: min, numeric_max: max });
    const colorAssertion = await assertion(specimen, frons.id, { state_ids: [stateId] });
    const otherAssertions = [];
    for (const character of dimensions) {
      otherAssertions.push(await assertion(specimen, character.id, { numeric_min: "1.00", numeric_max: "1.00" }));
    }
    return [lengthAssertion, colorAssertion, ...otherAssertions];
  }

  const first = await voucher("LACM ENT 166197", species.id);
  const second = await voucher("LACM ENT 307234", species.id);
  const firstEvidence = await scoreVoucher(first, "4.55", "4.75", yellow);
  const secondEvidence = await scoreVoucher(second, "4.70", "4.99", brown);
  const { description } = await request("POST", `${scope}/descriptions`, {
    interpretation_label: "Harwoodi synthesis",
    specimen_reference_ids: [first.id, second.id],
    character_ids: characters.map(({ id }) => id),
  }, 201);
  const detailPath = `/descriptions/${description.id}`;
  const original = await request("GET", detailPath);
  expect(original.character_observations).toHaveLength(5);
  expect(original.character_observations.every((row) => row.specimen_evidence.length === 2)).toBe(true);
  expect(score(original, length.id).numeric_display).toBe("4.55–4.99 mm");
  expect(score(original, frons.id).categorical_summary.display).toBe("yellow or brown");

  const third = await voucher("LACM ENT 307233", species.id);
  const thirdEvidence = await scoreVoucher(third, "4.35", "4.800", brown);
  expect(await request("GET", detailPath)).toEqual(original);

  render(<DescriptionManager />);
  await screen.findByText("Harwoodi synthesis");
  click("View description", rowFor("Harwoodi synthesis"));
  expect(await screen.findByText("4.55–4.99 mm")).toBeInTheDocument();
  expect(didPreview()).toBe(false);
  click("Edit synthesis");
  const addThird = await screen.findByLabelText("Include specimen LACM ENT 307233");
  expect(addThird).not.toBeChecked();
  fireEvent.click(addThird);
  expect(await screen.findByText("4.35–4.99 mm")).toBeInTheDocument();
  expect(screen.getByText("Usually brown, sometimes yellow")).toBeInTheDocument();
  expect(screen.getAllByText("3/3")).toHaveLength(5);
  const previewIndex = fetch.mock.calls.findLastIndex(([url]) => url.endsWith("/synthesis-preview"));
  const previewSelection = JSON.parse(fetch.mock.calls[previewIndex][1].body);
  expect(previewSelection.specimen_reference_ids).toEqual([first.id, second.id, third.id]);
  expect(previewSelection.evidence).toHaveLength(10);
  expect(previewSelection.evidence.every((entry) => entry.specimen_reference_id !== third.id)).toBe(true);
  const preview = await (await fetch.mock.results[previewIndex].value).json();
  for (const [index, character] of characters.entries()) {
    const row = preview.characters.find((item) => item.character.id === character.id);
    expect(row.evidence.map(({ specimen_observation_id }) => specimen_observation_id))
      .toEqual([firstEvidence[index].id, secondEvidence[index].id, thirdEvidence[index].id]);
  }
  expect(await request("GET", detailPath)).toEqual(original);

  click("Save synthesis");
  expect(await screen.findByText("Synthesis saved.")).toBeInTheDocument();
  expect(await screen.findByText("Material examined (3)")).toBeInTheDocument();
  expect(screen.getAllByText("3/3")).toHaveLength(5);
  expect(screen.getAllByText("3 supporting observations")).toHaveLength(5);
  const [, write] = fetch.mock.calls.find(([url, options]) => url.endsWith("/synthesis") && options.method === "PUT");
  expect(JSON.parse(write.body)).toEqual(previewSelection);
  const regenerated = await request("GET", detailPath);
  expect(regenerated.specimen_references.map(({ id }) => id)).toEqual([first.id, second.id, third.id]);
  for (const [index, character] of characters.entries()) {
    expect(score(regenerated, character.id).specimen_evidence.map(({ id }) => id))
      .toEqual([firstEvidence[index].id, secondEvidence[index].id, thirdEvidence[index].id]);
  }
  expect(score(regenerated, length.id)).toMatchObject({
    numeric_display: "4.35–4.99 mm", numeric_min_decimal_places: 2, numeric_max_decimal_places: 2,
  });
  expect(score(regenerated, frons.id).categorical_summary).toMatchObject({
    display: "Usually brown, sometimes yellow",
    state_frequencies: [
      { state_name: "brown", specimen_count: 2, qualifier: "usually" },
      { state_name: "yellow", specimen_count: 1, qualifier: "sometimes" },
    ],
  });

  const sparse = await voucher("Partially scored voucher", species.id);
  const competingLength = await assertion(sparse, length.id, { numeric_min: "4.10", numeric_max: "4.10" });
  await assertion(sparse, length.id, { numeric_min: "5.00", numeric_max: "5.00" }, "other-admin");
  const sparseColor = await assertion(sparse, frons.id, { state_ids: [brown] });
  click("Edit synthesis");
  fireEvent.click(await screen.findByLabelText("Include specimen Partially scored voucher"));
  fireEvent.click(await screen.findByText("Show observations needing review"));
  expect(button("Save synthesis")).toBeDisabled();
  const lengthChoices = within(screen.getByLabelText("Observations for Body length on Partially scored voucher"));
  expect(lengthChoices.getByLabelText("4.10 mm")).not.toBeChecked();
  expect(rowFor("Body length").getByText("3/4")).toBeInTheDocument();
  click("Review observations for Wing length");
  expect(screen.getByText("No specimen observations are available.")).toBeInTheDocument();
  expect(rowFor("Wing length").getByText("3/4")).toBeInTheDocument();
  click("Review observations for Wing length");
  click("Review observations for Frons color");
  const colorChoices = within(screen.getByLabelText("Observations for Frons color on Partially scored voucher"));
  expect(colorChoices.getByLabelText("brown")).toBeChecked();
  fireEvent.click(colorChoices.getByLabelText("Do not use this specimen's observation"));
  expect(colorChoices.getByLabelText("Do not use this specimen's observation")).toBeChecked();
  expect(await rowFor("Frons color").findByText("3/4")).toBeInTheDocument();
  click("Review observations for Frons color");
  fireEvent.click(lengthChoices.getByLabelText("4.10 mm"));
  expect(await screen.findByText("4.10–4.99 mm")).toBeInTheDocument();
  expect(rowFor("Body length").getByText("4/4")).toBeInTheDocument();
  click("Save synthesis");
  expect(await screen.findByText("Material examined (4)")).toBeInTheDocument();
  expect(rowFor("Frons color").getByText("3/4")).toBeInTheDocument();
  click("Review saved observations for Frons color");
  expect(screen.getByText("Specimens with no observation used for this character")).toBeInTheDocument();
  expect(await screen.findAllByText("Partially scored voucher")).toHaveLength(2);
  const partial = await request("GET", detailPath);
  expect(score(partial, length.id).specimen_evidence.map(({ id }) => id)).toContain(competingLength.id);
  expect(score(partial, frons.id).specimen_evidence.map(({ id }) => id)).not.toContain(sparseColor.id);
  expect(score(partial, dimensions[0].id).specimen_evidence).toHaveLength(3);
}, 120000);
