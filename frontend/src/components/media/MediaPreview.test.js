import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import MediaPreview from "./MediaPreview";

const file = (values) => ({
  id: "1", file_role: "original", repository_key: "hosting_public", mime_type: "image/jpeg",
  availability_status: "unverified", preview_url: "https://media.example.test/view.jpg", ...values,
});

test("prefers the thumbnail supplied by the API, fails over to web and original, then shows the broken preview placeholder", () => {
  const files = [
    file({ id: "1", preview_url: "https://media.example.test/full.jpg" }),
    file({ id: "2", file_role: "web", preview_url: "https://media.example.test/web.jpg" }),
    file({ id: "3", file_role: "thumbnail", preview_url: "https://media.example.test/thumb.jpg" }),
  ];
  render(<MediaPreview title="Wing" files={files} mediaType="StillImage" />);
  const image = () => screen.getByRole("img", { name: "Wing" });
  expect(image()).toHaveAttribute("src", files[2].preview_url);
  expect(image()).toHaveAttribute("loading", "lazy");
  fireEvent.error(image());
  expect(image()).toHaveAttribute("src", files[1].preview_url);
  fireEvent.error(image());
  expect(image()).toHaveAttribute("src", files[0].preview_url);
  fireEvent.error(image());
  expect(screen.getByText("Preview unavailable")).toBeInTheDocument();
});

test.each([
  [[], "No file registered"],
  [[file({ repository_key: "dropbox_archive", preview_url: null })], "Private preview unavailable"],
  [[file({ availability_status: "missing" })], "File not found"],
  [[file({ availability_status: "unreachable" })], "Repository unavailable"],
  [[file({ mime_type: "image/tiff" })], "Preview unsupported"],
  [[file({ preview_url: null })], "Preview unavailable"],
])("shows distinct unavailable preview messages for %j", (files, message) => {
  render(<MediaPreview title="Wing" files={files} mediaType="StillImage" />);
  expect(screen.getByText(message)).toBeInTheDocument();
  expect(screen.queryByRole("img", { name: "Wing" })).not.toBeInTheDocument();
});

test("skips a missing thumbnail and unavailable private original when an available web copy can be previewed", () => {
  render(<MediaPreview title="Wing" mediaType="StillImage" files={[
    file({ id: "1", file_role: "thumbnail", availability_status: "missing", preview_url: "https://media.example.test/lost.jpg" }),
    file({ id: "2", file_role: "web", availability_status: "available" }),
    file({ id: "3", repository_key: "dropbox_archive", availability_status: "unverified", preview_url: null }),
  ]} />);
  expect(screen.getByRole("img", { name: "Wing" })).toHaveAttribute("src", "https://media.example.test/view.jpg");
  expect(screen.queryByText("Available")).not.toBeInTheDocument();
});

test("uses legacy resolved JPEG URLs without requiring a MIME field", () => {
  render(<MediaPreview title="Legacy wing" files={[file({ mime_type: null })]} mediaType="StillImage" />);
  expect(screen.getByRole("img", { name: "Legacy wing" })).toHaveAttribute("src", "https://media.example.test/view.jpg");
});
