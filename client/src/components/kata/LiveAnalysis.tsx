"use client";
import { useEffect, useRef, useState } from "react";
import { CameraController } from "../../lib/vision/camera";
import {
  CONNECTIONS,
  FeedbackQueue,
  METRIC_VERSION,
  PoseEngine,
  type Event,
  type Feedback,
  type Metrics,
} from "../../lib/vision/engine";
import { referenceSchema, kataTargets } from "../../lib/vision/references";
import { createTrainingEntry } from "../../lib/trainingApi";
import { useAuthStore } from "../../store/authStore";
import assets from "../../lib/vision/asset-lock.json";

type Report = {
  schemaVersion: 1;
  id: string;
  mode: "free-practice";
  startedAt: string;
  endedAt: string;
  durationMs: number;
  validObservedMs: number;
  trackingCoverage: number;
  sampleCount: number;
  inferenceCount: number;
  meanInferenceMs: number | null;
  inferenceFps: number;
  metricVersion: string;
  modelVersion: string;
  events: Event[];
  angleRanges: Record<string, { min: number; max: number }>;
  practiceScore: null;
  scoreCoverage: 0;
  referenceVersion: null;
  limitations: string[];
};
type Session = {
  id: string;
  start: number;
  startedAt: string;
  paused: number;
  pauseStart: number | null;
  validMs: number;
  last: number;
  lastValid: boolean;
  samples: number;
  validSamples: number;
  latency: number;
  inferences: number;
  events: Event[];
  features: { timestamp: number; features: number[] }[];
  owner: string | null;
};
const control =
  "min-h-11 rounded-md border border-border-strong px-4 py-2 text-sm font-semibold hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50";
