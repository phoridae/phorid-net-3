export const associationLabels = {
  specimen: ["Specimen", "Specimens"],
  taxon: ["Taxon", "Taxa"],
  character: ["Character", "Characters"],
  character_state: ["Character state", "Character states"],
  description: ["Description", "Descriptions"],
};

export const availabilityLabels = {
  unverified: "Not yet checked",
  available: "Available",
  missing: "File not found",
  unreachable: "Repository unavailable",
};

export const publicUseLabels = {
  pending: "Awaiting public approval",
  approved: "Public display approved",
  restricted: "Public display restricted",
};

export const repositoryLabels = {
  hosting_public: "Publicly hosted",
  dropbox_archive: "Private archive",
  external_url: "Externally hosted",
};

export const noFileLabel = "No file registered";

export const hostingWarnings = {
  pending: {
    message: "Publicly hosted — public-use permission not reviewed",
    description: "The registered location is in a public repository. Permission to display this asset on Phorid.net has not been established. The file may be accessible through its hosting URL.",
  },
  restricted: {
    message: "Publicly hosted — public display restricted",
    description: "The registered location is in a public repository and the file may be accessible through its hosting URL. Public display on Phorid.net is restricted. Access to the hosted file is controlled by the repository.",
  },
};

export function publicHostingWarning(status, files) {
  return files?.some((file) => file.repository_key === "hosting_public") ? hostingWarnings[status] : undefined;
}

export const fileRoleLabels = { original: "Original", web: "Web", thumbnail: "Thumbnail", other: "Other" };

export function displayText(value) {
  return typeof value === "string" ? value.trim() : value;
}

export function httpUrl(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

export function associationSummary(counts = {}) {
  const related = Object.entries(associationLabels).flatMap(([key, [one, many]]) => {
    const count = counts[key] || 0;
    return count ? [`${count} ${(count === 1 ? one : many).toLowerCase()}`] : [];
  });
  return related.length ? related.join(" · ") : "No scientific associations";
}

export function specimenLabel(row) {
  return displayText(row.voucher_identity)
    || [row.institution_code, row.collection_code, row.catalog_number].map(displayText).filter(Boolean).join(" ")
    || displayText(row.specimen_label);
}

export function fileLabel(file) {
  return displayText(file.filename) || displayText(file.original_filename) || `File #${file.id}`;
}
