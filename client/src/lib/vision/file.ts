import { PoseInference } from "./camera";
import { METRIC_VERSION, PoseEngine, type Metrics, type Event } from "./engine";
import assets from "./asset-lock.json";

export const FILE_LIMITS = {
  bytes: 25 * 1024 * 1024,
  seconds: 60,
  pixels: 1920 * 1080,
  dimension: 1920,
  samples: 600,
  sampleIntervalMs: 100,
} as const;
export function validateFile(file: {
  name: string;
  size: number;
  type: string;
}) {
  const extension = file.name.toLowerCase().split(".").at(-1),
    types: Record<string, string> = {
      mp4: "video/mp4",
      webm: "video/webm",
      mov: "video/quicktime",
    };
  if (
    !Number.isFinite(file.size) ||
    file.size <= 0 ||
    file.size > FILE_LIMITS.bytes
  )
    throw Error("Choose a non-empty video of 25 MB or less.");
  if (
    !extension ||
    !Object.hasOwn(types,extension) ||
    (file.type && file.type !== types[extension])
  )
    throw Error(
      "Use MP4, WebM or MOV with a matching video type. Browser codec support varies; AVI is available through server analysis.",
    );
}
export function validateMetadata(
  duration: number,
  width: number,
  height: number,
) {
  if (!Number.isFinite(duration) || duration <= 0)
    throw Error(
      "This video has no readable duration. Export a seekable MP4 or WebM and retry.",
    );
  if (duration > FILE_LIMITS.seconds)
    throw Error("Trim the video to 60 seconds or less.");
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    Math.max(width, height) > FILE_LIMITS.dimension ||
    width * height > FILE_LIMITS.pixels ||
    width / height > 5 ||
    height / width > 5
  )
    throw Error(
      "Use a video up to 1080p, including portrait 1080 × 1920, with a normal full-body frame.",
    );
  return {
    durationMs: duration * 1000,
    width,
    height,
    samples: Math.min(
      FILE_LIMITS.samples,
      Math.max(1, Math.ceil((duration * 1000) / FILE_LIMITS.sampleIntervalMs)),
    ),
  };
}
export type FileFrame = { timestampMs: number; metrics: Metrics };
export type FileReport = {
  schemaVersion: 1;
  kind: "on-device-video-observations";
  id: string;
  createdAt: string;
  durationMs: number;
  width: number;
  height: number;
  sampleCount: number;
  observedSamples: number;
  trackingCoverage: number;
  processingMs: number;
  meanInferenceMs: number;
  metricVersion: string;
  modelVersion: string;
  runtime: string;
  events: Event[];
  angleRanges: Record<string, { min: number; max: number }>;
  practiceScore: null;
  scoreCoverage: 0;
  referenceVersion: null;
  limitations: string[];
};
export type FileResult = { report: FileReport; frames: FileFrame[] };
export function frameAt(
  frames: readonly FileFrame[],
  seconds: number,
): FileFrame | null {
  if (!Number.isFinite(seconds) || seconds < 0 || !frames.length) return null;
  let left = 0,
    right = frames.length - 1;
  const target = seconds * 1000;
  while (left < right) {
    const mid = Math.floor((left + right) / 2);
    if (frames[mid].timestampMs < target) left = mid + 1;
    else right = mid;
  }
  const near =
    left > 0 &&
    Math.abs(frames[left - 1].timestampMs - target) <
      Math.abs(frames[left].timestampMs - target)
      ? frames[left - 1]
      : frames[left];
  return Math.abs(near.timestampMs - target) <= 150 ? near : null;
}
function mediaEvent(
  video: HTMLVideoElement,
  name: string,
  signal: AbortSignal,
  action?: () => void,
) {
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      video.removeEventListener(name, done);
      video.removeEventListener("error", error);
      signal.removeEventListener("abort", abort);
    };
    const done = () => {
        cleanup();
        resolve();
      },
      error = () => {
        cleanup();
        reject(
          Error(
            "This browser could not decode the video. Try an MP4 with H.264 or a WebM video.",
          ),
        );
      },
      abort = () => {
        cleanup();
        reject(new DOMException("Analysis cancelled", "AbortError"));
      };
    const timer = setTimeout(() => {
      cleanup();
      reject(
        Error(
          "Video decoding timed out. Export a seekable MP4 or WebM and retry.",
        ),
      );
    }, 10000);
    video.addEventListener(name, done, { once: true });
    video.addEventListener("error", error, { once: true });
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) {
      abort();
      return;
    }
    try {
      action?.();
    } catch {
      error();
    }
  });
}
/** Sequential seeks use media time, never wall-time playback speed. One real frame
 * enters the same pinned pose runtime at a time. No camera or upload API is used. */
