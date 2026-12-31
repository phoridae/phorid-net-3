import React, { useState } from "react";
import { Button, Image } from "antd";
import { FiImage } from "react-icons/fi";
import { availabilityLabels, httpUrl, noFileLabel } from "./mediaPresentation";
import "./media.css";

const imageFormats = new Set(["avif", "bmp", "gif", "ico", "jpeg", "jpg", "png", "svg", "svg+xml", "webp", "x-icon", "vnd.microsoft.icon"]);
const listOrder = { thumbnail: 0, web: 1, original: 2, other: 3 };
const detailOrder = { web: 0, original: 1, thumbnail: 2, other: 3 };

function isBrowserImage(file, url, mediaType) {
  const mime = file.mime_type?.split(";")[0].trim().toLowerCase();
  if (mime && mime !== "application/octet-stream") {
    return mime.startsWith("image/") && imageFormats.has(mime.slice(6));
  }
  const suffix = url.pathname.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  return suffix ? imageFormats.has(suffix) : mediaType?.toLowerCase() === "stillimage";
}

function previewOptions(files, mediaType, enlarge, fileCount) {
  if (!files?.length) {
    return { message: fileCount ? "Preview unavailable" : noFileLabel };
  }

  const reachable = files.filter((file) => !["missing", "unreachable"].includes(file.availability_status));
  if (!reachable.length) {
    return {
      message: files.some((file) => file.availability_status === "missing")
        ? availabilityLabels.missing : availabilityLabels.unreachable,
    };
  }

  const withUrls = reachable.flatMap((file) => {
    const url = file.repository_key !== "dropbox_archive" && httpUrl(file.preview_url);
    return url ? [{ file, url }] : [];
  });
  const order = enlarge ? detailOrder : listOrder;
  const ordered = withUrls
    .filter(({ file, url }) => isBrowserImage(file, url, mediaType))
    .sort((left, right) => (order[left.file.file_role] ?? 4) - (order[right.file.file_role] ?? 4));
  if (ordered.length) return { urls: [...new Set(ordered.map(({ file }) => file.preview_url))] };
  if (withUrls.length) return { message: "Preview unsupported" };
  if (reachable.every((file) => file.repository_key === "dropbox_archive")) {
    return { message: "Private preview unavailable" };
  }
  return { message: "Preview unavailable" };
}

function PreviewPlaceholder({ message }) {
  return <span className="media-preview-placeholder"><FiImage aria-hidden="true" /><span>{message}</span></span>;
}

function PreviewImage({ urls, title, enlarge }) {
  const [attempt, setAttempt] = useState(0);
  const [zoom, setZoom] = useState(false);
  const src = urls[attempt];
  if (!src) return <PreviewPlaceholder message="Preview unavailable" />;

  const imageProps = {
    src, decoding: "async",
    onError: () => { setZoom(false); setAttempt(attempt + 1); },
  };
  if (!enlarge) return <img key={src} {...imageProps} alt={title} loading="lazy" />;

  return (
    <>
      <Image key={src} {...imageProps} alt={title} preview={{ visible: zoom, onVisibleChange: setZoom }} />
      <Button className="media-enlarge-button" size="small" onClick={() => setZoom(true)}>Enlarge image</Button>
    </>
  );
}

export default function MediaPreview({ files, fileCount, mediaType, title, enlarge = false, compact = false }) {
  const { urls, message } = previewOptions(files, mediaType, enlarge, fileCount);
  const className = `media-preview${enlarge ? " media-preview-large" : ""}${compact ? " media-preview-compact" : ""}`;
  const Frame = enlarge ? "div" : "span";
  return (
    <Frame className={className}>
      {urls
        ? <PreviewImage key={JSON.stringify(urls)} urls={urls} title={title} enlarge={enlarge} />
        : <PreviewPlaceholder message={message} />}
    </Frame>
  );
}
