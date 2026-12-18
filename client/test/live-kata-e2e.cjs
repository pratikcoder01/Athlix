// Explicit blank camera fixture -> actual pinned MediaPipe. No landmarks or
// model outputs are injected. This verifies runtime/lifecycle, not human accuracy.
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { chromium } = require("playwright");
const { installSession } = require("./helpers/auth-fixture.cjs");
const AxeBuilder = require("@axe-core/playwright").default;
const base = process.env.ATHLIX_E2E_BASE_URL || "http://127.0.0.1:3100";
if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(base).hostname))
  throw Error("Use isolated loopback only");
(async () => {
  const directory = await fs.mkdtemp(
      path.join(os.tmpdir(), "athlix-camera-test-"),
    ),
    clip = path.join(directory, "blank.y4m");
  const frame = Buffer.concat([
    Buffer.from("FRAME\n"),
    Buffer.alloc(640 * 480, 128),
    Buffer.alloc((640 * 480) / 2, 128),
  ]);
  await fs.writeFile(
    clip,
    Buffer.concat([
      Buffer.from("YUV4MPEG2 W640 H480 F15:1 Ip A1:1 C420jpeg\n"),
      ...Array(15).fill(frame),
    ]),
  );
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.ATHLIX_VISION_CHROME_PATH
      ? { executablePath: process.env.ATHLIX_VISION_CHROME_PATH }
      : process.platform === "win32"
        ? { channel: "msedge" }
        : {}),
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      `--use-file-for-fake-video-capture=${clip}`,
    ],
  });
  try {
    const context = await browser.newContext({
      permissions: ["camera"],
      viewport: { width: 1440, height: 1000 },
    });
    await installSession(context, {
      id: "507f1f77bcf86cd799439011",
      name: "Camera fixture",
      email: "camera@example.test",
      role: "athlete",
    });
    // Observe actual browser tracks for cleanup assertions. No pose injection.
    await context.addInitScript(() => {
      window.__cameraTracks = [];
      window.__poseMessages = [];
      const NativeWorker = window.Worker;
      window.Worker = class extends NativeWorker {
        constructor(...args) {
          super(...args);
          this.addEventListener("message", ({ data }) => {
            if (data.type === "pose")
              window.__poseMessages.push({
                latency: data.latency,
                count: data.landmarks.length,
              });
          });
        }
      };
      const get = navigator.mediaDevices.getUserMedia.bind(
        navigator.mediaDevices,
      );
      navigator.mediaDevices.getUserMedia = async (...args) => {
        try {
          const stream = await get(...args);
          window.__cameraTracks.push(...stream.getTracks());
          return stream;
        } catch (e) {
          console.warn("Camera test boundary:", e.name, e.message);
          throw e;
        }
      };
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = async function () {
        try {
          return await play.call(this);
        } catch (e) {
          console.warn("Video test boundary:", e.name, e.message);
          throw e;
        }
      };
    });
    const page = await context.newPage(),
      errors = [],
      writes = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (
        ["POST", "PUT", "PATCH"].includes(r.method()) &&
        !r.url().includes("/api/auth/session")
      )
        writes.push(r.url());
    });
    page.on("console", (m) => {
      if (m.type() === "error" || m.type() === "warning")
        process.stderr.write(`browser: ${m.text().slice(0, 300)}\n`);
    });
    page.on("requestfailed", (r) => {
      if (r.url().includes("/vision/"))
        console.log("Asset request failed:", r.url(), r.failure());
    });
    console.log("Opening compiled analyzer");
    await page.goto(base + "/kata", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1000);
    console.log("Selecting live mode");
    await page
      .getByRole("button", { name: "Live Analysis", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Live camera analysis", exact: true })
      .waitFor();
    assert.equal(await page.evaluate(() => window.__cameraTracks.length), 0);
    console.log("Starting actual camera/runtime");
    const diagnostic = setInterval(() => {
      void page
        .locator('[aria-labelledby="live-heading"]')
        .innerText({ timeout: 2000 })
        .then((t) => console.log("Runtime status:", t.slice(0, 400)))
        .catch(() => {});
    }, 15000);
    await page
      .getByRole("button", { name: "Start camera", exact: true })
      .click();
    try {
      const live = page.locator('[aria-labelledby="live-heading"]');
      await Promise.race([
        live.getByText(/^ready · camera on$/).waitFor({ timeout: 120000 }),
        live
          .getByRole("alert")
          .waitFor({ timeout: 120000 })
          .then(async () => {
            throw Error(await live.innerText());
          }),
      ]);
    } finally {
      clearInterval(diagnostic);
    }
    try {
      await page.waitForFunction(
        () => {
          const items = [...document.querySelectorAll("dt")];
          const fps = items.find(
            (e) => e.textContent === "Inference FPS",
          )?.nextElementSibling;
          const visibility = items.find(
            (e) => e.textContent === "Visible required joints",
          )?.nextElementSibling;
          return (
            fps &&
            fps.textContent !== "Not measured" &&
            visibility?.textContent === "0%"
          );
        },
        {},
        { timeout: 60000 },
      );
    } catch (error) {
      console.log(
        await page.locator('[aria-labelledby="live-heading"]').innerText(),
      );
      console.log(
        "Actual worker results:",
        await page.evaluate(() => ({
          messages: window.__poseMessages,
          video: [...document.querySelectorAll("video")].map((v) => ({
            width: v.videoWidth,
            paused: v.paused,
            ready: v.readyState,
            time: v.currentTime,
          })),
        })),
      );
      throw error;
    }
    assert.equal(
      await page
        .getByRole("button", { name: "Begin practice", exact: true })
        .isDisabled(),
      true,
      "Blank frames must not be calibrated as an athlete",
    );
    assert.match(
      await page
        .locator("dt")
        .filter({ hasText: /^Visible required joints$/ })
        .locator("..")
        .innerText(),
      /0%/,
    );
    assert.equal(
      writes.length,
      0,
      "No frame or session-summary network writes",
    );
    assert.ok(
      await page.evaluate(
        () =>
          window.__poseMessages.length >= 2 &&
          window.__poseMessages.every((m) => m.count === 0),
      ),
      "Actual model produced only empty landmark results on blank frames",
    );
    const runtime = await page
      .locator("dt")
      .filter({ hasText: /^Runtime$/ })
      .locator("..")
      .innerText();
    console.log("Actual runtime:", runtime.replace(/\n/g, " "));
    await page
      .getByRole("button", { name: "Stop camera / end session", exact: true })
      .click();
    assert.ok(
      await page.evaluate(() =>
        window.__cameraTracks.every((t) => t.readyState === "ended"),
      ),
    );
    // Fault only GPU construction, leaving actual SDK/WASM CPU inference intact.
    // No model result or landmark is replaced by this transport boundary.
    const workerSource = await fs.readFile(
      path.join(__dirname, "../public/vision/pose-worker.js"),
      "utf8",
    );
    assert.ok(workerSource.includes('let delegate = "GPU";'));
    await context.route("**/vision/pose-worker.js", (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: workerSource.replace(
          'let delegate = "GPU";',
          `let delegate = "GPU"; const realCreate = PoseLandmarker.createFromOptions.bind(PoseLandmarker); PoseLandmarker.createFromOptions = (files,options) => {if(options.baseOptions.delegate === 'GPU')throw Error('Explicit test of unavailable GPU');return realCreate(files,options);};`,
        ),
      }),
    );
    const beforeCpu = await page.evaluate(() => window.__poseMessages.length);
    await page
      .getByRole("button", { name: "Start camera", exact: true })
      .click();
    await page.getByText(/^ready · camera on$/).waitFor({ timeout: 120000 });
    await page.waitForFunction(
      (count) => window.__poseMessages.length > count,
      beforeCpu,
      { timeout: 60000 },
    );
    assert.match(
      await page
        .locator("dt")
        .filter({ hasText: /^Runtime$/ })
        .locator("..")
        .innerText(),
      /CPU/,
    );
    await page
      .getByRole("button", { name: "Stop camera / end session", exact: true })
      .click();
    // Inject compute delay into actual GPU calls, preserving all real outputs.
    // This validates adaptive fallback without requiring a particular GPU speed.
    await context.route("**/vision/pose-worker.js", (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: workerSource.replace(
          'let delegate = "GPU";',
          `let delegate = "GPU"; const realCreate=PoseLandmarker.createFromOptions.bind(PoseLandmarker); PoseLandmarker.createFromOptions=async(files,options)=>{const instance=await realCreate(files,options);if(options.baseOptions.delegate==='GPU'){const detect=instance.detectForVideo.bind(instance);instance.detectForVideo=(...args)=>{const until=performance.now()+450;while(performance.now()<until){}return detect(...args);};}return instance;};`,
        ),
      }),
    );
    await page
      .getByRole("button", { name: "Start camera", exact: true })
      .click();
    await page.getByText(/^ready · camera on$/).waitFor({ timeout: 120000 });
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll("dt")]
          .find((e) => e.textContent === "Runtime")
          ?.nextElementSibling?.textContent?.includes("CPU"),
      {},
      { timeout: 60000 },
    );
    assert.ok(
      await page.evaluate(() =>
        window.__poseMessages.every((m) => m.count === 0),
      ),
    );
    console.log(
      "PASS actual adaptive GPU-to-CPU path or unsupported-GPU CPU initialization",
    );
    await page
      .getByRole("button", { name: "Upload Analysis", exact: true })
      .click();
    assert.ok(
      await page.evaluate(() =>
        window.__cameraTracks.every((t) => t.readyState === "ended"),
      ),
      "Switching tabs stops camera",
    );
    await page
      .getByRole("button", { name: "Live Analysis", exact: true })
      .click();
    for (const width of [320, 375, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        `Overflow at ${width}`,
      );
    }
    const violations = (
      await new AxeBuilder({ page })
        .include('[aria-labelledby="live-heading"]')
        .analyze()
    ).violations;
    assert.deepEqual(
      violations.map((v) => v.id),
      [],
    );
    if (process.env.ATHLIX_VISION_ARTIFACT_DIR) {
      const output = path.resolve(process.env.ATHLIX_VISION_ARTIFACT_DIR);
      await fs.mkdir(output, { recursive: true });
      await page.screenshot({
        path: path.join(output, "live-camera-workspace.png"),
        fullPage: true,
      });
    }
    assert.deepEqual(errors, []);
    await context.close();
    // Real browser permission failure, with no mocked inference fallback.
    const denied = await browser.newContext();
    await installSession(denied, null);
    await denied.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException("Test denied", "NotAllowedError");
      };
    });
    const dp = await denied.newPage();
    await dp.goto(base + "/kata");
    await dp
      .getByRole("button", { name: "Live Analysis", exact: true })
      .click();
    await dp.getByRole("button", { name: "Start camera", exact: true }).click();
    await dp
      .getByRole("alert")
      .filter({ hasText: "Camera permission denied" })
      .waitFor();
    await denied.close();
    console.log(
      "PASS: actual blank-camera inference, no invented calibration, no frame writes, stop/restart/unmount, permission denial, responsive layout and accessibility",
    );
  } finally {
    await browser.close();
    await fs.unlink(clip);
    await fs.rmdir(directory);
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
