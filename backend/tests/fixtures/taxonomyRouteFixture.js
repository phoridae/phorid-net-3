const { spawn } = require("node:child_process");
const path = require("node:path");
const readline = require("node:readline");

function createTaxonomyFixture() {
  // Route tests use the authoritative DDL in an in-memory SQLite worker.
  const worker = spawn("python3", [path.join(__dirname, "taxonomy_sqlite.py")], { stdio: ["pipe", "pipe", "inherit"] });
  const pending = [];
  readline.createInterface({ input: worker.stdout }).on("line", (line) => {
    const response = JSON.parse(line);
    const { resolve, reject } = pending.shift();
    if (response.error) reject(Object.assign(new Error(response.error), { code: response.code }));
    else resolve(response.result);
  });
  function rejectPending(error) {
    for (const waiter of pending.splice(0)) waiter.reject(error);
  }
  worker.on("error", rejectPending);
  worker.on("exit", () => rejectPending(new Error("SQL fixture exited")));

  function call(action, sql, params) {
    return new Promise((resolve, reject) => {
      pending.push({ resolve, reject });
      worker.stdin.write(`${JSON.stringify({ action, sql, params })}\n`);
    });
  }
  const query = (sql, params) => call("query", sql, params);
  const connections = { acquired: 0, released: 0 };
  const db = {
    beginTransaction: () => call("begin"),
    commit: () => call("commit"),
    rollback: () => call("rollback"),
    release: () => connections.released++,
    query: async (sql, params = []) => [await query(sql, params)],
  };
  require.cache[require.resolve("../../dbTaxonomy")] = { exports: {
    query: (...args) => db.query(...args), getConnection: async () => { connections.acquired++; return db; },
  } };
  require.cache[require.resolve("../../dbGbif")] = { exports: { query: (...args) => db.query(...args) } };
  require.cache[require.resolve("../../services/firebaseAdmin")] = { exports: {
    auth: () => ({ verifyIdToken: async (token) => {
      if (token === "invalid") throw new Error("Invalid fixture token");
      return { uid: token === "other-admin" ? "taxonomist-b" : "editor", admin: ["admin", "other-admin"].includes(token) };
    } }),
  } };

  const router = require("../../routes/taxonomyEditing");
  function request(method, url, body, token = "admin", target = router) {
    return new Promise((resolve) => {
      const req = { method, url, body, query: Object.fromEntries(new URL(url, "http://local").searchParams), headers: token ? { authorization: `Bearer ${token}` } : {} };
      const res = {
        statusCode: 200,
        status(code) { this.statusCode = code; return this; },
        json(value) { resolve({ status: this.statusCode, body: value }); },
        end() { resolve({ status: this.statusCode }); },
      };
      target.handle(req, res, (error) => resolve({ status: error ? 500 : 404, error }));
    });
  }
  return { db, connections, request, query, reset: (seed = true) => call(seed ? "reset" : "reset_empty"), close: () => worker.stdin.end() };
}

// The React lifecycle test uses IPC so it can exercise the actual routes without a listening socket.
if (require.main === module) {
  const fixture = createTaxonomyFixture();
  const readRouter = require("../../routes/taxonomy");
  const keyRouter = require("../../routes/keys");
  const ready = fixture.reset().then(() =>
    fixture.query("INSERT INTO key_descriptions (key_id, description_id) VALUES (1, 1)"));
  process.on("disconnect", fixture.close);
  process.on("message", async ({ id, method, url, body, token }) => {
    try {
      await ready;
      const keyPath = /^\/keys(?=\/|\?|$)/.test(url) ? url.slice("/keys".length) : null;
      let response = keyPath == null
        ? await fixture.request(method, url, body, token)
        : await fixture.request(method, keyPath.startsWith("/") ? keyPath : `/${keyPath}`, body, token, keyRouter);
      if (keyPath == null && response.status === 404 && response.body === undefined) {
        response = await fixture.request(method, url, body, token, readRouter);
      }
      process.send({ id, status: response.status, body: response.body, error: response.error?.message });
    } catch (error) {
      process.send({ id, status: 500, error: error.message });
    }
  });
}

module.exports = { createTaxonomyFixture };
