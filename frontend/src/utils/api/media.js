import { auth } from "../../firebase";
import { apiUrl } from "./config";

const requestError = (message, status) => Object.assign(new Error(message), { status });
const sessionError = () => requestError("Your session could not be verified. Please sign in again.", 401);

async function mediaRequest(path, { signal, method = "GET", body } = {}) {
  const user = auth.currentUser;
  if (!user) throw requestError("You must be signed in to view media.", 401);

  let token;
  try {
    token = await user.getIdToken();
  } catch {
    throw sessionError();
  }

  let response;
  try {
    response = await fetch(apiUrl(`/api/media${path}`), {
      headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      signal,
      ...(method !== "GET" ? { method } : {}),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("Could not reach the media API. Please try again.");
  }

  if (response.status === 401) throw sessionError();
  if (response.status === 403) throw requestError("Admin access is required to view the media library.", 403);
  if (response.status === 204) return null;

  const data = await response.json().catch((error) => {
    if (error.name === "AbortError") throw error;
    return null;
  });
  if (!response.ok) {
    throw requestError(typeof data?.error === "string" ? data.error : "Could not load media. Please try again.", response.status);
  }
  return data;
}

export async function fetchMediaAssets({ q, filters = {}, page, limit, sort, signal } = {}) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries({ q, ...filters, page, limit, sort })) {
    if (value != null && value !== "") query.set(name, value);
  }
  const params = query.toString();
  const data = await mediaRequest(`/assets${params ? `?${params}` : ""}`, { signal });
  if (!Array.isArray(data?.assets) || !Number.isSafeInteger(data.pagination?.total)) {
    throw new Error("The media API returned an unexpected browse response.");
  }
  return data;
}

const assetPath = (assetId) => `/assets/${encodeURIComponent(assetId)}`;

async function requestAsset(path, options) {
  const data = await mediaRequest(path, options);
  if (typeof data?.id !== "string" || !Array.isArray(data.files)) {
    throw new Error("The media API returned an unexpected asset response.");
  }
  return data;
}

export const fetchMediaAsset = (assetId, options) => requestAsset(assetPath(assetId), options);
export const createMediaAsset = (body, options) => requestAsset("/assets", { ...options, method: "POST", body });
export const updateMediaAsset = (assetId, body, options) => requestAsset(assetPath(assetId), { ...options, method: "PATCH", body });
export const deleteMediaAsset = (assetId, options) => mediaRequest(assetPath(assetId), { ...options, method: "DELETE" });
