const { repositories } = require("./mediaRepositories");

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function integer(value, field, maximum, minimum = 0n) {
  if ((typeof value !== "string" && !Number.isSafeInteger(value)) ||
      !/^(0|[1-9]\d{0,19})$/.test(String(value)) ||
      BigInt(value) < minimum || BigInt(value) > maximum) {
    fail(400, `${field} must be an integer between ${minimum} and ${maximum}. Use a string for large values.`);
  }
  return String(value);
}

const uint64 = 18446744073709551615n;
const id = (value, field) => integer(value, field, uint64, 1n);
const int32 = (value, field) => Number(integer(value, field, 4294967295n));
const nullable = (validate) => (value, field) => value === null ? null : validate(value, field);
const text = (max, nonempty = false) => (value, field) => {
  if (typeof value !== "string" || (nonempty && !value.trim()) ||
      [...value].length > max || Buffer.byteLength(value) > 65535 || /\p{Surrogate}/u.test(value)) {
    fail(400, `${field} must be ${nonempty ? "nonempty " : ""}text of at most ${max} characters`);
  }
  return value;
};
const optionalText = (max) => nullable(text(max));
const choice = (values) => (value, field) => {
  if (!values.includes(value)) fail(400, `${field} must be one of ${values.join(", ")}`);
  return value;
};

function object(value, field) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) fail(400, `${field} must be a JSON object`);
  return value;
}
function array(value, field) {
  if (!Array.isArray(value)) fail(400, `${field} must be an array`);
  return value;
}
function fields(input, validators, required = []) {
  const entries = Object.entries(object(input, "Request"));
  if (!entries.length) fail(400, "Request must contain at least one field");
  const result = Object.fromEntries(entries.map(([field, value]) => {
    if (!Object.hasOwn(validators, field)) fail(400, `Unsupported field: ${field}`);
    return [field, validators[field](value, field)];
  }));
  for (const field of required) if (!Object.hasOwn(result, field)) fail(400, `${field} is required`);
  return result;
}

const assetFields = {
  title: text(255, true),
  description: optionalText(65535),
  media_type: text(64, true),
  media_subtype: optionalText(64),
  subject_part: optionalText(128),
  subject_orientation: optionalText(64),
  subject_sex: optionalText(32),
  date_created: nullable((value, field) => {
    if (typeof value === "string" && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value) return value;
    }
    fail(400, `${field} must be a valid date in YYYY-MM-DD format`);
  }),
  creator: optionalText(255),
  rights_holder: optionalText(255),
  license_uri: optionalText(512),
  rights_statement: optionalText(65535),
  credit_line: optionalText(512),
  source_reference: optionalText(65535),
  source_url: optionalText(2048),
  external_media_id: optionalText(512),
  derived_from_asset_id: nullable(id),
  imaging_method: optionalText(128),
  metadata_json: nullable((value, field) => JSON.stringify(object(value, field))),
};
const publicUseStatus = choice(["pending", "approved", "restricted"]);
const availabilityStatus = choice(["unverified", "available", "missing", "unreachable"]);

const fileFields = {
  repository_key: choice(Object.keys(repositories)),
  storage_key: text(2048, true),
  file_role: choice(["original", "web", "thumbnail", "other"]),
  filename: optionalText(512),
  original_filename: optionalText(512),
  external_file_id: optionalText(512),
  external_revision: optionalText(255),
  mime_type: optionalText(128),
  width_px: nullable(int32),
  height_px: nullable(int32),
  size_bytes: nullable((value, field) => integer(value, field, uint64)),
  sha256: nullable((value, field) => {
    if (typeof value !== "string" || !/^[a-f\d]{64}$/i.test(value)) fail(400, `${field} must contain 64 hexadecimal digits`);
    return value.toLowerCase();
  }),
};

const contextFields = { caption: optionalText(65535), display_order: int32 };
const taxonFields = {
  ...contextFields,
  scientific_name: text(255, true),
  taxon_rank: text(32, true),
  gbif_taxon_key: nullable(id),
  col_xr_key: nullable(text(128, true)),
  species_id: nullable(id),
  notes: optionalText(65535),
};

module.exports = {
  array, assetFields, availabilityStatus, choice, contextFields, fail, fields, fileFields,
  id, integer, publicUseStatus, taxonFields, text,
};
