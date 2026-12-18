/** Bounded online subsequence alignment utility. The UI has no approved reference;
 * this utility cannot grant review authority or enable a guided mode. */
export type ReferenceFrame = { timestamp: number; features: number[] };
export class OnlineAlignment {
  private row: number[];
  private samples = 0;
  private position = 0;
  private last = -1;
  private lost = false;
  constructor(
    private reference: ReferenceFrame[],
    private band = 40,
  ) {
    if (
      reference.length < 2 ||
      reference.length > 600 ||
      band < 1 ||
      band > 100 ||
      reference.some(
        (f, i) =>
          !Number.isFinite(f.timestamp) ||
          f.timestamp < 0 ||
          (i > 0 && f.timestamp <= reference[i - 1].timestamp) ||
          f.features.length !== 4 ||
          f.features.some((v) => !Number.isFinite(v)),
      )
    )
      throw Error("Invalid alignment reference");
    this.row = Array(reference.length + 1).fill(Infinity);
    this.row[0] = 0;
  }
  update(timestamp: number, features: number[] | null) {
    if (!Number.isFinite(timestamp) || timestamp <= this.last) return null;
    const gap = this.last >= 0 && timestamp - this.last > 500;
    this.last = timestamp;
    if (
      gap ||
      !features ||
      features.length !== 4 ||
      features.some((v) => !Number.isFinite(v))
    ) {
      this.lost = true;
      return {
        progress: null,
        geometryDistance: null,
        timingOffsetMs: null,
        uncertain: true,
        complete: false,
      };
    }
    // Tracking loss breaks alignment. Explicit restart prevents inventing skipped moves.
    if (this.lost)
      return {
        progress: null,
        geometryDistance: null,
        timingOffsetMs: null,
        uncertain: true,
        complete: false,
      };
    const next = Array(this.reference.length + 1).fill(Infinity);
    this.samples++;
    const low = Math.max(1, this.position - this.band),
      high = Math.min(this.reference.length, this.position + this.band);
    for (let j = low; j <= high; j++) {
      const distance = Math.hypot(
        ...features.map((v, k) => v - this.reference[j - 1].features[k]),
      );
      next[j] = distance + Math.min(this.row[j], next[j - 1], this.row[j - 1]);
    }
    let best = this.position + 1;
    for (let j = Math.max(1, this.position + 1); j <= high; j++)
      if (next[j] < next[best]) best = j;
    this.row = next;
    if (!Number.isFinite(next[best]))
      return {
        progress: null,
        geometryDistance: null,
        timingOffsetMs: null,
        uncertain: true,
        complete: false,
      };
    this.position = Math.max(this.position, best - 1);
    const distance = next[best] / this.samples;
    return {
      progress: best / this.reference.length,
      geometryDistance: distance,
      timingOffsetMs: timestamp - this.reference[best - 1].timestamp,
      uncertain: true,
      complete: false,
    };
    // Distance is not a quality/confidence probability. Approved acceptance ranges
    // and independent completion annotations must be supplied before certification.
  }
}
