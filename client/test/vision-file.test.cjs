const assert = require("node:assert/strict"),
  test = require("node:test"),
  fs = require("node:fs"),
  ts = require("typescript");
require.extensions[".ts"] = (module, filename) =>
  module._compile(
    ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText,
    filename,
  );
const {
  VideoFileAnalyzer,
  validateFile,
  validateMetadata,
  frameAt,
  FILE_LIMITS,
} = require("../src/lib/vision/file.ts");
class Video extends EventTarget {
  duration = 0.3;
  videoWidth = 640;
  videoHeight = 480;
  readyState = 4;
  error = null;
  paused = false;
  time = 0;
  get currentTime() {
    return this.time;
  }
  set currentTime(t) {
    this.time = t;
    queueMicrotask(() => this.dispatchEvent(new Event("seeked")));
  }
  pause() {
    this.paused = true;
  }
}
function runtime() {
  const calls = [];
  return {
    calls,
    closed: 0,
    delegate: "CPU test boundary",
    init: async () => {},
    async infer(video, timestamp) {
      calls.push({ timestamp, time: video.currentTime, paused: video.paused });
      return { timestamp, latency: 12, landmarks: [] };
    },
    close() {
      this.closed++;
    },
  };
}
test("selected-file policy rejects mismatched types and oversized/empty files", () => {
  validateFile({ name: "kata.webm", type: "video/webm", size: 100 });
  validateFile({ name: "kata.mp4", type: "", size: FILE_LIMITS.bytes });
  for (const file of [
    { name: "x.mp4", type: "video/mp4", size: 0 },
    { name: "x.mp4", type: "video/mp4", size: FILE_LIMITS.bytes + 1 },
    { name: "x.avi", type: "video/avi", size: 1 },
    { name: "x.mp4", type: "text/html", size: 1 },
      { name: "x.constructor", type: "", size: 1 },
      { name: "x.__proto__", type: "", size: 1 },
  ])
    assert.throws(() => validateFile(file));
});
test("metadata is bounded before starting a model; portrait 1080p is supported", () => {
  assert.equal(validateMetadata(60, 1080, 1920).samples, 600);
  assert.equal(validateMetadata(0.01, 640, 480).samples, 1);
  for (const args of [
    [NaN, 640, 480],
    [Infinity, 640, 480],
    [0, 640, 480],
    [61, 640, 480],
    [10, 3840, 2160],
    [10, 1920, 1920],
    [10, 0, 480],
  ])
    assert.throws(() => validateMetadata(...args));
});
test("sequential real media timestamps, bounded reports and empty observations stay honest", async () => {
  const video = new Video(),
    model = runtime(),
    fractions = [];
  const result = await new VideoFileAnalyzer(video, () => model).analyze((p) =>
    fractions.push(p),
  );
  assert.deepEqual(
    model.calls.map((c) => c.timestamp),
    [0, 100, 200],
  );
  assert.deepEqual(
    model.calls.map((c) => Math.round(c.time * 1000)),
    [0, 100, 200],
  );
  assert.ok(model.calls.every((c) => c.paused));
  assert.equal(result.report.sampleCount, 3);
  assert.equal(result.report.observedSamples, 0);
  assert.equal(result.report.trackingCoverage, 0);
  assert.equal(result.report.practiceScore, null);
  assert.equal(result.report.meanInferenceMs, 12);
  assert.deepEqual(result.report.events, []);
  assert.equal(model.closed, 1);
  assert.equal(fractions.at(-1), 1);
  assert.equal("frames" in result.report, false);
  assert.equal(JSON.stringify(result.report).includes('"points"'), false);
});
test("cancelling an in-flight inference prevents late results and stops the model", async () => {
  const video = new Video(),
    model = runtime();
  let resolve,
    called = false;
  model.infer = () => {
    called = true;
    return new Promise((r) => {
      resolve = r;
    });
  };
  const analyzer = new VideoFileAnalyzer(video, () => model),
    job = analyzer.analyze(() => {});
  while (!called) await new Promise((r) => setImmediate(r));
  analyzer.stop();
  resolve({ timestamp: 0, latency: 10, landmarks: [] });
  await assert.rejects(job, { name: "AbortError" });
  assert.equal(model.closed, 1);
  assert.equal(video.paused, true);
});
test("invalid metadata never downloads or initializes the pose model", async () => {
  const video = new Video();
  video.duration = 61;
  let created = 0;
  await assert.rejects(
    new VideoFileAnalyzer(video, () => {
      created++;
      return runtime();
    }).analyze(() => {}),
    /60 seconds/,
  );
  assert.equal(created, 0);
});
test("sample lookup neither bridges gaps nor displays a pose outside the observed interval", () => {
  const frames = [
    { timestampMs: 0 },
    { timestampMs: 100 },
    { timestampMs: 200 },
  ];
  assert.equal(frameAt(frames, 0.07), frames[1]);
  assert.equal(frameAt(frames, 0.2), frames[2]);
  assert.equal(frameAt(frames, 0.5), null);
  assert.equal(frameAt(frames, -1), null);
  assert.equal(frameAt([], 0), null);
});
