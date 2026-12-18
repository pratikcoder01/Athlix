const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  vm = require("node:vm"),
  ts = require("typescript"),
  path = require("node:path");
const filename = path.resolve(__dirname, "../src/lib/cvAvailability.ts"),
  code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
function moduleFor(fetch) {
  const realm = vm.createContext({ exports: {}, fetch });
  vm.runInContext(code, realm, { filename });
  return realm.exports;
}
test("only an authenticated, explicit true capability enables server analysis", async () => {
  let sent;
  const api = moduleFor(async (url, init) => {
    sent = { url, init };
    return Response.json({ configured: true });
  });
  assert.equal(
    await api.getVideoServiceAvailability(
      "https://api.example.test/api/cv",
      "fixture-token",
      new AbortController().signal,
    ),
    true,
  );
  assert.equal(sent.url, "https://api.example.test/api/cv/availability");
  assert.equal(sent.init.headers.Authorization, "Bearer fixture-token");
  assert.equal(sent.init.cache, "no-store");
});
test("missing configuration, old APIs, malformed replies and failures leave local processing available", async () => {
  for (const fetch of [
    async () => Response.json({ configured: false }),
    async () => Response.json({ configured: "true" }),
    async () => Response.json({}),
    async () => new Response("old API", { status: 404 }),
    async () => new Response("down", { status: 503 }),
    async () => new Response("HTML", { status: 200 }),
    async () => {
      throw Error("offline");
    },
  ])
    assert.equal(
      await moduleFor(fetch).getVideoServiceAvailability(
        "https://api.example.test/api/cv",
        "fixture-token",
        new AbortController().signal,
      ),
      false,
    );
});
