import lock from "./asset-lock.json";
import type { Point } from "./engine";
export type PoseResult = {
  landmarks: Point[];
  timestamp: number;
  latency: number;
  delegate?: string;
};
type Model = {
  detectForVideo: (
    source: HTMLVideoElement,
    timestamp: number,
  ) => { landmarks: Point[][] };
  close: () => void;
};
/** One model call and one transferable bitmap at a time; no network frame path. */
export class PoseInference {
  worker: Worker | null = null;
  model: Model | null = null;
  disposed = false;
  delegate = "CPU";
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private abort = new AbortController();
  private frames = 0;
  private timeout(callback: () => void, ms: number) {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      callback();
    }, ms);
    this.timers.add(timer);
    return timer;
  }
  private clear(timer: ReturnType<typeof setTimeout>) {
    clearTimeout(timer);
    this.timers.delete(timer);
  }
  private rejectPending: ((reason: Error) => void) | null = null;
  async init() {
    if (
      typeof Worker !== "undefined" &&
      typeof createImageBitmap === "function"
    ) {
      try {
        this.worker = new Worker("/vision/pose-worker.js");
        await new Promise<void>((resolve, reject) => {
          const timer = this.timeout(
            () => reject(Error("Worker initialization timed out")),
            60000,
          );
          this.rejectPending = reject;
          this.worker!.onerror = () => {
            this.clear(timer);
            reject(Error("Worker unavailable"));
          };
          this.worker!.onmessage = ({ data }) => {
            if (data.type === "ready") {
              this.clear(timer);
              this.delegate = data.delegate;
              resolve();
            } else if (data.type === "error") {
              this.clear(timer);
              reject(Error(data.message));
            }
          };
          this.worker!.postMessage({
            type: "init",
            modelHash: lock.model.sha256,
            modelBytes: lock.model.bytes,
          });
        });
        this.rejectPending = null;
        if (this.disposed) throw Error("Stopped");
        return;
      } catch {
        this.worker?.terminate();
        this.worker = null;
        this.rejectPending = null;
        if (this.disposed) throw Error("Stopped");
      }
    }
    const { FilesetResolver, PoseLandmarker } =
      await import("@mediapipe/tasks-vision");
    if (this.disposed) throw Error("Stopped");
    const files = await FilesetResolver.forVisionTasks("/vision/runtime/wasm");
    const abortTimer = this.timeout(() => this.abort.abort(), 60000);
    const response = await fetch("/vision/runtime/pose.task", {
      signal: this.abort.signal,
    });
    if (!response.ok) throw Error("Model unavailable");
    const bytes = await response.arrayBuffer(),
      hash = Array.from(
        new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
        (v) => v.toString(16).padStart(2, "0"),
      ).join("");
    this.clear(abortTimer);
    if (this.disposed) throw Error("Stopped");
    if (hash !== lock.model.sha256 || bytes.byteLength !== lock.model.bytes)
      throw Error("Model integrity failure");
    const options = {
      baseOptions: { modelAssetBuffer: new Uint8Array(bytes) },
      runningMode: "VIDEO" as const,
      numPoses: 1,
      minPoseDetectionConfidence: 0.6,
      minPosePresenceConfidence: 0.6,
      minTrackingConfidence: 0.6,
    };
    let model;
    try {
      model = await PoseLandmarker.createFromOptions(files, {
        ...options,
        baseOptions: { ...options.baseOptions, delegate: "GPU" },
      });
      this.delegate = "GPU · main thread";
    } catch {
      model = await PoseLandmarker.createFromOptions(files, {
        ...options,
        baseOptions: { ...options.baseOptions, delegate: "CPU" },
      });
      this.delegate = "CPU · main thread";
    }
    if (this.disposed) {
      model.close();
      throw Error("Stopped");
    }
    this.model = model;
  }
  async infer(video: HTMLVideoElement, timestamp: number): Promise<PoseResult> {
    if (this.disposed) throw Error("Stopped");
    if (this.worker) {
      const canvas = document.createElement("canvas"),
        ratio = Math.min(1, 640 / Math.max(video.videoWidth,video.videoHeight));
      canvas.width = Math.round(video.videoWidth * ratio);
      canvas.height = Math.round(video.videoHeight * ratio);
      canvas
        .getContext("2d")!
        .drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = await createImageBitmap(canvas);
      if (this.disposed) {
        image.close();
        throw Error("Stopped");
      }
      return new Promise((resolve, reject) => {
        this.rejectPending = reject;
        const timer = this.timeout(
          () => {
            this.rejectPending = null;
            reject(Error("Inference timed out"));
          },
          this.frames++ === 0 ? 15000 : 5000,
        );
        this.worker!.onmessage = ({ data }) => {
          if (data.timestamp !== undefined && data.timestamp !== timestamp)
            return;
          this.clear(timer);
          this.rejectPending = null;
          if (data.type === "pose") {
            if (typeof data.delegate === "string")
              this.delegate = data.delegate;
            resolve(data);
          } else reject(Error("Tracking failed"));
        };
        try {
          this.worker!.postMessage({ type: "frame", image, timestamp }, [
            image,
          ]);
        } catch (error) {
          image.close();
          this.clear(timer);
          this.rejectPending = null;
          reject(error);
        }
      });
    }
    const start = performance.now();
    const result = this.model!.detectForVideo(video, timestamp);
    return {
      landmarks: result.landmarks[0] || [],
      timestamp,
      latency: performance.now() - start,
    };
  }
  close() {
    this.disposed = true;
    this.abort.abort();
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.rejectPending?.(Error("Stopped"));
    this.rejectPending = null;
    this.worker?.terminate();
    this.worker = null;
    this.model?.close();
    this.model = null;
  }
}
export class CameraController {
  private stream: MediaStream | null = null;
  private inference: PoseInference | null = null;
  private epoch = 0;
  private callback: number | null = null;
  private timer: number | null = null;
  private busy = false;
  private last = -Infinity;
  private paused = false;
  private cycle = 0;
  constructor(
    private video: HTMLVideoElement,
    private onPose: (result: PoseResult) => void,
    private onError: (message: string) => void,
    private onTiming?: (timing: {
      timestamp: number;
      latency: number;
      age: number;
      delegate: string;
    }) => void,
  ) {}
  get delegate() {
    return this.inference?.delegate ?? "not initialized";
  }
  async start(deviceId?: string, facingMode = "user") {
    this.stop();
    const epoch = this.epoch;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
      throw Error("Camera requires HTTPS and a supported browser.");
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        ...(deviceId
          ? { deviceId: { exact: deviceId } }
          : { facingMode: { ideal: facingMode } }),
      },
    });
    if (epoch !== this.epoch) {
      stream.getTracks().forEach((t) => t.stop());
      throw Error("Stopped");
    }
    this.stream = stream;
    this.video.srcObject = stream;
    stream.getVideoTracks().forEach((track) =>
      track.addEventListener(
        "ended",
        () => {
          if (epoch === this.epoch) {
            this.stop();
            this.onError("Camera stream ended. Restart the camera to recover.");
          }
        },
        { once: true },
      ),
    );
    try {
      await this.video.play();
      if (epoch !== this.epoch) throw Error("Stopped");
      this.inference = new PoseInference();
      await this.inference.init();
      if (epoch !== this.epoch) throw Error("Stopped");
      this.schedule(epoch);
    } catch (error) {
      if (epoch === this.epoch) this.stop();
      throw error;
    }
  }
  private schedule(epoch: number) {
    if (epoch !== this.epoch || this.paused) return;
    const tick = () => {
      if (epoch !== this.epoch || this.paused) return;
      this.schedule(epoch);
      const now = performance.now(),
        interval = this.inference?.worker ? 66 : 200;
      if (this.busy || now - this.last < interval || this.video.readyState < 2)
        return;
      this.last = now;
      this.busy = true;
      const cycle = this.cycle;
      void this.inference!.infer(this.video, now)
        .then((result) => {
          if (epoch === this.epoch && cycle === this.cycle && !this.paused) {
            const age = performance.now() - result.timestamp;
            this.onTiming?.({
              timestamp: result.timestamp,
              latency: result.latency,
              age,
              delegate: this.delegate,
            });
            if (age <= 500) this.onPose(result);
          }
        })
        .catch(() => {
          if (epoch === this.epoch && cycle === this.cycle) {
            this.stop();
            this.onError(
              "Pose inference failed. Check browser support and restart the camera.",
            );
          }
        })
        .finally(() => {
          if (epoch === this.epoch) this.busy = false;
        });
    };
    if (typeof this.video.requestVideoFrameCallback === "function")
      this.callback = this.video.requestVideoFrameCallback(tick);
    else this.timer = window.setTimeout(tick, 66);
  }
  pause() {
    this.cycle++;
    this.paused = true;
    this.stream?.getTracks().forEach((t) => (t.enabled = false));
    if (this.callback !== null)
      this.video.cancelVideoFrameCallback?.(this.callback);
    if (this.timer !== null) clearTimeout(this.timer);
  }
  resume() {
    if (
      !this.stream ||
      this.stream.getVideoTracks().some((t) => t.readyState === "ended")
    )
      throw Error("Restart the camera after an interruption.");
    this.paused = false;
    this.stream.getTracks().forEach((t) => (t.enabled = true));
    this.schedule(this.epoch);
  }
  stop() {
    this.epoch++;
    this.paused = false;
    this.busy = false;
    this.last = -Infinity;
    if (this.callback !== null)
      this.video.cancelVideoFrameCallback?.(this.callback);
    if (this.timer !== null) clearTimeout(this.timer);
    this.callback = null;
    this.timer = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.inference?.close();
    this.inference = null;
    this.video.pause();
    this.video.srcObject = null;
  }
}