export class VideoFileAnalyzer {
  private abort = new AbortController();
  private inference: PoseInference | null = null;
  private active = false;
  constructor(
    private video: HTMLVideoElement,
    private makeInference = () => new PoseInference(),
  ) {}
  stop() {
    this.abort.abort();
    this.inference?.close();
    this.inference = null;
    this.video.pause();
  }
  async analyze(
    progress: (fraction: number, runtime: string) => void,
  ): Promise<FileResult> {
    if (this.active) throw Error("A video analysis is already running.");
    this.active = true;
    this.abort = new AbortController();
    const { signal } = this.abort;
    const started = performance.now(),
      engine = new PoseEngine(),
      frames: FileFrame[] = [],
      events: Event[] = [];
    let inferenceMs = 0,
      observed = 0;
    try {
      this.video.pause();
      if (this.video.error)
        throw Error(
          "This browser could not decode the video. Try an MP4 with H.264 or a WebM video.",
        );
      if (this.video.readyState < 1)
        await mediaEvent(this.video, "loadedmetadata", signal);
      // Some recorder-produced WebM files expose duration only after an end seek.
      if (this.video.duration === Infinity)
        await mediaEvent(this.video, "seeked", signal, () => {
          this.video.currentTime = Number.MAX_SAFE_INTEGER;
        });
      const info = validateMetadata(
        this.video.duration,
        this.video.videoWidth,
        this.video.videoHeight,
      );
      this.inference = this.makeInference();
      await this.inference.init();
      if (signal.aborted)
        throw new DOMException("Analysis cancelled", "AbortError");
      progress(0, this.inference.delegate);
      for (let i = 0; i < info.samples; i++) {
        if (signal.aborted)
          throw new DOMException("Analysis cancelled", "AbortError");
        const time = (i * FILE_LIMITS.sampleIntervalMs) / 1000;
        this.video.pause();
        if (Math.abs(this.video.currentTime - time) > 0.0001)
          await mediaEvent(this.video, "seeked", signal, () => {
            this.video.currentTime = time;
          });
        else if (this.video.readyState < 2)
          await mediaEvent(this.video, "loadeddata", signal);
        const result = await this.inference.infer(
          this.video,
          i * FILE_LIMITS.sampleIntervalMs,
        );
        if (signal.aborted)
          throw new DOMException("Analysis cancelled", "AbortError");
        const metrics = engine.process(
          result.landmarks,
          i * FILE_LIMITS.sampleIntervalMs,
          info.width / info.height,
        );
        if (!metrics)
          throw Error("Video timestamps or geometry could not be evaluated.");
        frames.push({ timestampMs: metrics.timestamp, metrics });
        inferenceMs += result.latency;
        if (metrics.coverage >= 0.8) observed++;
        if (metrics.event && events.length < 120) events.push(metrics.event);
        progress((i + 1) / info.samples, this.inference.delegate);
      }
      const runtime = this.inference.delegate;
      return {
        frames,
        report: {
          schemaVersion: 1,
          kind: "on-device-video-observations",
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
          durationMs: info.durationMs,
          width: info.width,
          height: info.height,
          sampleCount: frames.length,
          observedSamples: observed,
          trackingCoverage: observed / frames.length,
          processingMs: performance.now() - started,
          meanInferenceMs: inferenceMs / frames.length,
          metricVersion: METRIC_VERSION,
          modelVersion: `${assets.sdkVersion} / ${assets.model.version}`,
          runtime,
          events,
          angleRanges: { ...engine.ranges },
          practiceScore: null,
          scoreCoverage: 0,
          referenceVersion: null,
          limitations: [
            "Samples up to 10 frames per video second; very fast actions can be missed.",
            "Camera-space geometry and broad movement heuristics are experimental.",
            "No approved reference, named technique recognition or coaching-quality score.",
            "No force, injury assessment or official judging claim.",
            "Frame observations stay temporarily in this tab; summary download excludes pose trajectories.",
          ],
        },
      };
    } finally {
      this.inference?.close();
      this.inference = null;
      this.active = false;
      engine.resetTemporal();
      if (!signal.aborted) this.video.pause();
    }
  }
}
