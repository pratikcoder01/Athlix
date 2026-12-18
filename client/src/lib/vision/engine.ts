/** Camera-space observations, never calibrated physical measurements or judging scores. */
export const METRIC_VERSION = "vision-2d-body-v1";
export const DEFAULT_MOTION_RULES = {
  onset: 0.8,
  quiet: 0.25,
  quietMs: 150,
  maxMs: 2500,
  cooldownMs: 600,
  excursion: 25,
  displacement: 0.25,
};
export type Point = {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
  presence?: number;
};
export type Event = {
  id: string;
  techniqueId: "arm-motion" | "leg-motion" | "unknown";
  start: number;
  end: number;
  side: "left" | "right";
  method: "provisional-temporal-fsm-v1";
  confidence: number;
  confidenceKind: "heuristic";
  visibilityCoverage: number;
  evidence: { excursionDegrees: number; displacementBodyLengths: number };
};
export type Metrics = {
  timestamp: number;
  coverage: number;
  calibrated: boolean;
  angles: Record<string, number | null>;
  stanceWidth: number | null;
  torsoInclination: number | null;
  shoulderAlignment: number | null;
  hipAlignment: number | null;
  guardProxy: number | null;
  center: { x: number; y: number } | null;
  stabilityProxy: number | null;
  relativeVelocity: number | null;
  symmetryDifference: number | null;
  movementVariation: number | null;
  transitionDurationMs: number | null;
  points: (Point | null)[];
  event: Event | null;
};
export const JOINTS = {
  left_elbow: [11, 13, 15],
  right_elbow: [12, 14, 16],
  left_knee: [23, 25, 27],
  right_knee: [24, 26, 28],
  left_hip: [11, 23, 25],
  right_hip: [12, 24, 26],
  left_shoulder: [23, 11, 13],
  right_shoulder: [24, 12, 14],
} as const;
export const CONNECTIONS = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
  [27, 29],
  [29, 31],
  [27, 31],
  [28, 30],
  [30, 32],
  [28, 32],
];
const required = [
  11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32,
];
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export function angle(a: number[], b: number[], c: number[]): number | null {
  if (
    [a, b, c].some((p) => p.length !== 3 || p.some((v) => !Number.isFinite(v)))
  )
    return null;
  const u = a.map((v, i) => v - b[i]),
    v = c.map((x, i) => x - b[i]);
  const normU = Math.hypot(...u),
    normV = Math.hypot(...v),
    length = normU * normV;
  if (!Number.isFinite(length) || Math.min(normU, normV) < 1e-8) return null;
  return (
    (Math.acos(
      Math.max(
        -1,
        Math.min(1, u.reduce((s, x, i) => s + x * v[i], 0) / length),
      ),
    ) *
      180) /
    Math.PI
  );
}
export function observedScore(
  components: { score: number | null; weight: number }[],
  minimumCoverage = 0.6,
) {
  const total = components.reduce(
    (s, c) => s + (Number.isFinite(c.weight) && c.weight > 0 ? c.weight : 0),
    0,
  );
  const usable = components.filter(
    (c) =>
      c.score !== null &&
      Number.isFinite(c.score) &&
      c.score >= 0 &&
      c.score <= 100 &&
      Number.isFinite(c.weight) &&
      c.weight > 0,
  );
  const weight = usable.reduce((s, c) => s + c.weight, 0),
    coverage = total ? weight / total : 0;
  return {
    score:
      weight && coverage >= minimumCoverage
        ? usable.reduce((s, c) => s + c.score! * c.weight, 0) / weight
        : null,
    coverage,
    metricVersion: METRIC_VERSION,
  };
}
export class PoseEngine {
  private smoothed: (Point | null)[] = [];
  private previous: Metrics | null = null;
  private calibration = 0;
  private aspect = 0;
  private lastEvent = -Infinity;
  private motion: {
    start: number;
    quiet: number | null;
    side: "left" | "right";
    kind: "arm-motion" | "leg-motion";
    joint: string;
    origin: Point;
    initial: number;
    excursion: number;
    displacement: number;
    coverage: number;
  } | null = null;
  readonly ranges: Record<string, { min: number; max: number }> = {};
  readonly window: { timestamp: number; features: number[] }[] = [];
  private amplitudes = new Map<string, number[]>();
  constructor(
    readonly visibility = 0.75,
    readonly smoothingTimeMs = 100,
    readonly rules = { ...DEFAULT_MOTION_RULES },
  ) {
    if (
      !Number.isFinite(visibility) ||
      visibility < 0 ||
      visibility > 1 ||
      !Number.isFinite(smoothingTimeMs) ||
      smoothingTimeMs <= 0 ||
      Object.values(rules).some((v) => !Number.isFinite(v) || v <= 0) ||
      rules.quiet >= rules.onset ||
      rules.maxMs <= rules.quietMs
    )
      throw Error("Invalid provisional observation configuration");
  }
  resetTemporal() {
    this.window.length = 0;
    this.smoothed = [];
    this.previous = null;
    this.calibration = 0;
    this.motion = null;
    this.aspect = 0;
  }
  process(raw: unknown, timestamp: number, aspect = 1): Metrics | null {
    if (
      !Number.isFinite(timestamp) ||
      timestamp < 0 ||
      !Number.isFinite(aspect) ||
      aspect <= 0 ||
      aspect > 5
    )
      return null;
    if (this.previous && timestamp <= this.previous.timestamp) return null;
    const gap = this.previous ? timestamp - this.previous.timestamp : 0;
    if (gap > 500 || Math.abs(aspect - this.aspect) > 0.05)
      this.resetTemporal();
    this.aspect = aspect;
    const alpha = gap > 0 ? 1 - Math.exp(-gap / this.smoothingTimeMs) : 1;
    const points: (Point | null)[] = Array.from({ length: 33 }, (_, i) => {
      const p =
        Array.isArray(raw) && raw.length === 33 ? (raw[i] as Point) : undefined;
      if (
        !p ||
        ![p.x, p.y, p.visibility, p.presence ?? 1].every(Number.isFinite) ||
        Math.abs(p.x) > 3 ||
        Math.abs(p.y) > 3 ||
        p.visibility! < this.visibility ||
        (p.presence ?? 1) < this.visibility
      ) {
        this.smoothed[i] = null;
        return null;
      }
      const old = this.smoothed[i];
      const next = {
        x: old ? old.x + alpha * (p.x - old.x) : p.x,
        y: old ? old.y + alpha * (p.y - old.y) : p.y,
        visibility: p.visibility,
        presence: p.presence,
      };
      this.smoothed[i] = next;
      return next;
    });
    const coverage = required.filter((i) => points[i]).length / required.length;
    const full = required.every(
      (i) =>
        points[i] &&
        points[i]!.x > 0.02 &&
        points[i]!.x < 0.98 &&
        points[i]!.y > 0.02 &&
        points[i]!.y < 0.98,
    );
    this.calibration = full ? this.calibration + 1 : 0;
    const at = (i: number) =>
      points[i] ? { ...points[i]!, x: points[i]!.x * aspect } : null;
    const midpoint = (a: Point | null, b: Point | null) =>
      a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;
    const shoulders = midpoint(at(11), at(12)),
      hips = midpoint(at(23), at(24));
    const scale = shoulders && hips ? distance(shoulders, hips) : 0;
    const reliable = scale > 0.04;
    const angles: Metrics["angles"] = {};
    for (const [name, ids] of Object.entries(JOINTS)) {
      const joints = ids.map(at);
      angles[name] =
        reliable && joints.every(Boolean)
          ? angle(
              ...(joints.map((p) => [p!.x, p!.y, 0]) as [
                number[],
                number[],
                number[],
              ]),
            )
          : null;
      if (angles[name] !== null) {
        const r = this.ranges[name];
        this.ranges[name] = {
          min: Math.min(r?.min ?? Infinity, angles[name]!),
          max: Math.max(r?.max ?? -Infinity, angles[name]!),
        };
      }
    }
    const normalized = (i: number) =>
      reliable && hips && at(i)
        ? { x: (at(i)!.x - hips.x) / scale, y: (at(i)!.y - hips.y) / scale }
        : null;
    const center =
      hips && reliable ? { x: hips.x / scale, y: hips.y / scale } : null;
    const dt = this.previous ? (timestamp - this.previous.timestamp) / 1000 : 0;
    const centerChange =
      center && this.previous?.center && dt > 0 && dt <= 0.5
        ? distance(center, this.previous.center)
        : null;
    const left = at(27),
      right = at(28);
    const out: Metrics = {
      timestamp,
      coverage,
      calibrated: this.calibration >= 8,
      angles,
      points,
      event: null,
      movementVariation: null,
      transitionDurationMs: null,
      stanceWidth:
        reliable && left && right ? distance(left, right) / scale : null,
      torsoInclination:
        reliable && shoulders && hips
          ? (Math.atan2(
              Math.abs(shoulders.x - hips.x),
              Math.abs(shoulders.y - hips.y),
            ) *
              180) /
            Math.PI
          : null,
      shoulderAlignment:
        reliable && at(11) && at(12)
          ? Math.abs(at(11)!.y - at(12)!.y) / scale
          : null,
      hipAlignment:
        reliable && at(23) && at(24)
          ? Math.abs(at(23)!.y - at(24)!.y) / scale
          : null,
      guardProxy:
        reliable && at(15) && at(16) && shoulders
          ? ((at(15)!.y <= shoulders.y ? 1 : 0) +
              (at(16)!.y <= shoulders.y ? 1 : 0)) /
            2
          : null,
      center,
      stabilityProxy: centerChange,
      relativeVelocity: centerChange !== null ? centerChange / dt : null,
      symmetryDifference:
        angles.left_elbow !== null && angles.right_elbow !== null
          ? Math.abs(angles.left_elbow - angles.right_elbow)
          : null,
    };
    // Engineering onset/debounce thresholds are provisional, not karate-form ideals.
    if (reliable && coverage >= 0.8 && dt > 0 && dt <= 0.5 && this.previous) {
      const candidates = (
        [
          ["left", "arm-motion", 15, "left_elbow"],
          ["right", "arm-motion", 16, "right_elbow"],
          ["left", "leg-motion", 27, "left_knee"],
          ["right", "leg-motion", 28, "right_knee"],
        ] as const
      )
        .map(([side, kind, index, joint]) => {
          const p = normalized(index),
            prior = this.previous!.points[index],
            priorHip = this.previous!.points[23],
            priorHip2 = this.previous!.points[24];
          const previousPoint =
            prior && priorHip && priorHip2
              ? {
                  x:
                    (prior.x * aspect -
                      ((priorHip.x + priorHip2.x) * aspect) / 2) /
                    scale,
                  y: (prior.y - (priorHip.y + priorHip2.y) / 2) / scale,
                }
              : null;
          return {
            side,
            kind,
            index,
            joint,
            p,
            speed: p && previousPoint ? distance(p, previousPoint) / dt : 0,
          };
        })
        .sort((a, b) => b.speed - a.speed);
      const fastest = candidates[0];
      if (
        !this.motion &&
        timestamp - this.lastEvent > this.rules.cooldownMs &&
        fastest.p &&
        fastest.speed > this.rules.onset &&
        angles[fastest.joint] !== null
      )
        this.motion = {
          start: timestamp,
          quiet: null,
          side: fastest.side,
          kind: fastest.kind,
          joint: fastest.joint,
          origin: fastest.p,
          initial: angles[fastest.joint]!,
          excursion: 0,
          displacement: 0,
          coverage,
        };
      const motion = this.motion;
      if (motion) {
        const candidate = candidates.find(
          (c) => c.side === motion.side && c.kind === motion.kind,
        )!;
        if (!candidate.p || angles[motion.joint] === null) this.motion = null;
        else {
          motion.coverage = Math.min(motion.coverage, coverage);
          motion.excursion = Math.max(
            motion.excursion,
            Math.abs(angles[motion.joint]! - motion.initial),
          );
          motion.displacement = Math.max(
            motion.displacement,
            distance(candidate.p, motion.origin),
          );
          motion.quiet =
            candidate.speed < this.rules.quiet
              ? (motion.quiet ?? timestamp)
              : null;
          if (
            (motion.quiet !== null &&
              timestamp - motion.quiet >= this.rules.quietMs) ||
            timestamp - motion.start > this.rules.maxMs
          ) {
            const accepted =
              timestamp - motion.start >= this.rules.quietMs &&
              timestamp - motion.start <= this.rules.maxMs &&
              motion.excursion >= this.rules.excursion &&
              motion.displacement >= this.rules.displacement;
            out.event = {
              id: `${motion.start}-${timestamp}`,
              techniqueId: accepted ? motion.kind : "unknown",
              start: motion.start,
              end: timestamp,
              side: motion.side,
              method: "provisional-temporal-fsm-v1",
              confidence: accepted ? Math.min(0.85, motion.coverage) : 0,
              confidenceKind: "heuristic",
              visibilityCoverage: motion.coverage,
              evidence: {
                excursionDegrees: motion.excursion,
                displacementBodyLengths: motion.displacement,
              },
            };
            this.lastEvent = timestamp;
            out.transitionDurationMs = timestamp - motion.start;
            if (accepted) {
              const key = motion.kind + motion.side,
                values = [
                  ...(this.amplitudes.get(key) ?? []).slice(-9),
                  motion.displacement,
                ];
              this.amplitudes.set(key, values);
              if (values.length >= 3) {
                const mean = values.reduce((s, v) => s + v, 0) / values.length;
                out.movementVariation =
                  Math.sqrt(
                    values.reduce((s, v) => s + (v - mean) ** 2, 0) /
                      values.length,
                  ) / mean;
              }
            }
            this.motion = null;
          }
        }
      }
    } else this.motion = null;
    const features = [
      "left_elbow",
      "right_elbow",
      "left_knee",
      "right_knee",
    ].map((k) => angles[k]);
    if (features.every((v) => v !== null)) {
      this.window.push({ timestamp, features: features.map((v) => v! / 180) });
      if (this.window.length > 60) this.window.shift();
    } else this.window.length = 0;
    this.previous = out;
    return out;
  }
}

export type Feedback = {
  ruleId: string;
  severity: "warning" | "info";
  message: string;
  evidence: number;
  reference: number;
  confidence: number;
  timestamp: number;
  expires: number;
};
export class FeedbackQueue {
  private last = new Map<string, number>();
  update(metrics: Metrics): Feedback | null {
    const id = "camera-full-body";
    if (
      metrics.coverage >= 1 ||
      metrics.timestamp - (this.last.get(id) ?? -Infinity) < 3000
    )
      return null;
    this.last.set(id, metrics.timestamp);
    return {
      ruleId: id,
      severity: "warning",
      message:
        "Keep your full body, wrists and feet visible. Move the camera back if needed.",
      evidence: metrics.coverage,
      reference: 1,
      confidence: 1,
      timestamp: metrics.timestamp,
      expires: metrics.timestamp + 3000,
    };
  }
}
