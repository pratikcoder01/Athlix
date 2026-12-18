// Deterministic SDK boundary for resource/fallback policy only. Real model
// inference is exercised independently by live-kata-e2e.cjs.
const test = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm"),
  crypto = require("node:crypto");
test("persistent slow GPU work switches once to CPU without inventing or reusing frames", async () => {
  let now = 0,
    closed = 0;
  const calls = [],
    messages = [],
    models = [],
    bytes = new Uint8Array([1, 2, 3]);
  const sdk = {
    FilesetResolver: { forVisionTasks: async () => ({}) },
    PoseLandmarker: {
      createFromOptions: async (_files, options) => {
        const delegate = options.baseOptions.delegate;
        calls.push(delegate);
        const model = {
          closed: 0,
          detectForVideo() {
            now += delegate === "GPU" ? 600 : 20;
            return { landmarks: [] };
          },
          close() {
            this.closed++;
          },
        };
        models.push(model);
        return model;
      },
    },
  };
  const realm = {
    self: {
      exports: {},
      postMessage: (data) => messages.push(data),
      close() {},
    },
    performance: { now: () => now },
    crypto: crypto.webcrypto,
    OffscreenCanvas: class {},
    fetch: async () => ({ ok: true, arrayBuffer: async () => bytes.buffer }),
    console: { warn() {} },
    importScripts() {
      realm.self.exports = sdk;
    },
  };
  vm.runInNewContext(
    fs.readFileSync(
      path.join(__dirname, "../public/vision/pose-worker.js"),
      "utf8",
    ),
    realm,
  );
  await realm.self.onmessage({
    data: {
      type: "init",
      modelHash: crypto.createHash("sha256").update(bytes).digest("hex"),
      modelBytes: 3,
    },
  });
  assert.equal(messages[0].type, "ready");
  for (let i = 1; i <= 4; i++)
    await realm.self.onmessage({
      data: {
        type: "frame",
        timestamp: i * 1000,
        image: {
          close() {
            closed++;
          },
        },
      },
    });
  assert.deepEqual(calls, ["GPU", "CPU"]);
  assert.equal(models[0].closed, 1);
  assert.equal(closed, 4);
  const outputs = messages.filter((m) => m.type === "pose");
  assert.equal(outputs.length, 4);
  assert.equal(outputs[0].latency, 600);
  assert.equal(outputs[3].latency, 20);
  assert.match(outputs[3].delegate, /CPU/);
  assert.ok(outputs.every((m) => m.landmarks.length === 0));
  await realm.self.onmessage({ data: { type: "close" } });
  assert.equal(models[1].closed, 1);
});
