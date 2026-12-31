import React, { act } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import MediaManager from "./MediaManager";
import { fetchMediaAsset, fetchMediaAssets } from "../utils/api/media";

jest.mock("../utils/api/media", () => ({ fetchMediaAsset: jest.fn(), fetchMediaAssets: jest.fn() }));

const assetId = "9007199254740993";
const thumb = {
  id: "41", file_role: "thumbnail", repository_key: "hosting_public", mime_type: "image/jpeg",
  availability_status: "unverified", preview_url: "https://media.example.test/wing-thumb.jpg",
};
const web = {
  id: "42", file_role: "web", repository_key: "hosting_public", mime_type: "image/jpeg",
  availability_status: "available", preview_url: "https://media.example.test/wing.jpg",
};
const archive = {
  id: "43", file_role: "original", repository_key: "dropbox_archive", mime_type: "image/tiff",
  availability_status: "unverified", preview_url: null, original_filename: "WING-01.TIF",
  storage_key: "originals/WING-01.TIF", external_file_id: "id:archive-wing",
};
const asset = {
  id: assetId, title: "Lateral wing", media_type: "StillImage", subject_part: "Wing", subject_orientation: "Lateral",
  creator: "Camille Curator", public_use_status: "pending", file_count: 3, preview_files: [web, thumb, archive],
  association_counts: { specimen: 1, taxon: 1, character: 1, character_state: 1, description: 1 },
};
const otherAsset = {
  id: "9007199254740994", title: "Historical record", media_type: "StillImage",
  creator: null, file_count: 0, preview_files: [], association_counts: {},
};
const detail = {
  ...asset, uuid: "91489532-1d20-445c-ad1c-81a3ebdfeefa", license_uri: "https://example.test/license",
  derived_from_asset_id: "9007199254740995", metadata_json: { lens: "100 mm" },
  files: [
    { ...thumb, filename: "wing-thumb.jpg" },
    { ...web, filename: "wing.jpg", size_bytes: "9007199254740993", width_px: 840, height_px: 420 },
    archive,
  ],
  specimens: [{
    specimen_reference_id: "7", institution_code: "LACM", collection_code: "ENT", catalog_number: "307233",
    caption: "Voucher for comparative imaging", display_order: 0,
    workspace_identifications: [
      { workspace_id: "2", workspace_name: "Revision A", species_name: "Myriophora alpha" },
      { workspace_id: "3", workspace_name: "Revision B", species_name: "Myriophora sp. JH-04" },
    ],
  }],
  taxa: [{ id: "5", scientific_name: "Myriophora", taxon_rank: "genus", gbif_taxon_key: "12345", col_xr_key: "Q2M4", display_order: 2 }],
  characters: [{ character_id: "8", character_name: "Wing length", display_order: 0 }],
  character_states: [{ character_state_id: "9", character_id: "80", character_name: "Anepisternal setae", state_name: "bare", display_order: 1 }],
  descriptions: [{
    description_id: "10", species_name: "Myriophora beta", workspace_name: "Revision C",
    interpretation_label: "Ventral diagnosis", sex_scope: "female", display_order: 1,
  }],
};
const { specimens, taxa, characters, character_states, descriptions } = detail;
asset.association_summaries = { specimens, taxa, characters, character_states, descriptions };

function page(assets, page = 1, total = assets.length) {
  return { assets, pagination: { page, limit: 25, total, total_pages: Math.ceil(total / 25) } };
}

function renderManager() {
  return render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><MediaManager /></MemoryRouter>);
}

beforeEach(() => {
  fetchMediaAssets.mockReset().mockResolvedValue(page([asset]));
  fetchMediaAsset.mockReset().mockResolvedValue(detail);
  window.matchMedia = jest.fn().mockImplementation((media) => ({
    media, matches: false, addListener: jest.fn(), removeListener: jest.fn(),
    addEventListener: jest.fn(), removeEventListener: jest.fn(),
  }));
});

