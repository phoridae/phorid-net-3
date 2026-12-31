import { auth } from "../../firebase";
import { apiUrl } from "./config";
import { createMediaAsset, deleteMediaAsset, fetchMediaAsset, fetchMediaAssets, updateMediaAsset } from "./media";

jest.mock("../../firebase", () => ({ auth: { currentUser: null } }));

const originalFetch = global.fetch;
const assetId = "9007199254740993";

beforeEach(() => {
  global.fetch = jest.fn();
  auth.currentUser = { getIdToken: jest.fn().mockResolvedValue("firebase-token") };
});
afterAll(() => { global.fetch = originalFetch; });

test("uses the configured API with a Firebase bearer token and browses without a search term", async () => {
  const data = { assets: [{ id: assetId }], pagination: { total: 1 } };
  fetch.mockResolvedValue({ ok: true, json: async () => data });
  const { signal } = new AbortController();

  await expect(fetchMediaAssets({ page: 1, limit: 25, signal })).resolves.toEqual(data);
  expect(auth.currentUser.getIdToken).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(apiUrl("/api/media/assets?page=1&limit=25"), {
    headers: { Authorization: "Bearer firebase-token" }, signal,
  });
});

test("encodes backend search, filters, sorting and exact asset IDs", async () => {
  const detail = { id: assetId, files: [] };
  fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ assets: [], pagination: { total: 0 } }) });
  fetch.mockResolvedValueOnce({ ok: true, json: async () => detail });
  await fetchMediaAssets({
    q: "LACM 12 & wing", filters: { association_type: "specimen", specimen_reference_id: assetId, media_subtype: "" },
    page: 2, limit: 50, sort: "title_asc",
  });
  const url = new URL(fetch.mock.calls[0][0]);
  expect(url.pathname).toEqual("/api/media/assets");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    q: "LACM 12 & wing", association_type: "specimen", specimen_reference_id: assetId,
    page: "2", limit: "50", sort: "title_asc",
  });
  await expect(fetchMediaAsset(assetId)).resolves.toEqual(detail);
  expect(fetch).toHaveBeenLastCalledWith(apiUrl(`/api/media/assets/${assetId}`), expect.any(Object));
});

test.each([
  [401, "Your session could not be verified"],
  [403, "Admin access is required"],
  [404, "Media asset not found"],
  [500, "Media asset not found"],
])("reports HTTP %s with a usable error status", async (status, message) => {
  fetch.mockResolvedValue({ ok: false, status, json: async () => ({ error: "Media asset not found" }) });
  await expect(fetchMediaAsset(assetId)).rejects.toMatchObject({ status, message: expect.stringContaining(message) });
});

test("handles missing credentials, network failures, and cancellation", async () => {
  const user = auth.currentUser;
  auth.currentUser = null;
  await expect(fetchMediaAssets()).rejects.toMatchObject({ status: 401 });
  expect(fetch).not.toHaveBeenCalled();
  auth.currentUser = user;
  fetch.mockRejectedValueOnce(new TypeError("Network failure"));
  await expect(fetchMediaAssets()).rejects.toThrow("Could not reach the media API");
  const aborted = new DOMException("Aborted", "AbortError");
  fetch.mockRejectedValueOnce(aborted);
  await expect(fetchMediaAssets()).rejects.toBe(aborted);
});

test("authenticates metadata registration, partial PATCH and DELETE with the exact string asset ID", async () => {
  const asset = { id: assetId, title: "Wing", files: [] };
  const response = { ok: true, json: async () => asset };
  const { signal } = new AbortController();
  fetch.mockResolvedValueOnce(response).mockResolvedValueOnce(response).mockResolvedValueOnce({ status: 204, ok: true });
  await expect(createMediaAsset({ title: asset.title }, { signal })).resolves.toEqual(asset);
  await expect(updateMediaAsset(assetId, { creator: null }, { signal })).resolves.toEqual(asset);
  await expect(deleteMediaAsset(assetId, { signal })).resolves.toBeNull();
  const headers = { Authorization: "Bearer firebase-token", "Content-Type": "application/json" };
  expect(fetch).toHaveBeenNthCalledWith(1, apiUrl("/api/media/assets"), {
    method: "POST", headers, signal, body: '{"title":"Wing"}',
  });
  expect(fetch).toHaveBeenNthCalledWith(2, apiUrl(`/api/media/assets/${assetId}`), {
    method: "PATCH", headers, signal, body: '{"creator":null}',
  });
  expect(fetch).toHaveBeenNthCalledWith(3, apiUrl(`/api/media/assets/${assetId}`), {
    method: "DELETE", headers: { Authorization: "Bearer firebase-token" }, signal,
  });
});

test("preserves the server's deletion conflict status and message", async () => {
  fetch.mockResolvedValue({ status: 409, ok: false, json: async () => ({ error: "Asset still referenced" }) });
  await expect(deleteMediaAsset(assetId)).rejects.toMatchObject({ status: 409, message: "Asset still referenced" });
});
