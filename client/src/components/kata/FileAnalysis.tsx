"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import { CONNECTIONS } from "../../lib/vision/engine";
import {
  VideoFileAnalyzer,
  frameAt,
  validateFile,
  type FileResult,
} from "../../lib/vision/file";
import { useAuthStore } from "../../store/authStore";

const control =
  "min-h-11 rounded-md border border-border-strong px-4 py-2 text-sm font-semibold hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50";
export default function FileAnalysis({
  initialFile,
  onInitialFileConsumed,
}: {
  initialFile?: File | null;
  onInitialFileConsumed?: () => void;
}) {
  const accountId = useAuthStore((s) => s.user?.id),
    role = useAuthStore((s) => s.user?.role);
  const video = useRef<HTMLVideoElement>(null),
    input = useRef<HTMLInputElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    analyzer = useRef<VideoFileAnalyzer | null>(null),
    epoch = useRef(0),
    urlRef = useRef<string | null>(null);
  const [file, setFile] = useState<File | null>(null),
    [url, setUrl] = useState<string | null>(null),
    [result, setResult] = useState<FileResult | null>(null),
    [status, setStatus] = useState<
      "idle" | "ready" | "analyzing" | "completed" | "cancelled" | "error"
    >("idle"),
    [message, setMessage] = useState(""),
    [progress, setProgress] = useState(0),
    [runtime, setRuntime] = useState("Not initialized"),
    [time, setTime] = useState(0),
    [skeleton, setSkeleton] = useState(true),
    [layout, setLayout] = useState(0);
  const frame = result ? frameAt(result.frames, time) : null;
  const busy = status === "analyzing";
  useEffect(() => {
    function dispose() {
      epoch.current++;
      analyzer.current?.stop();
      analyzer.current = null;
      video.current?.pause();
      video.current?.removeAttribute("src");
      video.current?.load();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
      if (input.current) input.current.value = "";
    }
    dispose();
    setFile(null);
    setUrl(null);
    setResult(null);
    setStatus("idle");
    setMessage("");
    setTime(0);
    setProgress(0);
    setRuntime("Not initialized");
    return dispose;
  }, [accountId, role]);
  useEffect(() => {
    const node = video.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setLayout((v) => v + 1));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const node = video.current;
    if (!node || !url) return;
    let callback: number | null = null,
      last = -Infinity;
    const tick = (now: number) => {
      if (now - last >= 66) {
        setTime(node.currentTime);
        last = now;
      }
      callback = node.requestVideoFrameCallback(tick);
    };
    if (typeof node.requestVideoFrameCallback === "function")
      callback = node.requestVideoFrameCallback(tick);
    return () => {
      if (callback !== null) node.cancelVideoFrameCallback?.(callback);
    };
  }, [url]);
  useEffect(() => {
    const c = canvas.current,
      v = video.current;
    if (!c || !v) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const rect = c.getBoundingClientRect(),
      dpr = Math.min(devicePixelRatio || 1, 2);
    c.width = Math.round(rect.width * dpr);
    c.height = Math.round(rect.height * dpr);
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, rect.width, rect.height);
    if (!skeleton || !frame || !v.videoWidth || busy) return;
    const scale = Math.min(
        rect.width / v.videoWidth,
        rect.height / v.videoHeight,
      ),
      w = v.videoWidth * scale,
      h = v.videoHeight * scale,
      dx = (rect.width - w) / 2,
      dy = (rect.height - h) / 2;
    const point = (i: number) => {
      const p = frame.metrics.points[i];
      return p ? { x: dx + p.x * w, y: dy + p.y * h } : null;
    };
    ctx.strokeStyle = "#ff7047";
    ctx.fillStyle = "#ffb000";
    ctx.lineWidth = 2;
    for (const [a, b] of CONNECTIONS) {
      const p = point(a),
        q = point(b);
      if (p && q) {
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      }
    }
    for (let i = 0; i < 33; i++) {
      const p = point(i);
      if (p) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.font = "12px sans-serif";
    for (const [joint, index] of [
      ["left_elbow", 13],
      ["right_elbow", 14],
      ["left_knee", 25],
      ["right_knee", 26],
    ] as const) {
      const p = point(index),
        angle = frame.metrics.angles[joint];
      if (p && angle !== null)
        ctx.fillText(
          `${joint.replace("_", " ")} ${angle.toFixed(0)}°`,
          p.x + 5,
          p.y - 5,
        );
    }
  }, [frame, skeleton, layout, busy]);
  const choose = useCallback((next: File | null) => {
    epoch.current++;
    analyzer.current?.stop();
    analyzer.current = null;
    video.current?.pause();
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setUrl(null);
    setFile(null);
    setResult(null);
    setTime(0);
    setProgress(0);
    setRuntime("Not initialized");
    setMessage("");
    setStatus("idle");
    if (!next) {
      if (input.current) input.current.value = "";
      return;
    }
    try {
      validateFile(next);
      const nextUrl = URL.createObjectURL(next);
      urlRef.current = nextUrl;
      setUrl(nextUrl);
      setFile(next);
      setStatus("ready");
    } catch (error) {
      setStatus("error");
      setMessage(
        error instanceof Error ? error.message : "Video could not be selected.",
      );
    }
  }, []);
  useEffect(() => {
    if (initialFile) {
      choose(initialFile);
      onInitialFileConsumed?.();
    }
  }, [initialFile, choose, onInitialFileConsumed]);
  async function run() {
    if (!file || !video.current || busy) return;
    const version = ++epoch.current;
    analyzer.current?.stop();
    const controller = new VideoFileAnalyzer(video.current);
    analyzer.current = controller;
    setResult(null);
    setProgress(0);
    setStatus("analyzing");
    setMessage(
      "Loading the pinned model and decoding actual video frames. Keep this tab open.",
    );
    try {
      const output = await controller.analyze((fraction, delegate) => {
        if (version === epoch.current) {
          setProgress(fraction);
          setRuntime(delegate);
        }
      });
      if (version !== epoch.current) return;
      setResult(output);
      setStatus("completed");
      setTime(0);
      if (video.current) video.current.currentTime = 0;
      setMessage(
        output.report.observedSamples
          ? "Analysis complete. Play or seek the video to inspect sampled observations."
          : "Analysis complete. No reliable full-body pose was observed; no technique or score is invented.",
      );
    } catch (error) {
      if (version !== epoch.current) return;
      setResult(null);
      setStatus("error");
      setMessage(
        error instanceof Error
          ? error.message
          : "Video analysis could not complete. Retry or use a supported browser.",
      );
    }
  }
  function cancel() {
    epoch.current++;
    analyzer.current?.stop();
    analyzer.current = null;
    setResult(null);
    setStatus("cancelled");
    setMessage(
      "Analysis cancelled. Temporary observations have been discarded.",
    );
  }
  function download() {
    if (!result) return;
    const link = URL.createObjectURL(
        new Blob([JSON.stringify(result.report, null, 2)], {
          type: "application/json",
        }),
      ),
      anchor = document.createElement("a");
    anchor.href = link;
    anchor.download = "athlix-video-summary.json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(link), 1000);
  }
  return (
    <section
      className="rounded-2xl border border-border bg-surface p-4 sm:p-6"
      aria-labelledby="file-analysis-heading"
    >
      <div className="flex flex-wrap justify-between gap-3">
        <div>
          <h1 id="file-analysis-heading" className="text-2xl font-bold">
            Video file analysis
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-text-secondary">
            Choose a karate video to analyze on this device. Your video and pose
            samples stay in this tab. No Render video server or sign-in is
            needed for this mode.
          </p>
        </div>
        <span role="status" className="font-mono text-sm">
          {status}
        </span>
      </div>
      <label
        className="mt-5 block text-sm font-semibold"
        htmlFor="device-video-file"
      >
        Choose video file
        <input
          ref={input}
          id="device-video-file"
          type="file"
          accept=".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime"
          className="mt-2 block w-full min-w-0 rounded border border-border bg-background p-3"
          onChange={(e) => choose(e.target.files?.[0] ?? null)}
        />
      </label>
      <p className="mt-2 text-sm text-text-secondary">
        MP4 or WebM recommended; MOV depends on browser codec support. Up to 25
        MB, 60 seconds and 1080p, including portrait video. AVI can use the
        separate server option.
      </p>
      {file && (
        <p className="mt-3 break-words text-sm">
          Selected: {file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB ·
          processed locally
        </p>
      )}
      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(240px,1fr)]">
        <div className="min-w-0">
          <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-black">
            <video
              ref={video}
              src={url ?? undefined}
              controls={!busy && !!url}
              muted
              playsInline
              preload="auto"
              aria-label="Selected video preview"
              className="h-full w-full object-contain"
              onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
              onSeeked={(e) => setTime(e.currentTarget.currentTime)}
              onError={() => {
                if (file && !busy) {
                  setResult(null);
                  setStatus("error");
                  setMessage(
                    "This browser could not decode the video. Try an MP4 with H.264 or a WebM video.",
                  );
                }
              }}
            />
            <canvas
              ref={canvas}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full"
            />
          </div>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              className={control}
              disabled={!file || busy}
              onClick={() => void run()}
            >
              {result ? "Analyze video again" : "Analyze video on this device"}
            </button>
            <button
              type="button"
              className={control}
              disabled={!busy}
              onClick={cancel}
            >
              Cancel analysis
            </button>
            <button
              type="button"
              className={control}
              disabled={!file}
              onClick={() => choose(null)}
            >
              Clear video and results
            </button>
          </div>
          {busy && (
            <div className="mt-4">
              <label htmlFor="file-progress" className="text-sm">
                Video analysis progress · {Math.round(progress * 100)}%
              </label>
              <progress
                id="file-progress"
                className="mt-2 block h-3 w-full accent-accent"
                value={progress}
                max={1}
              />
            </div>
          )}
          <p
            role={status === "error" ? "alert" : "status"}
            className="mt-4 text-sm"
          >
            {message}
          </p>
          <p className="mt-3 text-sm text-text-secondary">
            Runtime: {runtime}. Up to 10 actual frames per video second are
            sampled, with at most 600 observations. Fast movements can fall
            between samples. Processing speed depends on this device.
          </p>
        </div>
        <aside className="min-w-0">
          <h2 className="text-lg font-bold">Sample observations</h2>
          <p className="mt-2 text-sm">
            Sample time:{" "}
            {frame
              ? (frame.timestampMs / 1000).toFixed(2) + " s"
              : "Unobserved"}
          </p>
          <p className="mt-2 text-sm">
            Visible required joints:{" "}
            {frame
              ? Math.round(frame.metrics.coverage * 100) + "%"
              : "Unobserved"}
          </p>
          <label className="mt-3 block text-sm">
            <input
              type="checkbox"
              checked={skeleton}
              onChange={(e) => setSkeleton(e.target.checked)}
            />{" "}
            Skeleton and angle labels
          </label>
          <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
            {Object.entries(frame?.metrics.angles ?? {}).map(
              ([joint, value]) => (
                <div key={joint}>
                  <dt className="text-text-secondary">
                    {joint.replaceAll("_", " ")}
                  </dt>
                  <dd>
                    {value == null ? "Unobserved" : value.toFixed(1) + "°"}
                  </dd>
                </div>
              ),
            )}
          </dl>
          <p className="mt-4 text-sm text-text-secondary">
            Geometry is an experimental camera-space observation. Named
            technique recognition, calibrated physical speed, force and
            coaching-quality scores are unavailable.
          </p>
        </aside>
      </div>
      {result && (
        <section
          className="mt-6 border-t border-border pt-5"
          aria-labelledby="file-report-heading"
        >
          <h2 id="file-report-heading" className="text-xl font-bold">
            Video analysis summary
          </h2>
          <dl className="mt-4 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            {[
              [
                "Video duration",
                (result.report.durationMs / 1000).toFixed(2) + " s",
              ],
              ["Analyzed samples", String(result.report.sampleCount)],
              [
                "Full-body observation coverage",
                Math.round(result.report.trackingCoverage * 100) + "%",
              ],
              [
                "Mean inference",
                result.report.meanInferenceMs.toFixed(0) + " ms",
              ],
              [
                "Broad movement observations",
                String(result.report.events.length),
              ],
              ["Practice score", "Unavailable (null)"],
              ["Score coverage", "0%"],
              ["Reference", "No approved reference"],
            ].map(([name, value]) => (
              <div key={name}>
                <dt className="text-text-secondary">{name}</dt>
                <dd className="mt-1 font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-sm">
            Metric {result.report.metricVersion} · model{" "}
            {result.report.modelVersion}. Tracking coverage is not recognition
            accuracy. No raw video or pose trajectories are included in the
            downloaded summary.
          </p>
          <button
            type="button"
            className={control + " mt-4"}
            onClick={download}
          >
            Download video summary
          </button>
          <ol className="mt-4 space-y-2 text-sm">
            {result.report.events.map((event) => (
              <li key={event.id}>
                {(event.start / 1000).toFixed(2)}–
                {(event.end / 1000).toFixed(2)} s · {event.side}{" "}
                {event.techniqueId} · provisional heuristic
              </li>
            ))}
          </ol>
        </section>
      )}
    </section>
  );
}
