import React from "react";
import { fork } from "child_process";
import path from "path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { useOutletContext } from "react-router-dom";
import TaxonomyDataEntry from "./TaxonomyDataEntry";

jest.mock("react-router-dom", () => ({ useOutletContext: jest.fn() }));
jest.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: { uid: "editor", displayName: "Fixture Researcher" } }) }));
jest.mock("../../firebase", () => ({ auth: { currentUser: { getIdToken: async () => "admin" } } }));

let fixture;
let fixtureExit;
let sharedSpecimenId;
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

beforeAll(async () => {
  fixture = fork(path.resolve(process.cwd(), "../backend/tests/fixtures/taxonomyRouteFixture.js"), [], { stdio: ["ignore", "ignore", "inherit", "ipc"] });
  fixtureExit = new Promise((resolve) => fixture.once("exit", resolve));
  fixture.on("message", ({ id, status, body, error }) => {
    const waiter = pending.get(id);
    pending.delete(id);
    if (error) waiter.reject(new Error(error));
    else waiter.resolve({ status, body });
  });
  const created = await fixtureRequest("POST", "/specimen-references", {
    reference_type: "local", specimen_label: "Precision voucher", workspace_id: "1", species_id: "1",
  });
  expect(created.status).toBe(201);
  sharedSpecimenId = created.body.id;
  expect((await fixtureRequest("PUT", `/workspaces/2/specimens/${created.body.id}/identification`, { species_id: "1" })).status).toBe(200);
  expect((await fixtureRequest("POST", "/workspaces/2/characters", { character_id: "2" })).status).toBe(201);
});

beforeEach(() => {
  // The actual frontend API serializes the body. IPC replaces only HTTP transport and Firebase.
  global.fetch = jest.fn(async (url, { method = "GET", body, headers }) => {
    const { pathname, search } = new URL(url);
    const result = await fixtureRequest(method, pathname.slice("/api/taxonomy".length) + search, body ? JSON.parse(body) : undefined, headers.Authorization.split(" ")[1]);
    return { status: result.status, ok: result.status < 400, json: async () => result.body };
  });
  window.matchMedia = jest.fn().mockImplementation((query) => ({ matches: false, media: query, addListener: jest.fn(), removeListener: jest.fn(), addEventListener: jest.fn(), removeEventListener: jest.fn() }));
});

afterAll(async () => {
  global.fetch = originalFetch;
  if (fixture?.connected) fixture.disconnect();
  await fixtureExit;
});

