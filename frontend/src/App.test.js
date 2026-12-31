import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import App from "./App";
import { useAuth } from "./auth/AuthContext";
import { fetchMediaAssets } from "./utils/api/media";
import { fetchTaxonomyWorkspaces } from "./utils/api/taxonomy";

jest.mock("./auth/AuthContext", () => ({ AuthProvider: ({ children }) => children, useAuth: jest.fn() }));
jest.mock("./firebase", () => ({ auth: {} }));
jest.mock("firebase/auth", () => ({ signInWithEmailAndPassword: jest.fn(), sendPasswordResetEmail: jest.fn() }));
jest.mock("./utils/api/media", () => ({ fetchMediaAssets: jest.fn() }));
jest.mock("./utils/api/taxonomy", () => ({ fetchTaxonomyWorkspaces: jest.fn() }));
jest.mock("./pages/PhotoGallery", () => () => null);

beforeEach(() => {
  window.matchMedia = jest.fn().mockImplementation((media) => ({
    media, matches: false, addListener: jest.fn(), removeListener: jest.fn(),
    addEventListener: jest.fn(), removeEventListener: jest.fn(),
  }));
  useAuth.mockReturnValue({ user: { uid: "editor" }, authLoading: false });
  fetchMediaAssets.mockReset().mockResolvedValue({ assets: [], pagination: { page: 1, limit: 25, total: 0, total_pages: 0 } });
  fetchTaxonomyWorkspaces.mockReset().mockResolvedValue([]);
  sessionStorage.clear();
});
afterEach(() => { window.history.replaceState({}, "", "/"); });

test("the Admin Dashboard opens the global Media Manager and preserves the Workbench selection", async () => {
  window.history.replaceState({}, "", "/admin");
  sessionStorage.setItem("taxonomy-workspace:editor", "9007199254740993");
  render(<App />);

  expect(screen.getByRole("heading", { name: "Phorid Admin Tools" })).toBeInTheDocument();
  expect(screen.getByText("Taxonomy Workbench")).toBeInTheDocument();
  const link = screen.getByRole("link", { name: "Media Manager" });
  expect(link).toHaveAttribute("href", "/admin/media");
  fireEvent.click(link);

  expect(await screen.findByRole("heading", { name: "Media Manager" })).toBeInTheDocument();
  expect(await screen.findByText("The media library is empty")).toBeInTheDocument();
  expect(window.location.pathname).toEqual("/admin/media");
  expect(fetchTaxonomyWorkspaces).not.toHaveBeenCalled();
  expect(sessionStorage.getItem("taxonomy-workspace:editor")).toEqual("9007199254740993");
});

test("the Workbench dashboard entry still loads the workspace workflow", async () => {
  window.history.replaceState({}, "", "/admin");
  render(<App />);

  fireEvent.click(screen.getByText("Taxonomy Workbench"));
  expect(await screen.findByRole("heading", { name: "No workspaces yet" })).toBeInTheDocument();
  expect(window.location.pathname).toEqual("/admin/taxonomy/species");
  expect(fetchTaxonomyWorkspaces).toHaveBeenCalledTimes(1);
  expect(fetchMediaAssets).not.toHaveBeenCalled();
});

test("opening Media Manager directly waits for auth restoration and redirects only a signed-out user", async () => {
  window.history.replaceState({}, "", "/admin/media");
  useAuth.mockReturnValue({ user: null, authLoading: true });
  const { rerender } = render(<App />);
  expect(screen.getByText("Checking your session…")).toBeInTheDocument();
  expect(window.location.pathname).toEqual("/admin/media");
  expect(fetchMediaAssets).not.toHaveBeenCalled();

  useAuth.mockReturnValue({ user: { uid: "editor" }, authLoading: false });
  rerender(<App />);
  expect(await screen.findByText("The media library is empty")).toBeInTheDocument();
  expect(fetchMediaAssets).toHaveBeenCalledTimes(1);

  useAuth.mockReturnValue({ user: null, authLoading: false });
  rerender(<App />);
  expect(await screen.findByRole("heading", { name: "Phorid.net Admin Sign In" })).toBeInTheDocument();
});