function exportJson(name: string, data: unknown) {
  const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function LiveAnalysis() {
  const account = useAuthStore((s) => s.user),
    token = useAuthStore((s) => s.token);
  const video = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    camera = useRef<CameraController | null>(null),
    engine = useRef(new PoseEngine()),
    queue = useRef(new FeedbackQueue()),
    session = useRef<Session | null>(null),
    epoch = useRef(0),
    lastPaint = useRef(0),
    lastAspect = useRef(0),
    frameTimes = useRef<number[]>([]),
    previousReportOwner = useRef<string | null>(null);
  const handler = useRef<(m: Metrics) => void>(() => {}),
    finishRef = useRef<() => void>(() => {}),
    draftFeatures = useRef<Session["features"]>([]);
  const [status, setStatus] = useState<
      "idle" | "loading" | "ready" | "active" | "paused" | "ended" | "error"
    >("idle"),
    [message, setMessage] = useState(""),
    [metrics, setMetrics] = useState<Metrics | null>(null),
    [elapsed, setElapsed] = useState(0),
    [latency, setLatency] = useState<number | null>(null),
    [delegate, setDelegate] = useState("not initialized"),
    [fps, setFps] = useState(0),
    [trackingDelayed, setTrackingDelayed] = useState(false),
    [report, setReport] = useState<Report | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]),
    [device, setDevice] = useState(""),
    [facing, setFacing] = useState("user"),
    [mirror, setMirror] = useState(true),
    [skeleton, setSkeleton] = useState(true),
    [voice, setVoice] = useState(false),
    [volume, setVolume] = useState(0.5),
    [language, setLanguage] = useState("en-IN"),
    [feedback, setFeedback] = useState<Feedback[]>([]),
    [saveState, setSaveState] = useState("");
  const [capture, setCapture] = useState(false),
    [permission, setPermission] = useState(""),
    [variant, setVariant] = useState(""),
    [source, setSource] = useState(""),
    [athletePseudonym, setAthletePseudonym] = useState(""),
    [draftKata, setDraftKata] = useState<string>("Heian Shodan"),
    [view, setView] = useState<"front" | "side" | "oblique">("front"),
    [draftState, setDraftState] = useState("");
  const canReference = account?.role === "coach" || account?.role === "admin";
  const activeTime = (s: Session, now: number) =>
    Math.max(
      0,
      now -
        s.start -
        s.paused -
        (s.pauseStart === null ? 0 : now - s.pauseStart),
    );

  useEffect(() => {
    function invalidate() {
      engine.current = new PoseEngine();
      queue.current = new FeedbackQueue();
      epoch.current++;
      camera.current?.stop();
      session.current = null;
      draftFeatures.current = [];
      window.speechSynthesis?.cancel();
    }
    invalidate();
    previousReportOwner.current = null;
    setStatus("idle");
    setReport(null);
    setMetrics(null);
    setFeedback([]);
    setCapture(false);
    setPermission("");
    setVariant("");
    setSource("");
    setAthletePseudonym("");
    setDraftKata("Heian Shodan");
    setSaveState("");
    setMessage("");
    setElapsed(0);
    setLatency(null);
    setFps(0);
    setTrackingDelayed(false);
    setDraftState("");
    return invalidate;
  }, [account?.id, account?.role]);
  useEffect(() => {
    if (!voice) window.speechSynthesis?.cancel();
  }, [voice]);
  useEffect(() => {
    const timer = setInterval(() => {
      const s = session.current;
      if (s) {
        const duration = activeTime(s, performance.now());
        setElapsed(duration);
        if (duration >= 900000) finishRef.current();
      }
      if (lastPaint.current && performance.now() - lastPaint.current > 500) {
        setMetrics(null);
        const c = canvas.current;
        c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
        lastPaint.current = 0;
      }
    }, 250);
    const hidden = () => {
      if (document.hidden && !session.current) {
        finishRef.current();
        return;
      }
      if (
        document.hidden &&
        session.current &&
        session.current.pauseStart === null
      ) {
        session.current.pauseStart = performance.now();
        camera.current?.pause();
        setStatus("paused");
        setMetrics(null);
        window.speechSynthesis?.cancel();
      }
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);
  useEffect(() => {
    const c = canvas.current,
      v = video.current;
    if (!c || !v) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const rect = c.getBoundingClientRect(),
      dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(rect.width * dpr);
    c.height = Math.round(rect.height * dpr);
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, rect.width, rect.height);
    if (!metrics || !skeleton || !v.videoWidth) return;
    const ratio = Math.min(
        rect.width / v.videoWidth,
        rect.height / v.videoHeight,
      ),
      w = v.videoWidth * ratio,
      h = v.videoHeight * ratio,
      dx = (rect.width - w) / 2,
      dy = (rect.height - h) / 2;
    const point = (i: number) => {
      const p = metrics.points[i];
      return p
        ? { x: dx + (mirror ? 1 - p.x : p.x) * w, y: dy + p.y * h }
        : null;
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
        ctx.arc(p.x, p.y, 3, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
    ctx.font = "12px sans-serif";
    for (const [joint, id] of [
      ["left_elbow", 13],
      ["right_elbow", 14],
      ["left_knee", 25],
      ["right_knee", 26],
    ] as const) {
      const p = point(id),
        angle = metrics.angles[joint];
      if (p && angle !== null)
        ctx.fillText(
          `${joint.replace("_", " ")} ${angle.toFixed(0)}°`,
          p.x + 5,
          p.y - 5,
        );
    }
  }, [metrics, mirror, skeleton]);

  handler.current = (m) => {
    lastPaint.current = performance.now();
    setMetrics(m);
    const item = queue.current.update(m);
    if (item) {
      setFeedback((history) => [...history.slice(-39), item]);
      if (
        voice &&
        "speechSynthesis" in window &&
        !window.speechSynthesis.speaking
      ) {
        const speech = new SpeechSynthesisUtterance(item.message);
        speech.volume = volume;
        speech.lang = language;
        window.speechSynthesis.speak(speech);
      }
    }
    const s = session.current;
    if (!s || s.pauseStart !== null) return;
    const dt = s.last ? m.timestamp - s.last : 0,
      valid = m.coverage >= 0.8;
    if (valid && s.lastValid && dt > 0 && dt <= 500)
      s.validMs += Math.min(dt, 250);
    s.last = m.timestamp;
    s.lastValid = valid;
    s.samples++;
    if (valid) s.validSamples++;
    if (m.event && s.events.length < 120)
      s.events.push({
        ...m.event,
        start: m.event.start - s.start - s.paused,
        end: m.event.end - s.start - s.paused,
      });
    if (capture && canReference && s.features.length < 600) {
      const values = [
        "left_elbow",
        "right_elbow",
        "left_knee",
        "right_knee",
      ].map((k) => m.angles[k]);
      if (values.every((v) => v !== null))
        s.features.push({
          timestamp: activeTime(s, m.timestamp),
          features: values.map((v) => v! / 180),
        });
    }
  };
  function finish() {
    epoch.current++;
    const s = session.current;
    session.current = null;
    camera.current?.stop();
    setMetrics(null);
    setLatency(null);
    setFps(0);
    setTrackingDelayed(false);
    lastPaint.current = 0;
    window.speechSynthesis?.cancel();
    if (s) {
      const duration = activeTime(s, performance.now());
      previousReportOwner.current = s.owner;
      setReport({
        schemaVersion: 1,
        id: s.id,
        mode: "free-practice",
        startedAt: s.startedAt,
        endedAt: new Date().toISOString(),
        durationMs: duration,
        validObservedMs: s.validMs,
        trackingCoverage: s.inferences ? s.validSamples / s.inferences : 0,
        sampleCount: s.samples,
        inferenceCount: s.inferences,
        meanInferenceMs: s.inferences ? s.latency / s.inferences : null,
        inferenceFps: duration ? (s.inferences * 1000) / duration : 0,
        metricVersion: METRIC_VERSION,
        modelVersion: `${assets.sdkVersion} / ${assets.model.version}`,
        events: s.events,
        angleRanges: { ...engine.current.ranges },
        practiceScore: null,
        scoreCoverage: 0,
        referenceVersion: null,
        limitations: [
          "Camera-space estimates; perspective and visibility affect observations.",
          "Broad temporal observations are provisional, not named technique recognition.",
          "No approved kata reference or held-out human accuracy evaluation.",
          "Quality score suppressed; asymmetric techniques are not penalized.",
        ],
      });
      draftFeatures.current = s.features;
    }
    engine.current.resetTemporal();
    setStatus("ended");
  }
  finishRef.current = finish;
  async function startCamera() {
    const version = ++epoch.current;
    setStatus("loading");
    setMessage(
      "Loading pinned pose runtime. The first load includes a 30 MB model.",
    );
    setReport(null);
    setSaveState("");
    setFeedback([]);
    engine.current = new PoseEngine();
    queue.current = new FeedbackQueue();
    draftFeatures.current = [];
    frameTimes.current = [];
    lastAspect.current = 0;
    setElapsed(0);
    setLatency(null);
    setFps(0);
    setTrackingDelayed(false);
    if (!video.current) return;
    const controller = new CameraController(
      video.current,
      (result) => {
        if (version !== epoch.current) return;
        if (session.current && result.timestamp < session.current.start) return;
        const aspect = video.current!.videoWidth / video.current!.videoHeight;
        if (
          lastAspect.current &&
          Math.abs(lastAspect.current - aspect) > 0.05 &&
          session.current
        ) {
          finishRef.current();
          setMessage("Camera orientation changed. Restart and recalibrate.");
          return;
        }
        lastAspect.current = aspect;
        const m = engine.current.process(
          result.landmarks,
          result.timestamp,
          aspect,
        );
        if (m) handler.current(m);
      },
      (error) => {
        if (version === epoch.current) {
          finishRef.current();
          setStatus("error");
          setMessage(error);
        }
      },
      (timing) => {
        if (version !== epoch.current) return;
        setLatency(timing.latency);
        setDelegate(timing.delegate);
        setTrackingDelayed(timing.age > 500);
        frameTimes.current = [
          ...frameTimes.current.filter((t) => timing.timestamp - t < 1000),
          timing.timestamp,
        ];
        setFps(
          frameTimes.current.length > 1
            ? ((frameTimes.current.length - 1) * 1000) /
                (timing.timestamp - frameTimes.current[0])
            : 0,
        );
        const s = session.current;
        if (s && s.pauseStart === null && timing.timestamp >= s.start) {
          s.inferences++;
          s.latency += timing.latency;
        }
      },
    );
    camera.current = controller;
    try {
      await controller.start(device || undefined, facing);
      if (version !== epoch.current) {
        controller.stop();
        return;
      }
      setDelegate(controller.delegate);
      const available = await navigator.mediaDevices.enumerateDevices();
      if (version !== epoch.current) {
        controller.stop();
        return;
      }
      setDevices(available.filter((d) => d.kind === "videoinput"));
      setStatus("ready");
      setMessage(
        "Step back until shoulders, wrists, ankles and feet remain visible.",
      );
    } catch (error) {
      if (version !== epoch.current) return;
      controller.stop();
      setStatus("error");
      setMessage(
        error instanceof DOMException && error.name === "NotAllowedError"
          ? "Camera permission denied. Enable camera access in browser settings, then retry."
          : error instanceof DOMException && error.name === "NotFoundError"
            ? "No camera found. Connect a camera and retry."
            : "Camera or model unavailable. Use HTTPS, check asset loading and browser support, then retry.",
      );
    }
  }
  function begin() {
    engine.current = new PoseEngine();
    session.current = {
      id: crypto.randomUUID(),
      start: performance.now(),
      startedAt: new Date().toISOString(),
      paused: 0,
      pauseStart: null,
      validMs: 0,
      last: 0,
      lastValid: false,
      samples: 0,
      validSamples: 0,
      latency: 0,
      inferences: 0,
      events: [],
      features: [],
      owner: account?.id ?? null,
    };
    setElapsed(0);
    setStatus("active");
  }
  function pauseResume() {
    const s = session.current;
    if (!s) return;
    if (s.pauseStart === null) {
      s.pauseStart = performance.now();
      camera.current?.pause();
      setStatus("paused");
      setMetrics(null);
      window.speechSynthesis?.cancel();
    } else {
      try {
        s.paused += performance.now() - s.pauseStart;
        s.pauseStart = null;
        s.last = 0;
        s.lastValid = false;
        engine.current.resetTemporal();
        camera.current?.resume();
        setStatus("active");
      } catch {
        finish();
        setStatus("error");
        setMessage("Camera interrupted. Restart and recalibrate.");
      }
    }
  }
  async function save() {
    if (
      !report ||
      !token ||
      !account ||
      previousReportOwner.current !== account.id ||
      report.durationMs < 60000
    )
      return;
    setSaveState("Saving…");
    const saveEpoch = epoch.current;
    try {
      await createTrainingEntry(
        token,
        {
          date: report.endedAt.slice(0, 10),
          discipline: "Karate",
          durationMinutes: Math.floor(report.durationMs / 60000),
          focus: "Live free practice",
          notes: JSON.stringify({
            session: report.id,
            metricVersion: report.metricVersion,
            trackingCoverage: report.trackingCoverage,
            observations: report.events.length,
            qualityScore: null,
            method:
              "Unvalidated camera-space observation; no pose/video stored.",
          }),
        },
        report.id,
      );
      if (saveEpoch !== epoch.current) return;
      setSaveState(
        "Private summary saved. Duration rounded down to whole journal minutes.",
      );
    } catch {
      if (saveEpoch !== epoch.current) return;
      setSaveState(
        "Summary could not be saved. Retry keeps the same request ID.",
      );
    }
  }
  function exportDraft() {
    const parsed = referenceSchema.safeParse({
      schemaVersion: 1,
      metricVersion: METRIC_VERSION,
      kata: draftKata,
      athletePseudonym,
      sessionId: report?.id,
      associationVariant: variant,
      source,
      permissionReference: permission,
      cameraView: view,
      modelVersion: assets.sdkVersion,
      reviewStatus: "unreviewed",
      frames: draftFeatures.current,
      annotations: [],
    });
    if (!canReference || !capture || !parsed.success) {
      setDraftState(
        "Reference draft needs coach/admin access, explicit trajectory consent, metadata and at least two observed samples.",
      );
      return;
    }
    exportJson("athlix-unreviewed-reference.json", parsed.data);
    setDraftState(
      "Draft exported locally. Instructor annotation/review is still required.",
    );
  }

  return (
    <section
      className="mt-6 rounded-2xl border border-border bg-surface p-4 sm:p-6"
      aria-labelledby="live-heading"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="live-heading" className="text-2xl font-bold">
            Live camera analysis
          </h2>
          <p className="mt-2 max-w-3xl text-sm text-text-secondary">
            Actual camera frames are processed on this device. Free practice
            observes geometry and broad movement; named karate recognition,
            trained ML and guided kata are unavailable without reviewed data.
          </p>
        </div>
        <span role="status" className="font-mono text-sm">
          {status} · camera{" "}
          {["ready", "active"].includes(status)
            ? "on"
            : status === "loading"
              ? "starting"
              : "off / paused"}
        </span>
      </div>
      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
        <div className="min-w-0">
          <div
            className="relative aspect-[4/3] overflow-hidden rounded-xl bg-black"
            id="live-camera-preview"
          >
            <video
              ref={video}
              muted
              playsInline
              aria-label="Live camera preview"
              className="h-full w-full object-contain"
              style={{ transform: mirror ? "scaleX(-1)" : undefined }}
            />
            <canvas
              ref={canvas}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-[8%] rounded-xl border border-dashed border-white/60"
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              className={control}
              disabled={
                status === "loading" ||
                status === "active" ||
                status === "paused" ||
                status === "ready"
              }
              onClick={() => void startCamera()}
            >
              Start camera
            </button>
            <button
              className={control}
              disabled={status !== "ready" || !metrics?.calibrated}
              onClick={begin}
            >
              Begin practice
            </button>
            <button
              className={control}
              disabled={!["active", "paused"].includes(status)}
              onClick={pauseResume}
            >
              {status === "paused" ? "Resume practice" : "Pause practice"}
            </button>
            <button
              className={control}
              disabled={
                !["loading", "ready", "active", "paused"].includes(status)
              }
              onClick={() => {
                epoch.current++;
                finish();
              }}
            >
              Stop camera / end session
            </button>
            <button
              className={control}
              onClick={() => {
                const element = document.getElementById("live-camera-preview");
                if (document.fullscreenElement)
                  void document.exitFullscreen().catch(() => {});
                else if (element?.requestFullscreen)
                  void element
                    .requestFullscreen()
                    .catch(() =>
                      setMessage("Fullscreen is unavailable in this browser."),
                    );
                else setMessage("Fullscreen is unavailable in this browser.");
              }}
            >
              Fullscreen
            </button>
          </div>
          <p
            role={status === "error" ? "alert" : "status"}
            className="mt-4 text-sm"
          >
            {message}
          </p>
          <fieldset
            disabled={["loading", "ready", "active", "paused"].includes(status)}
            className="mt-5 grid gap-4 sm:grid-cols-2"
          >
            <legend className="mb-2 font-semibold">
              Camera setup (stop before switching)
            </legend>
            <label className="text-sm">
              Camera
              <select
                value={device}
                onChange={(e) => setDevice(e.target.value)}
                className="mt-1 block w-full min-w-0 rounded border border-border bg-background p-2"
              >
                <option value="">Automatic camera</option>
                {devices.map((d, i) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Camera ${i + 1}`}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Facing
              <select
                value={facing}
                onChange={(e) => {
                  setFacing(e.target.value);
                  setMirror(e.target.value === "user");
                  setDevice("");
                }}
                className="mt-1 block w-full rounded border border-border bg-background p-2"
              >
                <option value="user">Front camera</option>
                <option value="environment">Rear camera</option>
              </select>
            </label>
          </fieldset>
          <div className="mt-4 flex flex-wrap gap-5 text-sm">
            <label>
              <input
                type="checkbox"
                checked={mirror}
                onChange={(e) => setMirror(e.target.checked)}
              />{" "}
              Mirror preview only
            </label>
            <label>
              <input
                type="checkbox"
                checked={skeleton}
                onChange={(e) => setSkeleton(e.target.checked)}
              />{" "}
              Skeleton and angle labels
            </label>
          </div>
        </div>
        <aside className="min-w-0 space-y-4">
          <label className="block text-sm">
            Practice mode
            <select
              className="mt-1 block w-full rounded border border-border bg-background p-2"
              defaultValue="free"
            >
              <option value="free">Free practice</option>
              <option disabled>
                Heian Shodan · reviewed reference unavailable
              </option>
            </select>
          </label>
          <dl className="grid grid-cols-2 gap-4 text-sm">
            {[
              ["Elapsed", `${(elapsed / 1000).toFixed(0)} s`],
              [
                "Visible required joints",
                metrics
                  ? `${Math.round(metrics.coverage * 100)}%`
                  : "Unobserved",
              ],
              [
                "Calibration",
                metrics?.calibrated
                  ? "Full body observed"
                  : "Keep full body in guide",
              ],
              [
                "Inference",
                latency === null ? "Not measured" : `${latency.toFixed(0)} ms`,
              ],
              ["Inference FPS", fps ? fps.toFixed(1) : "Not measured"],
              ["Runtime", delegate],
              [
                "Stance width",
                metrics?.stanceWidth?.toFixed(2) ?? "Unobserved",
              ],
              [
                "Torso inclination",
                metrics?.torsoInclination == null
                  ? "Unobserved"
                  : `${metrics.torsoInclination.toFixed(1)}°`,
              ],
              ["Practice score", "Unavailable · no approved reference"],
              [
                "Shoulder alignment",
                metrics?.shoulderAlignment?.toFixed(3) ?? "Unobserved",
              ],
              [
                "Hip alignment",
                metrics?.hipAlignment?.toFixed(3) ?? "Unobserved",
              ],
              [
                "Center change proxy",
                metrics?.stabilityProxy?.toFixed(3) ?? "Unobserved",
              ],
              [
                "Relative center velocity",
                metrics?.relativeVelocity?.toFixed(3) ?? "Unobserved",
              ],
              [
                "Guard position proxy",
                metrics?.guardProxy?.toFixed(2) ?? "Unobserved",
              ],
              [
                "Elbow difference",
                metrics?.symmetryDifference == null
                  ? "Unobserved"
                  : `${metrics.symmetryDifference.toFixed(1)}° · no penalty`,
              ],
              [
                "Completed transition",
                metrics?.transitionDurationMs == null
                  ? "Unobserved"
                  : `${metrics.transitionDurationMs.toFixed(0)} ms`,
              ],
              [
                "Movement amplitude variation",
                metrics?.movementVariation?.toFixed(3) ??
                  "Needs three similar broad observations",
              ],
              ...Object.entries(metrics?.angles ?? {}).map(([key, value]) => [
                key.replaceAll("_", " "),
                value == null ? "Unobserved" : `${value.toFixed(1)}°`,
              ]),
            ].map(([key, value]) => (
              <div key={key}>
                <dt className="text-text-secondary">{key}</dt>
                <dd className="mt-1 break-words font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          {trackingDelayed && ["ready", "active"].includes(status) && (
            <p role="status" className="text-sm">
              Inference is delayed on this device. Stale observations are
              hidden; persistent slow GPU inference switches to CPU/WASM. Try
              another device if delays continue.
            </p>
          )}
          {latency !== null && fps > 0 && fps < 5 && (
            <p role="status" className="text-sm">
              Measured inference throughput is low on this device. Improve
              lighting or try another browser/device; stale skeletons are
              discarded.
            </p>
          )}
          <details className="rounded-lg border border-border p-3">
            <summary>Score evidence and method</summary>
            <p className="mt-2 text-sm">
              Score coverage 0% · metric {METRIC_VERSION} · reference
              unavailable. Observed-component weighted mean; unobserved
              components are excluded. No qualified reference is available for
              quality evaluation.
            </p>
            <dl className="mt-3 space-y-2 text-sm">
              {[
                "Stance consistency",
                "Stability quality",
                "Technique geometry",
                "Applicable symmetry",
                "Timing consistency",
                "Sequence alignment",
              ].map((name) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>Unavailable (null)</dd>
                </div>
              ))}
            </dl>
          </details>
          <p className="text-sm text-text-secondary">
            Body-length ratios and camera-space angles are proxies. They do not
            measure physical force, calibrated speed or official judging
            quality. Symmetry differences are observations, not penalties.
          </p>
          <div className="rounded-lg border border-border p-3">
            <h3 className="font-semibold">Feedback</h3>
            {feedback
              .filter(
                (f) =>
                  ["ready", "active"].includes(status) &&
                  f.expires > performance.now(),
              )
              .slice(-2)
              .map((f) => (
                <p key={f.timestamp} className="mt-2 text-sm">
                  {f.message}
                </p>
              ))}
            {!feedback.length && (
              <p className="mt-2 text-sm">
                Camera placement feedback appears when sufficient observations
                support it.
              </p>
            )}
          </div>
          <label className="block text-sm">
            <input
              type="checkbox"
              checked={voice}
              onChange={(e) => setVoice(e.target.checked)}
            />{" "}
            Spoken feedback (browser speech service)
          </label>
          <label className="block text-sm">
            Speech volume
            <input
              type="range"
              min="0"
              max="1"
              step=".1"
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              className="block w-full"
            />
          </label>
          <label className="block text-sm">
            Speech language
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="block w-full rounded border border-border bg-background p-2"
            >
              <option value="en-IN">English (India)</option>
              <option value="en-US">English (US)</option>
              <option value="ja-JP">Japanese</option>
            </select>
          </label>
        </aside>
      </div>
      {canReference && (
        <details className="mt-6 rounded-lg border border-border p-4">
          <summary>Instructor reference draft collection</summary>
          <p className="my-3 text-sm">
            Coach/admin draft workflow only. Importing a file cannot establish
            review authority or enable guided coaching. Pose trajectories are
            sensitive; no raw footage is recorded.
          </p>
          <label className="block text-sm">
            <input
              type="checkbox"
              disabled={["active", "paused"].includes(status)}
              checked={capture}
              onChange={(e) => {
                setCapture(e.target.checked);
                if (!e.target.checked) draftFeatures.current = [];
              }}
            />{" "}
            I consent to keeping up to 600 normalized pose-feature samples in
            this tab for explicit draft export.
          </label>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="text-sm">
              Permission reference
              <input
                value={permission}
                maxLength={200}
                onChange={(e) => setPermission(e.target.value)}
                className="block w-full border border-border bg-background p-2"
              />
            </label>
            <label className="text-sm">
              Association variant
              <input
                value={variant}
                maxLength={120}
                onChange={(e) => setVariant(e.target.value)}
                className="block w-full border border-border bg-background p-2"
              />
            </label>
            <label className="text-sm">
              Reference source
              <input
                value={source}
                maxLength={300}
                onChange={(e) => setSource(e.target.value)}
                className="block w-full border border-border bg-background p-2"
              />
            </label>
            <label className="text-sm">
              Athlete pseudonym
              <input
                value={athletePseudonym}
                maxLength={80}
                onChange={(e) => setAthletePseudonym(e.target.value)}
                className="block w-full border border-border bg-background p-2"
              />
            </label>
            <label className="text-sm">
              Draft kata target
              <select
                value={draftKata}
                onChange={(e) => setDraftKata(e.target.value)}
                className="block w-full border border-border bg-background p-2"
              >
                {kataTargets.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              View
              <select
                value={view}
                onChange={(e) => setView(e.target.value as typeof view)}
                className="block w-full border border-border bg-background p-2"
              >
                <option>front</option>
                <option>side</option>
                <option>oblique</option>
              </select>
            </label>
          </div>
          <button className={control + " mt-3"} onClick={exportDraft}>
            Export unreviewed reference draft
          </button>
          <label className="mt-3 block text-sm">
            Inspect an unreviewed draft JSON
            <input
              type="file"
              accept="application/json"
              onChange={async (e) => {
                const file = e.target.files?.[0],
                  current = epoch.current;
                if (!file || file.size > 1024 * 1024) {
                  setDraftState("Choose a JSON file up to 1 MB.");
                  return;
                }
                try {
                  const text = await file.text();
                  if (current !== epoch.current) return;
                  const parsed = referenceSchema.safeParse(JSON.parse(text));
                  setDraftState(
                    parsed.success
                      ? `Valid unreviewed ${parsed.data.kata} draft: ${parsed.data.frames.length} samples. Guided mode remains unavailable.`
                      : "Draft schema/provenance validation failed.",
                  );
                } catch {
                  if (current === epoch.current)
                    setDraftState("Draft could not be read.");
                }
              }}
            />
          </label>
          <p role="status" className="mt-2 text-sm">
            {draftState}
          </p>
        </details>
      )}
      <section
        className="mt-6 border-t border-border pt-5"
        aria-label="Session observations"
      >
        <h3 className="text-xl font-bold">Movement and feedback timeline</h3>
        <p className="mt-2 text-sm">
          Only completed temporal observations are counted. Named technique
          classification and kata progression are unavailable without qualified
          references.
        </p>
        <ol className="mt-3 space-y-2 text-sm">
          {(report?.events ?? session.current?.events ?? [])
            .slice(-12)
            .map((e) => (
              <li key={e.id}>
                {(e.start / 1000).toFixed(1)}–{(e.end / 1000).toFixed(1)} s ·{" "}
                {e.side} {e.techniqueId} · provisional heuristic · visibility{" "}
                {Math.round(e.visibilityCoverage * 100)}%
              </li>
            ))}
        </ol>
        <details className="mt-3">
          <summary>Feedback history</summary>
          {feedback.map((f) => (
            <p key={f.timestamp} className="mt-2 text-sm">
              {f.ruleId}: {f.message} (visible coverage{" "}
              {Math.round(f.evidence * 100)}%)
            </p>
          ))}
        </details>
      </section>
      {report && (
        <section
          className="mt-6 rounded-lg border border-border p-4"
          aria-labelledby="live-report"
        >
          <h3 id="live-report" className="text-xl font-bold">
            Actual session report
          </h3>
          <p className="mt-3 text-sm">
            {(report.durationMs / 1000).toFixed(1)} seconds active ·{" "}
            {(report.validObservedMs / 1000).toFixed(1)} seconds bounded
            observed intervals · {Math.round(report.trackingCoverage * 100)}%
            valid samples · {report.inferenceFps.toFixed(1)} measured inference
            FPS
          </p>
          <p className="mt-2 text-sm">
            Metric {report.metricVersion} · practice score null / score coverage
            0% · reference unavailable. No pose trajectories are included in the
            summary.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              className={control}
              onClick={() => exportJson("athlix-live-session.json", report)}
            >
              Download session summary
            </button>
            <button
              className={control}
              disabled={
                !token ||
                previousReportOwner.current !== account?.id ||
                report.durationMs < 60000 ||
                saveState === "Saving…"
              }
              onClick={() => void save()}
            >
              Save private training summary
            </button>
          </div>
          <p role="status" className="mt-3 text-sm">
            {saveState ||
              "Saving needs the same signed-in account and at least one minute of practice; raw video/poses are never saved to the journal."}
          </p>
        </section>
      )}
    </section>
  );
}