test("opens the gallery with actual scientific badges, bounded overflow, and a batched thumbnail", async () => {
  renderManager();
  const card = await screen.findByRole("button", { name: "View Lateral wing" });
  expect(fetchMediaAssets).toHaveBeenCalledWith({ filters: {}, page: 1, limit: 25, sort: "updated_desc", signal: expect.anything() });
  expect(fetchMediaAsset).not.toHaveBeenCalled();
  expect(within(card).getByRole("img", { name: asset.title })).toHaveAttribute("src", thumb.preview_url);
  expect(within(card).getByText("Myriophora", { selector: "i" })).toBeInTheDocument();
  const voucher = within(card).getByText("LACM ENT 307233");
  expect(voucher).toHaveAttribute("title", expect.stringContaining("Revision A · Myriophora alpha"));
  expect(voucher).toHaveAttribute("title", expect.stringContaining("Revision B · Myriophora sp. JH-04"));
  expect(within(card).getByText("Wing length")).toBeInTheDocument();
  expect(within(card).getByText("+2 more")).toBeInTheDocument();
  expect(within(card).queryByText(/1 specimen/)).not.toBeInTheDocument();
  expect(within(card).getByText("Lateral")).toBeInTheDocument();
  expect(within(card).getByText("Private archive")).toBeInTheDocument();
  expect(within(card).getByText("Publicly hosted — public-use permission not reviewed")).toBeInTheDocument();
  expect(screen.getByText("1 asset")).toBeInTheDocument();
});

test("prioritizes a matching state badge and distinguishes its exact parent character", async () => {
  fetchMediaAssets.mockResolvedValue(page([{
    ...asset, match_reasons: [{ type: "character_state", association_id: "9", label: "bare" }],
  }]));
  renderManager();
  const card = within(await screen.findByRole("button", { name: "View Lateral wing" }));
  expect(card.getByText("bare")).toHaveAttribute("title", "Anepisternal setae — bare · Character #80 · State #9");
  expect(card.getByText("+2 more")).toBeInTheDocument();
});

test.each([
  ["approved", [web, archive], ["Publicly hosted", "Private archive", "Public display approved"]],
  ["pending", [{ ...web, repository_key: "external_url" }], ["Externally hosted", "Awaiting public approval"]],
  ["restricted", [web], ["Publicly hosted — public display restricted"]],
])("shows location and permission independently for %s assets", async (public_use_status, preview_files, labels) => {
  fetchMediaAssets.mockResolvedValue(page([{ ...asset, public_use_status, preview_files }]));
  renderManager();
  const card = within(await screen.findByRole("button", { name: "View Lateral wing" }));
  for (const label of labels) expect(card.getByText(label)).toBeInTheDocument();
  expect(card.queryByText("Available")).not.toBeInTheDocument();
  if (public_use_status === "pending") expect(card.queryByText(/Publicly hosted/)).not.toBeInTheDocument();
});

