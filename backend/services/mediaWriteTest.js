const { randomUUID } = require("node:crypto");
const { open, readFile, stat, unlink } = require("node:fs/promises");
const path = require("node:path");

const testContent = "Phorid.net media write test\n";

async function runMediaWriteTest(env = process.env) {
  if (env.MEDIA_WRITE_TEST !== "true") return;

  const directory = env.MEDIA_PUBLIC_DIRECTORY;
  const publicBaseUrl = env.MEDIA_PUBLIC_BASE_URL;
  const location = { directory, publicBaseUrl };

  try {
    if (!directory) throw new Error("MEDIA_PUBLIC_DIRECTORY is required");
    if (!(await stat(directory)).isDirectory()) {
      throw new Error("MEDIA_PUBLIC_DIRECTORY is not a directory");
    }

    const testPath = path.join(directory, `.media-write-test-${randomUUID()}.txt`);
    const file = await open(testPath, "wx");
    try {
      try {
        await file.writeFile(testContent, "utf8");
      } finally {
        await file.close();
      }
      if (await readFile(testPath, "utf8") !== testContent) {
        throw new Error("Temporary file contents did not match");
      }
    } finally {
      await unlink(testPath);
    }

    console.log("[media-write-test] Write, read, and cleanup succeeded", location);
  } catch (error) {
    console.error("[media-write-test] Failed", error.message, location);
  }
}

module.exports = { runMediaWriteTest };
