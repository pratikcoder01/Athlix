// Synthetic numeric software fixtures only; never connected to the live pipeline.
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const ts = require("typescript");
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
  angle,
  PoseEngine,
  observedScore,
  FeedbackQueue,
} = require("../src/lib/vision/engine.ts");
const {
  referenceSchema,
  dtw,
  techniqueRegistry,
} = require("../src/lib/vision/references.ts");
const { OnlineAlignment } = require("../src/lib/vision/sequence.ts");
const fixtures = require("../../test/fixtures/vision-geometry.json");
const pose = () =>
  Array.from({ length: 33 }, (_, i) => ({
    x: i % 2 ? 0.4 : 0.6,
    y: i < 13 ? 0.2 : i < 17 ? 0.4 : i < 25 ? 0.5 : i < 27 ? 0.7 : 0.9,
    visibility: 0.99,
    presence: 0.99,
  }));
test("shared TypeScript/Python geometry contract", () => {
  for (const f of fixtures.cases) {
    const got = angle(f.a, f.b, f.c);
    if (f.degrees === null) assert.equal(got, null, f.name);
    else assert.ok(Math.abs(got - f.degrees) < 1e-8, f.name);
  }
  assert.equal(angle([NaN, 0, 0], [0, 0, 0], [1, 0, 0]), null);
});
test("calibration requires consecutive full body frames; static poses do not create movements", () => {
  const engine = new PoseEngine();
  let m;
  for (let i = 0; i < 35; i++) {
    m = engine.process(pose(), i * 100, 4 / 3);
    assert.equal(m.event, null);
  }
  assert.equal(m.calibrated, true);
  assert.equal(m.coverage, 1);
  assert.ok(Number.isFinite(m.stanceWidth));
  const missing = pose();
  missing[15].visibility = 0.1;
  m = engine.process(missing, 3500, 4 / 3);
  assert.equal(m.calibrated, false);
  assert.equal(m.angles.left_elbow, null);
  assert.equal(m.points[15], null);
  assert.equal(engine.process(pose(), 3500, 4 / 3), null);
});
test("malformed, occluded, out of order, gap and orientation samples cannot bridge motion", () => {
  const engine = new PoseEngine();
  for (let i = 0; i < 8; i++) engine.process(pose(), i * 100);
  assert.equal(engine.process(pose(), 700), null);
  assert.equal(engine.process(pose(), NaN), null);
  let m = engine.process([], 800);
  assert.equal(m.coverage, 0);
  assert.ok(Object.values(m.angles).every((v) => v === null));
  assert.equal(m.event, null);
  m = engine.process(pose(), 1500);
  assert.equal(m.calibrated, false);
  m = engine.process(pose(), 1600, 0.75);
  assert.equal(m.calibrated, false);
  assert.equal(m.event, null);
  const invalid = pose();
  invalid[11].x = Infinity;
  invalid[25].presence = 0.1;
  m = engine.process(invalid, 1700, 0.75);
  assert.equal(m.points[11], null);
  assert.equal(m.angles.left_knee, null);
});
test("camera geometry is body-scale invariant and smoothing never carries hidden joints", () => {
  const p = pose(),
    scaled = p.map((v) => ({
      ...v,
      x: 0.5 + (v.x - 0.5) * 0.5,
      y: 0.5 + (v.y - 0.5) * 0.5,
    }));
  const a = new PoseEngine().process(p, 0),
    b = new PoseEngine().process(scaled, 0);
  assert.ok(Math.abs(a.stanceWidth - b.stanceWidth) < 1e-8);
  assert.deepEqual(a.angles, b.angles);
  const engine = new PoseEngine();
  engine.process(p, 0);
  const moved = pose();
  moved[15].x = 0.8;
  const m = engine.process(moved, 50);
  assert.ok(m.points[15].x > p[15].x && m.points[15].x < 0.8);
  moved[15].visibility = 0;
  assert.equal(engine.process(moved, 100).points[15], null);
});
test("observed score excludes nulls and suppresses inadequate coverage", () => {
  assert.deepEqual(
    observedScore([
      { score: 80, weight: 3 },
      { score: null, weight: 1 },
    ]),
    { score: 80, coverage: 0.75, metricVersion: "vision-2d-body-v1" },
  );
  assert.equal(
    observedScore([
      { score: 100, weight: 1 },
      { score: null, weight: 9 },
    ]).score,
    null,
  );
  assert.equal(observedScore([]).score, null);
  assert.equal(observedScore([{ score: NaN, weight: 1 }]).coverage, 0);
});
test("camera feedback is measured, deduplicated and expires", () => {
  const queue = new FeedbackQueue(),
    engine = new PoseEngine();
  const f = queue.update(engine.process([], 0));
  assert.equal(f.evidence, 0);
  assert.equal(f.expires, 3000);
  assert.equal(queue.update(engine.process([], 1000)), null);
  assert.ok(queue.update(engine.process([], 3100)));
  assert.equal(queue.update(engine.process(pose(), 6200)), null);
});
const draft = () => ({
  schemaVersion: 1,
  metricVersion: "vision-2d-body-v1",
  kata: "Heian Shodan",
  associationVariant: "test only",
  source: "unit fixture",
  permissionReference: "numeric fixture",
  cameraView: "front",
  modelVersion: "test",
  reviewStatus: "unreviewed",
  frames: [
    { timestamp: 0, features: [0, 0, 0, 0] },
    { timestamp: 100, features: [1, 1, 1, 1] },
  ],
  annotations: [],
});
test("reference import cannot forge approval and rejects malformed or unbounded trajectories", () => {
  assert.ok(referenceSchema.safeParse(draft()).success);
  for (const patch of [
    { reviewStatus: "approved" },
    { frames: [draft().frames[0], draft().frames[0]] },
    { annotations: [{ start: 0, end: 200, techniqueId: "oi-zuki" }] },
    { extra: "not allowed" },
    { frames: Array(601).fill(draft().frames[0]) },
  ])
    assert.equal(
      referenceSchema.safeParse({ ...draft(), ...patch }).success,
      false,
    );
  assert.equal(new Set(techniqueRegistry.map((t) => t.id)).size, 19);
});
test("bounded DTW tolerates slower timing and rejects invalid inputs", () => {
  const a = [
    [0, 0, 0, 0],
    [0.5, 0.5, 0.5, 0.5],
    [1, 1, 1, 1],
  ];
  assert.equal(dtw(a, [a[0], a[0], a[1], a[1], a[2]]), 0);
  assert.equal(dtw(a, [[NaN, 0, 0, 0]]), null);
  assert.equal(dtw([], a), null);
  assert.equal(dtw(Array(601).fill(a[0]), a), null);
});
test("online alignment preserves uncertainty across tracking loss rather than inventing completion", () => {
  const alignment = new OnlineAlignment(draft().frames);
  assert.equal(alignment.update(0, [0, 0, 0, 0]).geometryDistance, 0);
  assert.equal(alignment.update(0, [0, 0, 0, 0]), null);
  assert.equal(alignment.update(100, null).progress, null);
  const after = alignment.update(200, [1, 1, 1, 1]);
  assert.equal(after.progress, null);
  assert.equal(after.complete, false);
  assert.equal(after.uncertain, true);
  assert.throws(() => new OnlineAlignment([]));
});
test("alignment progress does not retreat when an athlete repeats a prior shape", () => {
  const values = [0, 0.5, 1, 0.25, 0],
    alignment = new OnlineAlignment(
      values.map((v, i) => ({ timestamp: i * 100, features: [v, v, v, v] })),
    );
  let progress = 0;
  for (let i = 0; i < 20; i++) {
    const value = values[i % values.length],
      result = alignment.update(i * 100, [value, value, value, value]);
    if (result.progress !== null) {
      assert.ok(result.progress >= progress);
      progress = result.progress;
    }
    assert.equal(result.complete, false);
  }
});
test("a completed broad temporal movement is emitted once, never as a named punch", () => {
  const engine = new PoseEngine(0.75, 1),
    start = pose();
  start[15] = { ...start[15], x: 0.4, y: 0.6 };
  engine.process(start, 0);
  let events = [];
  for (let i = 1; i < 18; i++) {
    const p = structuredClone(start);
    p[15].x = 0.4 + Math.min(i, 5) * 0.055;
    p[15].y = 0.6 - Math.min(i, 5) * 0.05;
    const m = engine.process(p, i * 100);
    if (m.event) events.push(m.event);
  }
  assert.equal(events.length, 1);
  assert.equal(events[0].techniqueId, "arm-motion");
  assert.ok(events[0].end > events[0].start);
  assert.ok(events[0].evidence.excursionDegrees >= 25);
  assert.ok(events[0].confidence <= 0.85);
});