test("debounces query edits and cancels an in-flight search without accepting stale results", async () => {
  jest.useFakeTimers();
  let resolveOld;
  const oldSearch = new Promise((resolve) => { resolveOld = resolve; });
  fetchMediaAssets.mockImplementation(({ q }) => q === "wing" ? oldSearch : Promise.resolve(page([otherAsset])));

  try {
    renderManager();
    await act(async () => {});
    const input = screen.getByRole("textbox", { name: "Search media" });
    fireEvent.change(input, { target: { value: "win" } });
    fireEvent.change(input, { target: { value: "wing" } });
    await act(async () => { jest.advanceTimersByTime(349); });
    expect(fetchMediaAssets).toHaveBeenCalledTimes(1);
    await act(async () => { jest.advanceTimersByTime(1); });
    expect(fetchMediaAssets).toHaveBeenCalledTimes(2);
    const oldSignal = fetchMediaAssets.mock.calls[1][0].signal;
    expect(fetchMediaAssets.mock.calls[1][0].q).toBe("wing");

    fireEvent.change(input, { target: { value: "voucher" } });
    expect(oldSignal.aborted).toBe(true);
    await act(async () => { jest.advanceTimersByTime(350); });
    expect(fetchMediaAssets).toHaveBeenLastCalledWith(expect.objectContaining({ q: "voucher", page: 1 }));
    await act(async () => { resolveOld(page([asset])); });
    expect(screen.queryByRole("button", { name: "View Lateral wing" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View Historical record" })).toBeInTheDocument();
  } finally {
    jest.useRealTimers();
  }
});

test("paginates on the server, resets pages for filters, and shares search state between gallery and table", async () => {
  const matched = { ...asset, match_reasons: [{ type: "taxon", label: "Myriophora" }] };
  fetchMediaAssets.mockImplementation(({ page: requestedPage }) => Promise.resolve(page([matched], requestedPage, 26)));
  renderManager();

  const search = screen.getByRole("textbox", { name: "Search media" });
  fireEvent.change(search, { target: { value: "Myriophora" } });
  await waitFor(() => expect(fetchMediaAssets).toHaveBeenLastCalledWith(expect.objectContaining({ q: "Myriophora" })));
  await screen.findByText("Myriophora", { selector: "i" });
  fireEvent.click(screen.getByTitle("2"));
  await waitFor(() => expect(fetchMediaAssets).toHaveBeenLastCalledWith(expect.objectContaining({ q: "Myriophora", page: 2 })));

  const sort = screen.getByRole("combobox", { name: "Sort media" });
  fireEvent.mouseDown(sort);
  fireEvent.click(await screen.findByText("Title A–Z"));
  await waitFor(() => expect(fetchMediaAssets).toHaveBeenLastCalledWith(expect.objectContaining({ sort: "title_asc", page: 1 })));

  fireEvent.click(screen.getByRole("button", { name: "More filters" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Subject orientation" }), { target: { value: "lateral" } });
  await waitFor(() => expect(fetchMediaAssets).toHaveBeenLastCalledWith(expect.objectContaining({ filters: { subject_orientation: "lateral" }, page: 1 })));
  await screen.findByRole("button", { name: "View Lateral wing" });
  fireEvent.click(screen.getByTitle("2"));
  await waitFor(() => expect(fetchMediaAssets).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 })));

  const calls = fetchMediaAssets.mock.calls.length;
  fireEvent.click(screen.getByRole("radio", { name: "Table" }));
  expect(await screen.findByRole("table")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Lateral wing" })).toBeInTheDocument();
  expect(screen.getByText("Not yet checked")).toBeInTheDocument();
  expect(screen.getByText("Camille Curator")).toBeInTheDocument();
  expect(screen.getByText("Awaiting public approval")).toBeInTheDocument();
  expect(search).toHaveValue("Myriophora");
  expect(screen.getByRole("textbox", { name: "Subject orientation" })).toHaveValue("lateral");
  expect(screen.getByText("Title A–Z", { selector: ".ant-select-selection-item" })).toBeInTheDocument();
  expect(screen.getByTitle("2")).toHaveClass("ant-pagination-item-active");
  expect(fetchMediaAssets).toHaveBeenCalledTimes(calls);

  fireEvent.click(screen.getByRole("button", { name: "Lateral wing" }));
  const dialog = within(await screen.findByRole("dialog"));
  await dialog.findByText("Scientific associations");
  fireEvent.click(dialog.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(screen.getByTitle("2")).toHaveClass("ant-pagination-item-active");
  expect(screen.getByRole("table")).toBeInTheDocument();
  expect(search).toHaveValue("Myriophora");
  expect(fetchMediaAssets).toHaveBeenCalledTimes(calls);

  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  await waitFor(() => expect(fetchMediaAssets).toHaveBeenLastCalledWith(expect.objectContaining({
    filters: {}, q: "Myriophora", sort: "title_asc", page: 1,
  })));
});

test("sends association, availability, and public-use permission selections as unchanged API values", async () => {
  renderManager();
  await screen.findByRole("button", { name: "View Lateral wing" });
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Association type" }));
  fireEvent.click(await screen.findByText("Specimen"));
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "File availability" }));
  fireEvent.click(await screen.findByText("Not yet checked"));
  fireEvent.click(screen.getByRole("button", { name: "More filters" }));
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Public-use permission" }));
  fireEvent.click(await screen.findByText("Public display restricted"));
  await waitFor(() => expect(fetchMediaAssets).toHaveBeenLastCalledWith(expect.objectContaining({
    filters: { association_type: "specimen", availability_status: "unverified", public_use_status: "restricted" }, page: 1,
  })));
});

test("opens and closes the viewer, with all five link types, competing identifications and selectable representations", async () => {
  renderManager();
  fireEvent.click(await screen.findByRole("button", { name: "View Lateral wing" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText("Scientific associations")).toBeInTheDocument();
  expect(fetchMediaAsset).toHaveBeenCalledWith(assetId, { signal: expect.anything() });
  for (const text of [
    "LACM ENT 307233", "Voucher for comparative imaging", "Taxa", "Myriophora", "Q2M4", "Wing length",
    "Anepisternal setae — bare", "Myriophora beta", "Revision C", "Ventral diagnosis", "female", "9,007,199,254,740,993 bytes",
  ]) expect(dialog.getAllByText(text).length).toBeGreaterThan(0);
  const identifications = within(dialog.getByText("Workspace identifications").parentElement).getAllByRole("listitem");
  expect(identifications[0]).toHaveTextContent("Revision A · Myriophora alpha");
  expect(within(identifications[0]).getByText("Myriophora alpha", { selector: "i" })).toBeInTheDocument();
  expect(identifications[1]).toHaveTextContent("Revision B · Myriophora sp. JH-04");
  expect(dialog.getByText("Awaiting public approval")).toBeInTheDocument();
  expect(dialog.getByRole("alert")).toHaveTextContent("Permission to display this asset on Phorid.net has not been established.");
  const state = within(dialog.getByText("Anepisternal setae — bare").closest("li"));
  fireEvent.click(state.getByText("Association details"));
  expect(state.getByText("Parent character ID")).toBeInTheDocument();
  expect(state.getByText("80")).toBeInTheDocument();
  expect(state.getByText("Display order")).toBeInTheDocument();

  expect(dialog.getByRole("img", { name: "Lateral wing" })).toHaveAttribute("src", web.preview_url);
  expect(dialog.getByRole("button", { name: "Enlarge image" })).toBeInTheDocument();
  fireEvent.mouseDown(dialog.getByRole("combobox", { name: "Representation" }));
  fireEvent.click(await screen.findByText("Original · WING-01.TIF"));
  expect(dialog.getByText("Private preview unavailable")).toBeInTheDocument();
  expect(dialog.getByText("originals/WING-01.TIF")).toBeInTheDocument();

  fireEvent.click(dialog.getByText("Technical details"));
  expect(dialog.getByText("id:archive-wing")).toBeInTheDocument();
  fireEvent.click(dialog.getByText("Administration"));
  expect(dialog.getByText(assetId)).toBeInTheDocument();
  expect(dialog.getByText(/"lens": "100 mm"/)).toBeInTheDocument();
  fireEvent.click(dialog.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(screen.getByRole("button", { name: "View Lateral wing" })).toBeInTheDocument();
  expect(fetchMediaAssets).toHaveBeenCalledTimes(1);
});

test("the viewer explains the restricted legacy hosting warning and keeps each file's availability distinct", async () => {
  fetchMediaAsset.mockResolvedValue({ ...detail, public_use_status: "restricted", files: [
    { ...web, id: "51", availability_status: "available", filename: "available.jpg" },
    { ...thumb, id: "52", availability_status: "missing", filename: "missing.jpg" },
    { ...archive, id: "53", availability_status: "unreachable", filename: "offline.tif" },
    { ...archive, id: "54", availability_status: "unverified", filename: "uncatalogued.tif" },
  ] });
  renderManager();
  fireEvent.click(await screen.findByRole("button", { name: "View Lateral wing" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByRole("alert")).toHaveTextContent("Publicly hosted — public display restricted");
  expect(dialog.getByRole("alert")).toHaveTextContent("Access to the hosted file is controlled by the repository.");
  expect(dialog.getByText("Public display restricted")).toBeInTheDocument();
  for (const [name, status] of [["available.jpg", "Available"], ["missing.jpg", "File not found"],
    ["offline.tif", "Repository unavailable"], ["uncatalogued.tif", "Not yet checked"]]) {
    const entry = dialog.getByText(name, { selector: "strong" }).closest("li");
    expect(within(entry).getByText(status)).toBeInTheDocument();
  }
});

test("the drawer keeps full file values, avoids duplicate filenames, and retains expandable details", async () => {
  const filename = `Specimen_${"long_filename_segment_".repeat(10)}.jpg`;
  const path = `media/${filename}`;
  const otherName = "Unmodified original.tif";
  const hash = "a".repeat(64);
  fetchMediaAsset.mockResolvedValue({ ...detail, files: [
    { ...web, filename, original_filename: filename, storage_key: path, sha256: hash },
    { ...archive, filename: "archive copy.tif", original_filename: otherName },
  ] });
  renderManager();
  fireEvent.click(await screen.findByRole("button", { name: "View Lateral wing" }));
  const dialog = within(await screen.findByRole("dialog"));
  const filenameLabel = await dialog.findByText(filename);
  const file = within(filenameLabel.closest("li"));
  expect(file.getAllByText(filename)).toHaveLength(1);
  expect(file.getByText(path)).toBeInTheDocument();
  expect(within(file.getByRole("group", { name: "File metadata" })).getByText("Publicly hosted")).toBeInTheDocument();
  expect(within(file.getByRole("group", { name: "File metadata" })).getByText("Web")).toBeInTheDocument();
  expect(within(file.getByRole("group", { name: "File metadata" })).getByText("Available")).toBeInTheDocument();
  expect(dialog.getByText(otherName)).toBeInTheDocument();
  expect(file.queryByText(hash)).not.toBeInTheDocument();
  fireEvent.click(file.getByText("Technical details"));
  expect(file.getByText(hash)).toBeInTheDocument();
  fireEvent.click(dialog.getByText("Administration"));
  expect(dialog.getByText(detail.uuid)).toBeInTheDocument();
});

test("keeps metadata-only historical assets viewable with concise missing information", async () => {
  fetchMediaAssets.mockResolvedValue(page([otherAsset]));
  fetchMediaAsset.mockResolvedValue({ ...otherAsset, description: null, files: [], specimens: [], taxa: [], characters: [], character_states: [], descriptions: [] });
  renderManager();
  const card = await screen.findByRole("button", { name: "View Historical record" });
  expect(within(card).getByText("No file registered")).toBeInTheDocument();
  fireEvent.click(card);
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByText("Photographer unknown")).toBeInTheDocument();
  expect(dialog.getByText("License not specified")).toBeInTheDocument();
  expect(dialog.getByText("No links recorded for")).toBeInTheDocument();
  for (const label of ["Specimens", "Taxa", "Characters", "Character states", "Species descriptions"]) {
    expect(dialog.getByText(label)).toBeInTheDocument();
  }
  expect(dialog.queryByText("Rights holder")).not.toBeInTheDocument();
});

test("distinguishes an empty library from a search without results", async () => {
  fetchMediaAssets.mockResolvedValue(page([]));
  renderManager();
  expect(await screen.findByText("The media library is empty")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "Search media" }), { target: { value: "no such specimen" } });
  expect(await screen.findByText("No matching media")).toBeInTheDocument();
});

test.each([[401, "Sign-in required"], [403, "Admin access required"]])("renders an authorization error for HTTP %s", async (status, message) => {
  fetchMediaAssets.mockRejectedValue(Object.assign(new Error("Unable to authorize request"), { status }));
  renderManager();
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  expect(screen.queryByText("The media library is empty")).not.toBeInTheDocument();
});

test("retries browse failures and reports an unavailable asset from the table viewer", async () => {
  fetchMediaAssets.mockRejectedValueOnce(new Error("Database unavailable"));
  fetchMediaAsset.mockRejectedValue(Object.assign(new Error("Media asset not found"), { status: 404 }));
  renderManager();
  expect(await screen.findByRole("alert")).toHaveTextContent("Database unavailable");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByRole("button", { name: "View Lateral wing" });
  fireEvent.click(screen.getByRole("radio", { name: "Table" }));
  fireEvent.click(await screen.findByRole("button", { name: "Lateral wing" }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(await dialog.findByRole("alert")).toHaveTextContent("Asset detail unavailable");
  expect(dialog.getByRole("alert")).toHaveTextContent("Media asset not found");
});
