import type { Event } from "./engine";
/** Replaceable temporal model boundary. No trained weights are bundled/enabled. */
export interface TemporalClassifier {
  readonly method: string;
  readonly modelVersion: string;
  classify(
    window: readonly { timestamp: number; features: readonly number[] }[],
  ): Promise<Event | null>;
  close(): void;
}
export const trainedClassifierStatus = {
  available: false,
  reason:
    "No permissioned labeled dataset, model artifact or athlete-disjoint evaluation supplied.",
} as const;
// A future ONNX Runtime Web adapter must verify a pinned artifact hash, input
// metric version, class map, evaluation manifest and rejection policy here.
// Never substitute an untrained model or report heuristic confidence as calibrated.
