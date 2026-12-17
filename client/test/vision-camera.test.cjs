// Controlled camera/worker boundaries verify the real controller lifecycle.
// These test landmarks never enter the production/browser inference test.
const test = require("node:test"),
  assert = require("node:assert/strict"),
  vm = require("node:vm"),
  fs = require("node:fs"),
  path = require("node:path"),
  ts = require("typescript");
const file = path.resolve(__dirname, "../src/lib/vision/camera.ts");
const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
  },
}).outputText;
function boundary() {
  let clock = 0,
    id = 0,
    pendingMedia = null,
    frameCalls = 0,
    closedImages = 0;
  const timers = new Map(),
    callbacks = new Map(),
    workers = [],
    streams = [],
    poses = [],
    errors = [],
    timings = [];
  const video = {
    srcObject: null,
    videoWidth: 640,
    videoHeight: 480,
    readyState: 2,
    play: async () => {},
    pause() {},
    requestVideoFrameCallback(fn) {
      callbacks.set(++id, fn);
      return id;
    },
    cancelVideoFrameCallback(key) {
      callbacks.delete(key);
    },
  };
  const stream = () => {
    const track = {
      enabled: true,
      readyState: "live",
      stop() {
        this.readyState = "ended";
      },
      addEventListener() {},
    };
    const s = { getTracks: () => [track], getVideoTracks: () => [track] };
    streams.push(s);
    return s;
  };
  class Worker {
    constructor() {
      workers.push(this);
    }
    postMessage(message) {
      if (message.type === "init")
        queueMicrotask(() =>
          this.onmessage?.({ data: { type: "ready", delegate: "CPU" } }),
        );
      else {
        frameCalls++;
        this.pending = message;
      }
    }
    terminate() {
      this.terminated = true;
    }
    reply() {
      const { image, timestamp } = this.pending;
      image.close();
      this.onmessage({
        data: { type: "pose", timestamp, latency: 10, landmarks: [] },
      });
    }
  }
  const context = vm.createContext({
    exports: {},
    require: (name) => {
      if (name.includes("asset-lock"))
        return require("../src/lib/vision/asset-lock.json");
      throw Error(name);
    },
    Worker,
    AbortController,
    Error,
    HTMLVideoElement: class {},
    performance: { now: () => clock },
    navigator: {
      mediaDevices: {
        getUserMedia: () => pendingMedia || Promise.resolve(stream()),
      },
    },
    window: { isSecureContext: true },
    document: {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage() {} }),
      }),
    },
    createImageBitmap: async () => ({
      close() {
        closedImages++;
      },
    }),
    setTimeout: (fn) => {
      timers.set(++id, fn);
      return id;
    },
    clearTimeout: (key) => timers.delete(key),
  });
  new vm.Script(compiled, { filename: file }).runInContext(context);
  const controller = new context.exports.CameraController(
    video,
    (p) => poses.push(p),
    (e) => errors.push(e),
    (t) => timings.push(t),
  );
  return {
    controller,
    streams,
    workers,
    timers,
    callbacks,
    poses,
    errors,
    timings,
    video,
    stream,
    setPending(p) {
      pendingMedia = p;
    },
    tick(ms) {
      clock = ms;
      const [key, fn] = callbacks.entries().next().value;
      callbacks.delete(key);
      fn();
    },
    get calls() {
      return frameCalls;
    },
    get closedImages() {
      return closedImages;
    },
  };
}
const flush = () => new Promise((resolve) => setImmediate(resolve));
test("camera bounds in-flight work, releases per-frame timers, pauses tracks and stops everything", async () => {
  const b = boundary();
  await b.controller.start();
  assert.equal(b.timers.size, 0);
  b.tick(100);
  await flush();
  b.tick(200);
  await flush();
  assert.equal(b.calls, 1);
  assert.equal(b.timers.size, 1);
  b.workers[0].reply();
  await flush();
  assert.equal(b.poses.length, 1);
  assert.equal(b.timers.size, 0);
  assert.equal(b.closedImages, 1);
  b.tick(300);
  await flush();
  b.controller.pause();
  assert.equal(b.streams[0].getTracks()[0].enabled, false);
  assert.equal(b.callbacks.size, 0);
  b.workers[0].reply();
  await flush();
  assert.equal(b.poses.length, 1, "late result during pause rejected");
  b.controller.resume();
  assert.equal(b.streams[0].getTracks()[0].enabled, true);
  b.tick(400);
  await flush();
  b.controller.stop();
  await flush();
  assert.equal(b.video.srcObject, null);
  assert.equal(b.streams[0].getTracks()[0].readyState, "ended");
  assert.equal(b.workers[0].terminated, true);
  assert.equal(b.callbacks.size, 0);
  assert.equal(b.timers.size, 0);
  assert.equal(b.errors.length, 0);
});
test("late camera permission resolution after unmount stops the new stream", async () => {
  const b = boundary();
  let resolve;
  b.setPending(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const start = b.controller.start();
  b.controller.stop();
  const stream = b.stream();
  resolve(stream);
  await assert.rejects(start, /Stopped/);
  assert.equal(stream.getTracks()[0].readyState, "ended");
  assert.equal(b.workers.length, 0);
});
test("a pre-pause inference is discarded even after a quick resume", async () => {
  const b = boundary();
  await b.controller.start();
  b.tick(100);
  await flush();
  b.controller.pause();
  b.controller.resume();
  b.workers[0].reply();
  await flush();
  assert.equal(b.poses.length, 0);
  b.tick(200);
  await flush();
  b.workers[0].onmessage({
    data: { type: "pose", timestamp: 100, latency: 1, landmarks: [] },
  });
  assert.equal(b.poses.length, 0);
  assert.equal(
    b.timers.size,
    1,
    "an unmatched worker reply cannot settle the current inference",
  );
  b.workers[0].reply();
  await flush();
  assert.equal(b.poses.length, 1);
  b.controller.stop();
});
test("stop/restart closes previous stream and slow stale result is never drawn", async () => {
  const b = boundary();
  await b.controller.start();
  b.tick(100);
  await flush();
  b.tick(1000);
  b.workers[0].reply();
  await flush();
  assert.equal(b.poses.length, 0);
  assert.equal(
    b.timings.length,
    1,
    "slow inference still reports measured telemetry",
  );
  assert.equal(b.timings[0].age, 900);
  await b.controller.start("second");
  assert.equal(b.streams[0].getTracks()[0].readyState, "ended");
  assert.equal(b.workers[0].terminated, true);
  b.controller.stop();
  assert.equal(b.timers.size, 0);
});