test("saves reported precision through the API and database and reopens it after reloading either workspace", async () => {
  useOutletContext.mockReturnValue({ currentWorkspace: { id: "1", name: "Canada" } });
  const original = render(<TaxonomyDataEntry />);
  fireEvent.click(await screen.findByRole("button", { name: /Add observation.*Precision voucher.*Character #2$/ }));
  let drawer = within(await screen.findByRole("dialog"));
  fireEvent.change(drawer.getByLabelText("Value (mm)"), { target: { value: "3.00" } });
  fireEvent.click(drawer.getByRole("button", { name: "Save observation" }));
  expect(await drawer.findByText("3.00 mm")).toBeInTheDocument();
  original.unmount();

  useOutletContext.mockReturnValue({ currentWorkspace: { id: "2", name: "USA" } });
  const alternative = render(<TaxonomyDataEntry />);
  fireEvent.click(await screen.findByRole("button", { name: /3\.00 mm.*Precision voucher/ }));
  drawer = within(await screen.findByRole("dialog"));
  fireEvent.click(drawer.getByRole("button", { name: "Edit observation" }));
  expect(drawer.getByLabelText("Value (mm)")).toHaveValue("3.00");
  fireEvent.change(drawer.getByLabelText("Observation notes"), { target: { value: "Verified on the same voucher" } });
  fireEvent.click(drawer.getByRole("button", { name: "Save observation" }));
  expect(await drawer.findByText("Observation corrected.")).toBeInTheDocument();
  expect(drawer.getByText("3.00 mm")).toBeInTheDocument();
  const [, correction] = fetch.mock.calls.find(([, options]) => options.method === "PATCH");
  expect(JSON.parse(correction.body)).not.toHaveProperty("numeric_min");
  expect(JSON.parse(correction.body)).not.toHaveProperty("numeric_max");

  for (const value of ["3", "3.0"]) {
    fireEvent.click(drawer.getByRole("button", { name: "Add observation" }));
    fireEvent.change(drawer.getByLabelText("Value (mm)"), { target: { value } });
    fireEvent.click(drawer.getByRole("button", { name: "Save observation" }));
    expect(await drawer.findByText(`${value} mm`)).toBeInTheDocument();
  }
  fireEvent.click(drawer.getByRole("button", { name: "Add observation" }));
  fireEvent.click(drawer.getByRole("radio", { name: "Range" }));
  fireEvent.change(drawer.getByLabelText("Minimum (mm)"), { target: { value: "3.0" } });
  fireEvent.change(drawer.getByLabelText("Maximum (mm)"), { target: { value: "3.50" } });
  fireEvent.click(drawer.getByRole("button", { name: "Save observation" }));
  expect(await drawer.findByText("3.0–3.50 mm")).toBeInTheDocument();
  alternative.unmount();

  useOutletContext.mockReturnValue({ currentWorkspace: { id: "1", name: "Canada" } });
  render(<TaxonomyDataEntry />);
  fireEvent.click(await screen.findByRole("button", { name: /4 observations.*Precision voucher.*Character #2$/ }));
  drawer = within(await screen.findByRole("dialog"));
  expect(drawer.getByText("Verified on the same voucher")).toBeInTheDocument();
  for (const value of ["3", "3.0", "3.00"]) {
    const assertion = within(drawer.getByText(`${value} mm`).closest("section"));
    fireEvent.click(assertion.getByRole("button", { name: "Edit observation" }));
    expect(drawer.getByLabelText("Value (mm)")).toHaveValue(value);
    fireEvent.click(drawer.getByRole("button", { name: "Cancel" }));
  }
  const range = within(drawer.getByText("3.0–3.50 mm").closest("section"));
  fireEvent.click(range.getByRole("button", { name: "Edit observation" }));
  expect(drawer.getByLabelText("Minimum (mm)")).toHaveValue("3.0");
  expect(drawer.getByLabelText("Maximum (mm)")).toHaveValue("3.50");
});

test("discovers a character on a shared specimen and refreshes the filtered matrix with its existing observation", async () => {
  expect((await fixtureRequest("POST", "/workspaces/1/characters", { character_id: "3" })).status).toBe(201);
  const existing = await fixtureRequest("POST", `/specimen-references/${sharedSpecimenId}/observations`, {
    character_id: "3", state_ids: ["3"], notes: "Recorded in the shared specimen workflow",
  }, "other-admin");
  expect(existing.status).toBe(201);
  const before = await fixtureRequest("GET", "/descriptions/2");
  expect(before.status).toBe(200);

  useOutletContext.mockReturnValue({ currentWorkspace: { id: "2", name: "USA" } });
  render(<TaxonomyDataEntry />);
  await screen.findByText("Precision voucher");
  const species = screen.getByLabelText("Species");
  fireEvent.mouseDown(species);
  fireEvent.click(await screen.findByRole("option", { name: "Testphora alpha" }));
  expect(screen.queryByRole("button", { name: /Yellow.*Character #3/ })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Discover existing characters" }));
  const browser = within(await screen.findByRole("dialog", { name: "Browse existing characters" }));
  expect(browser.getByText("With observations and available to add")).toBeInTheDocument();
  const row = within((await browser.findByText("Color")).closest("tr"));
  expect(row.getByText("1")).toBeInTheDocument();
  fireEvent.click(row.getByLabelText("Select Color (#3)"));
  fireEvent.click(browser.getByLabelText("Add selected characters"));
  expect(await screen.findByText("Added 1 character to this workspace.")).toBeInTheDocument();
  const value = await screen.findByRole("button", { name: /Yellow.*Precision voucher.*Character #3/ });
  expect(species.closest(".ant-select")).toHaveTextContent("Testphora alpha");
  expect(fetch.mock.calls.filter(([url]) => url.includes("/specimen-matrix")).at(-1)[0])
    .toContain("/workspaces/2/specimen-matrix?page=1&species_id=1");
  expect(fetch.mock.calls.filter(([, { method }]) => method === "POST").map(([url]) => new URL(url).pathname))
    .toEqual(["/api/taxonomy/workspaces/2/characters/bulk"]);
  fireEvent.click(value);
  expect(await screen.findByText("Recorded in the shared specimen workflow")).toBeInTheDocument();
  expect(await fixtureRequest("GET", "/descriptions/2")).toEqual(before);
}, 30000);
