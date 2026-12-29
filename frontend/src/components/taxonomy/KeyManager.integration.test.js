import React from "react";
import { fork } from "child_process";
import path from "path";
import { configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useOutletContext } from "react-router-dom";
import KeyManager from "./KeyManager";

jest.mock("react-router-dom", () => ({ useOutletContext: jest.fn() }));
jest.mock("../../firebase", () => ({ auth: { currentUser: { getIdToken: async () => "admin" } } }));
configure({ asyncUtilTimeout: 7000 });

let fixture;
let fixtureExit;
let nextId = 0;
const pending = new Map();
const originalFetch = global.fetch;

function fixtureRequest(method, url, body, token = "admin") {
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
async function request(method, url, body, status = 200) {
  const response = await fixtureRequest(method, url, body);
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
  useOutletContext.mockReturnValue({ currentWorkspace: { id: "1", name: "Canada" } });
  global.fetch = jest.fn(async (url, { method = "GET", body, headers }) => {
    const { pathname, search } = new URL(url);
    const response = await fixtureRequest(method, pathname.slice("/api/taxonomy".length) + search,
      body ? JSON.parse(body) : undefined, headers.Authorization.split(" ")[1]);
    return { status: response.status, ok: response.status < 400, json: async () => response.body };
  });
  window.matchMedia = jest.fn().mockImplementation((query) => ({ matches: false, media: query, addListener: jest.fn(), removeListener: jest.fn(), addEventListener: jest.fn(), removeEventListener: jest.fn() }));
});
afterAll(async () => {
  global.fetch = originalFetch;
  if (fixture?.connected) fixture.disconnect();
  await fixtureExit;
});

function button(name, scope = screen) {
  return scope.queryByLabelText(name, { selector: "button" })
    || scope.getByText(name, { selector: "button, button span" }).closest("button");
}

test("saves and reopens a cross-workspace draft with exact descriptions, ordered characters and unknown values", async () => {
  const otherSpecies = await request("POST", "/species", {
    genus: "Testphora", species_status: "work_in_progress", working_name: "Draft beta",
  }, 201);
  await request("POST", "/workspaces/2/species", { species_id: otherSpecies.id }, 201);
  const alternativeCharacter = await request("POST", "/characters/with-states", {
    workspace_id: "2", name: "Setae", states: [{ name: "Sparse" }],
  }, 201);
  const other = await request("POST", "/descriptions", {
    workspace_id: "2", species_id: otherSpecies.id, interpretation_label: "Working US description",
  }, 201);
  await request("PUT", `/descriptions/${other.id}/observations/${alternativeCharacter.id}`, { state_ids: [alternativeCharacter.states[0].id] });
  await request("PATCH", "/descriptions/2", { interpretation_label: "US alternative for alpha" });
  const voucher = await request("POST", "/specimen-references", {
    reference_type: "local", specimen_label: "Canada voucher", workspace_id: "1", species_id: "1",
  }, 201);
  await request("POST", `/specimen-references/${voucher.id}/observations`, {
    character_id: "2", numeric_min: "3.00", numeric_max: "3.500",
  }, 201);
  await request("POST", `/specimen-references/${voucher.id}/observations`, { character_id: "1", state_ids: ["1"] }, 201);
  const { description: measured } = await request("POST", "/workspaces/1/species/1/descriptions", {
    specimen_reference_ids: [voucher.id], character_ids: ["1", "2"], interpretation_label: "Measured in Canada",
  }, 201);
  const original = await request("GET", `/descriptions/${measured.id}`);
  render(<KeyManager />);
  await screen.findByText("Fixture key");
  fireEvent.click(button("Create key"));
  fireEvent.change(screen.getByLabelText("Key name"), { target: { value: "Prototype key" } });
  fireEvent.change(screen.getByLabelText("Author credit"), { target: { value: "Scientific team" } });

  fireEvent.click(await screen.findByLabelText(`Select description #${measured.id}`));
  expect(fetch.mock.calls.some(([url]) => url.includes("/keys/description-options?workspace_id=1"))).toBe(true);
  fireEvent.mouseDown(screen.getByLabelText("Description workspace"));
  fireEvent.click(await screen.findByRole("option", { name: "All workspaces" }));
  fireEvent.click(await screen.findByLabelText("Replace with description #2"));
  expect(screen.queryByLabelText(`Remove description #${measured.id}`)).not.toBeInTheDocument();
  expect(screen.getByLabelText("Remove description #2")).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText(`Replace with description #${measured.id}`));
  fireEvent.click(screen.getByLabelText(`Select description #${other.id}`));
  const length = await screen.findByLabelText("Include Length (#2)");
  await waitFor(() => expect(length).toBeEnabled());
  fireEvent.click(length);
  fireEvent.click(screen.getByLabelText("Include Setae (#1)"));
  fireEvent.click(screen.getByLabelText(`Include Setae (#${alternativeCharacter.id})`));
  fireEvent.click(screen.getByLabelText(`Move Setae (#${alternativeCharacter.id}) up`));
  expect(await screen.findByText("3.00–3.500 mm")).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "Species with data" })).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "Characters with data" })).toBeInTheDocument();
  expect(screen.getAllByText("1/2 species")).toHaveLength(3);
  expect(screen.getByText("2/3")).toBeInTheDocument();
  expect(screen.getByText("1/3")).toBeInTheDocument();
  expect(screen.getAllByText("Unknown")).toHaveLength(3);
  expect(screen.getByText(/The species remains a possible match when filtering by that character/)).toBeInTheDocument();
  expect(screen.getByText("3 missing values")).toBeInTheDocument();
  expect(screen.getByText("1 work-in-progress species")).toBeInTheDocument();
  fireEvent.click(button("Save draft"));

  await screen.findByText("Draft saved. Prototype key");
  const row = within((await screen.findByText("Prototype key")).closest("tr"));
  fireEvent.click(button("Edit key", row));
  expect(await screen.findByText("3.00–3.500 mm")).toBeInTheDocument();
  expect(screen.getByLabelText("Author credit")).toHaveValue("Scientific team");
  const keys = await request("GET", "/keys");
  const created = keys.find(({ name }) => name === "Prototype key");
  const draft = await request("GET", `/keys/${created.id}/draft`);
  expect(draft.character_ids).toEqual(["2", alternativeCharacter.id, "1"]);
  expect(draft.description_ids).toEqual(expect.arrayContaining([measured.id, other.id]));

  fireEvent.click(screen.getByLabelText(`Remove description #${other.id}`));
  expect(await screen.findByText("No information · review")).toBeInTheDocument();
  expect(screen.getByLabelText(`Include Setae (#${alternativeCharacter.id})`)).toBeChecked();
  fireEvent.click(button("Save draft"));
  await screen.findByText("Draft saved. Prototype key");
  const saved = await request("GET", `/keys/${created.id}/draft`);
  expect(saved.character_ids).toEqual(draft.character_ids);
  expect(saved.description_ids).toEqual([measured.id]);
  fireEvent.click(button("Delete draft key", within((await screen.findByText("Prototype key")).closest("tr"))));
  fireEvent.click(await screen.findByText("Delete draft", { selector: "button span" }));
  await screen.findByText("Draft deleted. Prototype key");
  expect((await request("GET", "/keys")).find(({ id }) => id === created.id)).toBeUndefined();
  expect(await request("GET", `/descriptions/${measured.id}`)).toEqual(original);
}, 45000);
