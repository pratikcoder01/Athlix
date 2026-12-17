import { z } from "zod";
const vector = z.array(z.number().finite().min(0).max(1)).length(4);
export const referenceSchema = z
  .object({
    schemaVersion: z.literal(1),
    metricVersion: z.literal("vision-2d-body-v1"),
    kata: z.string().trim().min(1).max(80),
    associationVariant: z.string().trim().min(1).max(120),
    source: z.string().trim().min(1).max(300),
    permissionReference: z.string().trim().min(1).max(200),
    cameraView: z.enum(["front", "side", "oblique"]),
    modelVersion: z.string().max(80),
    athletePseudonym: z.string().trim().min(1).max(80).optional(),
    sessionId: z.string().uuid().optional(),
    reviewStatus: z.literal("unreviewed"),
    frames: z
      .array(
        z
          .object({
            timestamp: z.number().finite().nonnegative().max(900000),
            features: vector,
          })
          .strict(),
      )
      .min(2)
      .max(600),
    annotations: z
      .array(
        z
          .object({
            start: z.number().nonnegative(),
            end: z.number().nonnegative(),
            techniqueId: z.string().trim().min(1).max(80),
          })
          .strict(),
      )
      .max(100),
  })
  .strict()
  .superRefine((r, ctx) => {
    if (
      r.frames.some(
        (f, i) => i > 0 && f.timestamp <= r.frames[i - 1].timestamp,
      ) ||
      r.annotations.some(
        (a, i) =>
          a.end <= a.start ||
          a.end > r.frames.at(-1)!.timestamp ||
          (i > 0 && a.start < r.annotations[i - 1].start),
      )
    )
      ctx.addIssue({
        code: "custom",
        message: "Timestamps/boundaries must be ordered within the recording",
      });
  });
export function dtw(a: number[][], b: number[][], band = 40): number | null {
  if (
    !Number.isInteger(band) ||
    band < 1 ||
    band > 100 ||
    !a.length ||
    !b.length ||
    a.length > 600 ||
    b.length > 600 ||
    [...a, ...b].some(
      (v) => v.length !== 4 || v.some((x) => !Number.isFinite(x)),
    )
  )
    return null;
  const rows = Array.from({ length: a.length + 1 }, () =>
    Array(b.length + 1).fill(Infinity),
  );
  rows[0][0] = 0;
  for (let i = 1; i <= a.length; i++)
    for (let j = Math.max(1, i - band); j <= Math.min(b.length, i + band); j++)
      rows[i][j] =
        Math.hypot(...a[i - 1].map((v, k) => v - b[j - 1][k])) +
        Math.min(rows[i - 1][j], rows[i][j - 1], rows[i - 1][j - 1]);
  return Number.isFinite(rows[a.length][b.length])
    ? rows[a.length][b.length] / (a.length + b.length)
    : null;
}
export const approvedReferences: readonly never[] = []; // No instructor-reviewed dataset has been supplied.
export const kataTargets = [
  "Heian Shodan",
  "Heian Nidan",
  "Heian Sandan",
  "Heian Yondan",
  "Heian Godan",
  "Tekki Shodan",
  "Bassai Dai",
  "Kanku Dai",
  "Jion",
  "Enpi",
] as const;
export const taxonomyVersion = "shotokan-targets-v1-unreviewed";
const stances = [
  "Heisoku Dachi",
  "Musubi Dachi",
  "Heiko Dachi",
  "Hachiji Dachi",
  "Zenkutsu Dachi",
  "Kokutsu Dachi",
  "Kiba Dachi",
  "Neko Ashi Dachi",
];
const movements = [
  "Oi Zuki",
  "Gyaku Zuki",
  "Choku Zuki",
  "Gedan Barai",
  "Age Uke",
  "Soto Uke",
  "Uchi Uke",
  "Shuto Uke",
  "Mae Geri",
  "Yoko Geri",
  "Mawashi Geri",
];
// Terminology only: https://jkashotokanbrisbane.com/karate-terminology/
// https://shotokan.net.nz/shotokan-terminology/ . Association variants require review.
const english: Record<string, string> = {
  "Heisoku Dachi": "Feet-together stance",
  "Musubi Dachi": "Heels-together stance, toes outward",
  "Heiko Dachi": "Parallel stance",
  "Hachiji Dachi": "Open-leg stance",
  "Zenkutsu Dachi": "Front stance",
  "Kokutsu Dachi": "Back stance",
  "Kiba Dachi": "Horse-riding stance",
  "Neko Ashi Dachi": "Cat stance",
  "Oi Zuki": "Stepping punch",
  "Gyaku Zuki": "Reverse punch",
  "Choku Zuki": "Straight punch",
  "Gedan Barai": "Downward sweep",
  "Age Uke": "Rising block",
  "Soto Uke": "Outside forearm block",
  "Uchi Uke": "Inside forearm block",
  "Shuto Uke": "Knife-hand block",
  "Mae Geri": "Front kick",
  "Yoko Geri": "Side kick",
  "Mawashi Geri": "Roundhouse kick",
};
export const techniqueRegistry = [...stances, ...movements].map((name) => ({
  id: name.toLowerCase().replaceAll(" ", "-"),
  japaneseName: name,
  englishName: english[name],
  requiredVisibleJoints: stances.includes(name)
    ? [23, 24, 25, 26, 27, 28, 29, 30, 31, 32]
    : [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28],
  cameraViews: ["front", "side"],
  phases: ["onset", "transition", "completion"],
  observableFeatures: ["body-normalized joint trajectories"],
  temporalConstraints: "Requires reviewed technique-specific annotation",
  confidenceCriteria: "Landmark visibility is not recognition accuracy",
  feedbackRules: [],
  expertReviewStatus: "unreviewed",
  limitations: [
    "Not enabled as a named classifier",
    "Pose alone cannot resolve fist rotation, contact surfaces or all association variants",
  ],
}));
