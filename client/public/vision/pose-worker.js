/* Google MediaPipe SDK is Apache-2.0; see APACHE-2.0.txt and NOTICE.md.
 * Classic worker is intentional: the WASM loader uses importScripts. */
"use strict";
self.exports = {};
let model = null,
  ready = false,
  last = -1,
  busy = false;
let activeDelegate = "GPU",
  createCpu = null,
  slowFrames = 0;
self.onmessage = async ({ data }) => {
  if (data.type === "init") {
    try {
      importScripts("/vision/runtime/vision_bundle.js");
      const { FilesetResolver, PoseLandmarker } = self.exports;
      delete self.exports; // WASM must detect a browser worker, not CommonJS.
      const files = await FilesetResolver.forVisionTasks(
        "/vision/runtime/wasm",
      );
      const response = await fetch("/vision/runtime/pose.task");
      if (!response.ok) throw Error("Model unavailable");
      const bytes = await response.arrayBuffer();
      const hash = Array.from(
        new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
        (v) => v.toString(16).padStart(2, "0"),
      ).join("");
      if (hash !== data.modelHash || bytes.byteLength !== data.modelBytes)
        throw Error("Model integrity failure");
      const options = {
        baseOptions: {
          modelAssetBuffer: new Uint8Array(bytes),
          delegate: "GPU",
        },
        runningMode: "VIDEO",
        numPoses: 1,
        minPoseDetectionConfidence: 0.6,
        minPosePresenceConfidence: 0.6,
        minTrackingConfidence: 0.6,
        outputSegmentationMasks: false,
      };
      let delegate = "GPU";
      createCpu = () =>
        PoseLandmarker.createFromOptions(files, {
          ...options,
          baseOptions: { ...options.baseOptions, delegate: "CPU" },
        });
      try {
        model = await PoseLandmarker.createFromOptions(files, {
          ...options,
          canvas: new OffscreenCanvas(1, 1),
        });
      } catch {
        delegate = "CPU";
        model = await PoseLandmarker.createFromOptions(files, {
          ...options,
          baseOptions: { ...options.baseOptions, delegate: "CPU" },
        });
      }
      ready = true;
      activeDelegate = delegate;
      self.postMessage({ type: "ready", delegate });
    } catch (error) {
      console.warn(
        "ATHLIX pose initialization failed:",
        error instanceof Error ? error.message : "Runtime error",
      );
      self.postMessage({
        type: "error",
        message:
          "Pose model could not initialize. Retry or use a compatible browser.",
      });
    }
    return;
  }
  if (data.type === "frame") {
    const image = data.image;
    if (
      !ready ||
      busy ||
      !Number.isFinite(data.timestamp) ||
      data.timestamp <= last
    ) {
      image?.close();
      self.postMessage({ type: "discarded", timestamp: data.timestamp });
      return;
    }
    busy = true;
    last = data.timestamp;
    const started = performance.now();
    try {
      const result = model.detectForVideo(image, data.timestamp);
      const latency = performance.now() - started,
        measuredDelegate = activeDelegate;
      slowFrames = latency > 400 ? slowFrames + 1 : 0;
      if (activeDelegate === "GPU" && slowFrames >= 3) {
        model.close();
        model = null;
        model = await createCpu();
        activeDelegate = "CPU · adaptive fallback";
        slowFrames = 0;
      }
      self.postMessage({
        type: "pose",
        timestamp: data.timestamp,
        landmarks: result.landmarks[0] || [],
        latency,
        delegate: measuredDelegate,
      });
    } catch (error) {
      console.warn(
        "ATHLIX pose frame failed:",
        error instanceof Error ? error.message : "Runtime error",
      );
      self.postMessage({
        type: "error",
        message: "Pose inference failed. Stop and restart the camera.",
        timestamp: data.timestamp,
      });
    } finally {
      image.close();
      busy = false;
    }
  }
  if (data.type === "close") {
    model?.close();
    model = null;
    ready = false;
    self.close();
  }
};
