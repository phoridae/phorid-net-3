function httpUrl(value) {
  if (typeof value !== "string" || !/^https?:\/\/[^/?#]+/i.test(value) ||
      /[\s\\\u0000-\u001f\u007f]/u.test(value) || /^https?:\/\/[^/?#]*@/i.test(value)) return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function safeSegment(segment, first) {
  // Inspect nested percent escapes without changing the registered spelling.
  // Only ASCII escapes can turn into path separators, dots or control bytes.
  let value = segment;
  for (;;) {
    if (!value.trim() || value === "." || value === ".." ||
        /[\/\\\u0000-\u001f\u007f]/u.test(value) || (first && /^[a-z][a-z0-9+.\-]*:/i.test(value))) return false;
    const decoded = value.replace(/%([0-7][\da-f])/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    if (decoded === value) return true;
    value = decoded;
  }
}

function relativePath(value) {
  if (typeof value !== "string" || /\p{Surrogate}/u.test(value)) return false;
  return value.split("/").every((segment, index) => safeSegment(segment, index === 0));
}

const repositories = Object.freeze({
  hosting_public: {
    locationIsValid: relativePath,
    invalidLocation: "hosting_public storage_key must be a safe relative path",
    previewUrl(key, env) {
      const base = httpUrl(env.MEDIA_PUBLIC_BASE_URL);
      if (!base || /[?#]/.test(base.href)) return null;
      const path = key.split("/").map(encodeURIComponent).join("/");
      return new URL(path, base.href.replace(/\/?$/, "/")).href;
    },
  },
  dropbox_archive: {
    locationIsValid: relativePath,
    invalidLocation: "dropbox_archive storage_key must be a safe repository-relative path",
    caseInsensitive: true,
  },
  external_url: {
    locationIsValid: (value) => Boolean(httpUrl(value)),
    invalidLocation: "external_url storage_key must be a complete HTTP or HTTPS URL without credentials",
    previewUrl: (key) => key,
  },
});

function resolveMediaUrl(repositoryKey, storageKey, env = process.env) {
  const repository = Object.hasOwn(repositories, repositoryKey) && repositories[repositoryKey];
  if (!repository?.previewUrl || !repository.locationIsValid(storageKey)) return null;
  return repository.previewUrl(storageKey, env);
}

module.exports = { repositories, resolveMediaUrl };
