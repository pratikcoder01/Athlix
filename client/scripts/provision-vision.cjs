// Public runtime only: never downloads athlete data or accepts caller URLs.
const fs = require("node:fs/promises"),
  path = require("node:path"),
  crypto = require("node:crypto");
const root = path.resolve(__dirname, ".."),
  lock = require("../src/lib/vision/asset-lock.json");
const digest = (b) => crypto.createHash("sha256").update(b).digest("hex");
(async () => {
  const pkg = path.dirname(require.resolve("@mediapipe/tasks-vision"));
  if (
    JSON.parse(await fs.readFile(path.join(pkg, "package.json"), "utf8"))
      .version !== lock.sdkVersion
  )
    throw Error("Vision SDK version differs from reviewed lock");
  const output = path.join(root, "public/vision/runtime");
  await fs.mkdir(output, { recursive: true });
  for (const [name, pin] of Object.entries(lock.files)) {
    const bytes = await fs.readFile(path.join(pkg, name));
    if (bytes.length !== pin.bytes || digest(bytes) !== pin.sha256)
      throw Error("Vision SDK checksum mismatch: " + name);
    const target = path.join(
      output,
      name === "vision_bundle.cjs" ? "vision_bundle.js" : name,
    );
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, bytes);
  }
  const modelPath = path.join(output, "pose.task");
  let bytes;
  try {
    bytes = await fs.readFile(modelPath);
  } catch {}
  if (
    !bytes ||
    bytes.length !== lock.model.bytes ||
    digest(bytes) !== lock.model.sha256
  ) {
    const response = await fetch(lock.model.url, {
      redirect: "error",
      signal: AbortSignal.timeout(120000),
    });
    if (!response.ok) throw Error("Pinned pose model download failed");
    const reader = response.body.getReader(),
      chunks = [];
    let count = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      count += value.length;
      if (count > lock.model.bytes) {
        await reader.cancel();
        throw Error("Model exceeds pinned size");
      }
      chunks.push(value);
    }
    bytes = Buffer.concat(chunks);
    if (
      bytes.length !== lock.model.bytes ||
      digest(bytes) !== lock.model.sha256
    )
      throw Error("Pinned pose model checksum mismatch");
    await fs.writeFile(modelPath, bytes);
  }
  await fs.writeFile(path.join(output, "manifest.json"), JSON.stringify(lock));
  console.log("Pinned Vision SDK/WASM/model provisioned and SHA256 verified");
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
