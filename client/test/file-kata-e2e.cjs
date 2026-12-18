// Actual file decode and pinned model inference. No landmark/result injection.
const assert = require("node:assert/strict"),
  fs = require("node:fs/promises"),
  path = require("node:path"),
  crypto = require("node:crypto");
const { chromium } = require("playwright"),
  AxeBuilder = require("@axe-core/playwright").default;
const { installSession } = require("./helpers/auth-fixture.cjs");
const base = process.env.ATHLIX_E2E_BASE_URL || "http://127.0.0.1:3100";
if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(base).hostname))
  throw Error("Use an isolated loopback app");
const fixture = path.resolve(
  __dirname,
  "../../test/fixtures/blank-pose-2s.webm",
);
(async () => {
  assert.equal(
    crypto
      .createHash("sha256")
      .update(await fs.readFile(fixture))
      .digest("hex"),
    "13d49f8ab09fe19a912e76e1c4d549cc948053249c19006aaed11f00fa077e69",
  );
  const browser = await chromium.launch({
    headless: true,
    ...(process.platform === "win32" ? { channel: "msedge" } : {}),
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    await installSession(context, null);
    await context.addInitScript(() => {
      window.__cameraRequests = 0;
      window.__revokedFileUrls = [];
      const revoke = URL.revokeObjectURL.bind(URL);
      URL.revokeObjectURL = (url) => {
        window.__revokedFileUrls.push(url);
        revoke(url);
      };
      navigator.mediaDevices.getUserMedia = async () => {
        window.__cameraRequests++;
        throw Error("File analysis must not request a camera");
      };
    });
    let serverRequests = 0;
    await context.route("**/api/cv/**", (route) => {
      serverRequests++;
      return route.fulfill({
        status: 503,
        contentType: "application/json",
        body: '{"message":"Server processing must not be used"}',
      });
    });
    const page = await context.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const sessionReady = page.waitForResponse((r) =>
      r.url().endsWith("/api/auth/session"),
    );
    await page.goto(base + "/kata", { waitUntil: "domcontentloaded" });
    await sessionReady;
    await page
      .getByRole("heading", { name: "Video file analysis", exact: true })
      .waitFor();
    await page.locator("#device-video-file").setInputFiles(fixture);
    await page.getByText(/Selected: blank-pose-2s.webm/).waitFor();
    const originalUrl = await page
      .getByLabel("Selected video preview")
      .getAttribute("src");
    assert.ok(originalUrl.startsWith("blob:"));
    await page
      .getByRole("button", {
        name: "Analyze video on this device",
        exact: true,
      })
      .click();
    await page
      .getByRole("heading", { name: "Video analysis summary", exact: true })
      .waitFor({ timeout: 180000 });
    await page
      .getByText(
        "Analysis complete. No reliable full-body pose was observed; no technique or score is invented.",
        { exact: true },
      )
      .waitFor();
    const download = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Download video summary", exact: true })
      .click();
    const artifact = await download,
      report = JSON.parse(await fs.readFile(await artifact.path(), "utf8"));
    assert.equal(report.sampleCount, 20);
    assert.equal(report.observedSamples, 0);
    assert.equal(report.trackingCoverage, 0);
    assert.equal(report.durationMs, 2000);
    assert.equal(report.practiceScore, null);
    assert.equal(report.kind, "on-device-video-observations");
    assert.deepEqual(report.events, []);
    assert.equal("frames" in report, false);
    assert.equal("landmarks" in report, false);
    assert.ok(report.meanInferenceMs >= 0);
    await page.getByLabel("Selected video preview").evaluate((video) => {
      video.currentTime = 1;
    });
    await page.getByText("Sample time: 1.00 s", { exact: true }).waitFor();
    assert.equal(serverRequests, 0);
    assert.equal(await page.evaluate(() => window.__cameraRequests), 0);
    console.log(
      `PASS actual WebM decode/model: ${report.sampleCount} samples, no invented pose/score, ${report.runtime}`,
    );
    await page
      .getByRole("button", { name: "Clear video and results", exact: true })
      .click();
    assert.equal(
      await page
        .locator("#device-video-file")
        .evaluate((input) => input.files.length),
      0,
    );
    assert.ok(
      await page.evaluate(
        (url) => window.__revokedFileUrls.includes(url),
        originalUrl,
      ),
    );
    assert.equal(
      await page
        .getByRole("heading", { name: "Video analysis summary" })
        .count(),
      0,
    );
    await page.locator("#device-video-file").setInputFiles({
      name: "invalid.mp4",
      mimeType: "video/mp4",
      buffer: Buffer.from("not a video"),
    });
    await page
      .getByRole("alert")
      .filter({ hasText: "could not decode" })
      .waitFor();
    await page.locator("#device-video-file").setInputFiles(fixture);
    await page
      .getByRole("button", {
        name: "Analyze video on this device",
        exact: true,
      })
      .click();
    await page
      .getByRole("button", { name: "Cancel analysis", exact: true })
      .click();
    await page
      .getByText(
        "Analysis cancelled. Temporary observations have been discarded.",
        { exact: true },
      )
      .waitFor();
    await page.waitForTimeout(500);
    assert.equal(
      await page
        .getByRole("heading", { name: "Video analysis summary" })
        .count(),
      0,
    );
    await page
      .getByRole("button", { name: "Live Analysis", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Live camera analysis", exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: "Upload Analysis", exact: true })
      .click();
    assert.equal(await page.getByText(/Selected: blank-pose-2s/).count(), 0);
    for (const width of [320, 375, 768, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        `File workspace overflow at ${width}`,
      );
    }
    const axe = (
      await new AxeBuilder({ page })
        .include('[aria-labelledby="file-analysis-heading"]')
        .analyze()
    ).violations;
    assert.deepEqual(
      axe.map((v) => v.id),
      [],
    );
    assert.deepEqual(errors, []);
    assert.equal(serverRequests, 0);
    await context.close();
    const signed = await browser.newContext();
    await installSession(signed, {
      id: "507f1f77bcf86cd799439011",
      name: "File fixture",
      email: "file@example.test",
      role: "athlete",
    });
    const sp = await signed.newPage();
    await sp.goto(base + "/kata", { waitUntil: "domcontentloaded" });
    await sp.getByRole("button", { name: "Log out", exact: true }).waitFor();
    await sp
      .getByRole("status")
      .filter({ hasText: "Server analysis is currently unavailable" })
      .waitFor();
    assert.ok(
      await sp
        .getByRole("button", { name: "Server analysis", exact: true })
        .isDisabled(),
    );
    // Older deployed APIs have no discovery endpoint: keep local analysis usable.
    await sp.route("**/api/cv/availability", (route) =>
      route.fulfill({ status: 404, body: "Not found" }),
    );
    await sp.reload({ waitUntil: "domcontentloaded" });
    await sp
      .getByRole("status")
      .filter({ hasText: "Server analysis is currently unavailable" })
      .waitFor();
    assert.ok(
      await sp
        .getByRole("button", { name: "Server analysis", exact: true })
        .isDisabled(),
    );
    await sp.route("**/api/cv/availability", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: '{"configured":true}',
      }),
    );
    let uploads = 0;
    await sp.route("**/api/cv/analyze", (route) => {
      uploads++;
      return route.fulfill({
        status: 503,
        contentType: "application/json",
        body: '{"message":"Video analysis is not configured. Please try again later."}',
      });
    });
    await sp.reload({ waitUntil: "domcontentloaded" });
    await sp
      .getByRole("button", { name: "Server analysis", exact: true })
      .click();
    await sp.locator("#video-upload-input").setInputFiles(fixture);
    await sp.getByRole("checkbox", { name: /permission to upload/ }).check();
    await sp.getByRole("button", { name: /Run Pose Analysis/i }).click();
    await sp
      .getByRole("heading", { name: "Analysis Failed", exact: true })
      .waitFor();
    assert.equal(
      await sp.getByRole("button", { name: "Try Again", exact: true }).count(),
      0,
    );
    assert.ok(
      await sp
        .getByRole("button", { name: "Server analysis", exact: true })
        .isDisabled(),
    );
    await sp
      .getByRole("button", { name: "Use this video on my device", exact: true })
      .click();
    await sp.getByText(/Selected: blank-pose-2s.webm/).waitFor();
    assert.equal(
      await sp.getByRole("heading", { name: "Video analysis summary" }).count(),
      0,
    );
    await sp
      .getByRole("button", {
        name: "Analyze video on this device",
        exact: true,
      })
      .click();
    await sp
      .getByRole("heading", { name: "Video analysis summary", exact: true })
      .waitFor({ timeout: 180000 });
    await sp
      .getByText(
        "Analysis complete. No reliable full-body pose was observed; no technique or score is invented.",
        { exact: true },
      )
      .waitFor();
    assert.equal(uploads, 1, "Recovery must not upload the video again");
    await sp
      .getByRole("button", { name: "Live Analysis", exact: true })
      .click();
    await sp
      .getByRole("button", { name: "Upload Analysis", exact: true })
      .click();
    assert.equal(
      await sp.getByText(/Selected: blank-pose-2s/).count(),
      0,
      "Consumed handoff must not resurrect a cleared file",
    );
    console.log(
      "PASS absent/unconfigured server gates and real decoded-file recovery without re-selection or re-upload",
    );
    await sp.locator("#device-video-file").setInputFiles(fixture);
    await sp
      .getByRole("button", {
        name: "Analyze video on this device",
        exact: true,
      })
      .click();
    await sp.getByRole("button", { name: "Log out", exact: true }).click();
    await sp.waitForFunction(
      () => document.querySelector("#device-video-file")?.files?.length === 0,
    );
    assert.equal(await sp.getByText(/Selected: blank-pose-2s/).count(), 0);
    assert.equal(
      await sp.getByRole("heading", { name: "Video analysis summary" }).count(),
      0,
    );
    await signed.close();
    console.log(
      "PASS no upload/camera, real model file analysis, summary privacy, cancel, codec errors, mode/account cleanup, responsive layout and axe",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
