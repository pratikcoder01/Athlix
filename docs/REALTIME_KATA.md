# Browser live kata observations

Open `/kata` → **Live Analysis** → Start camera. Camera access requires HTTPS
(loopback is allowed by browsers). Stop before changing devices. Keep shoulders,
wrists, hips, ankles and feet inside the guide for eight consecutive samples,
then Begin practice. Pause disables tracks; Stop ends them and releases the model.
Switching back to Upload Analysis also releases the live camera. Video files
default to [on-device analysis](VIDEO_FILE_ANALYSIS.md). The explicitly selected
Server analysis option retains existing consent, authentication and isolated
FastAPI processing.

## Runtime and privacy

`camera.ts` schedules one model call/transferable bitmap at a time, bounded to
640 pixels across and at most 15 scheduled calls/s in the worker, or 5/s in the
main-thread fallback. These are caps, not promised throughput. Model work runs in
the classic worker where supported; GPU initialization falls back to CPU/WASM.
The SDK is pinned at `0.10.32` for its compatible VIDEO/worker API (it is not a
claim to be the registry's latest release). `asset-lock.json` pins SDK/WASM bytes
and the existing Heavy float16/1 model. `npm run build` provisions and verifies
these public assets; it needs network access on a clean model cache. Model size
is approximately 30 MB and downloads only when the user starts the camera.
Assets are served from the frontend origin, not a mutable CDN. License and
provenance are in `client/public/vision/NOTICE.md` and `APACHE-2.0.txt`.

Actual inference timing remains visible even when results exceed the 500 ms
freshness budget. Stale geometry stays hidden. Three GPU calls in succession
over 400 ms trigger an automatic CPU/WASM switch; a persistently slow device
continues to show a degraded-state message rather than fabricated observations.
Session inference counts/timing include these calls, and tracking coverage uses
all completed session inferences as its denominator.

Frames never leave the device through the live module. There is no MediaRecorder,
frame upload endpoint, camera telemetry upload, external paid AI request or
automatic media retention in live mode. Normal application session/notification
requests still run. Browser speech is opt-in; its platform speech implementation
may use an operating-system/browser service. Camera frames are not passed to it.
Summary exports are explicit downloads. A signed-in owner can save a summary to
the existing private training journal after at least one minute; whole minutes
are rounded down. UUID request IDs retain existing server idempotency checks.
Journal notes contain no trajectories or raw footage. Reference drafts are local
sensitive pose features, limited to 600 samples, with explicit consent and export.
Account/role changes clear retained drafts, reports and camera state.

## Observation semantics

Metric version: `vision-2d-body-v1`. Live angles use aspect-corrected 2D coordinates,
not MediaPipe z values as calibrated distances. Reliable torso size normalizes
stance and displacement ratios. Finite values, visibility/presence, occlusion,
zero-length limbs, gaps and orientation changes are checked before observations.
EMA smoothing uses a 100 ms time constant, resetting on long gaps/view changes.
Missing joints are suppressed instead of carried forward. Overlays account for
contain letterboxing, device pixel ratio and mirroring; anatomical labels keep
the model's original left/right indexes.

The temporal FSM reports provisional arm-motion, leg-motion or unknown events.
Its engineering gates (speed onset .8 torso lengths/s, quiet below .25 for 150 ms,
excursion 25 degrees, displacement .25 torso lengths, maximum event 2.5 s,
600 ms cooldown) reject small/static movements and duplicate events. These are
unreviewed debounce parameters, not karate form standards or calibrated confidence.
Perspective, camera movement and clothing can change observations. Stability is
a camera-space body-center change proxy, not center of mass or weight distribution.
Asymmetry is observable but is not automatically an error. No force, impact,
calibrated physical velocity, injury prediction or official judging is claimed.

Observed-component scoring excludes null/invalid components and suppresses totals
below the configured coverage threshold. The live release has no approved quality
reference, so all coaching-quality component scores and the overall score remain
null, with 0% score coverage. Tracking visibility coverage is a separate quantity.
Feedback currently gives measured full-body camera placement guidance, with a
rule ID, evidence, expiry, cooldown and deduplication. It does not invent stance
or timing corrections without an approved reference.

## References and model readiness

Heian Shodan is shown as unavailable. No reference sequence is fabricated.
The 19 Shotokan taxonomy entries are extension targets, not enabled labels.
English terminology is cross-checked against [JKA Shotokan Brisbane](https://jkashotokanbrisbane.com/karate-terminology/)
and [JKS North Shore](https://shotokan.net.nz/shotokan-terminology/); terminology
does not establish technique thresholds or qualified instructor review.

Coach/admin UI access enables only local draft collection. Imports validate a
strict unreviewed schema and cannot set an approved status or activate coaching.
The draft stores normalized elbow/knee feature trajectories, model/metric version,
kata, association variant, camera view, source and permission reference. It does
not establish that the account is a qualified instructor or that consent is valid.
Independent approval, source review, retention policy and permission checks are
required before adding a trusted bundled reference. No server publication route
or privileged review flag is introduced.

Bounded DTW and online alignment utilities are independently testable. Alignment
keeps geometry distance separate from timing offset. Tracking loss marks alignment
uncertain and requires restart instead of inventing missing movements/completion.
Missing/unexpected technique evaluation, guided progression/completion and coaching
acceptance thresholds remain unavailable pending real reviewed annotations.
`classifier.ts` defines the replaceable model boundary; no trained model is enabled.
A small temporal centroid research baseline is reproducible offline; it is not a
trained neural classifier bundled with ATHLIX. TCN/GRU/transformer and ONNX Runtime
Web selection/export require a legitimate dataset and measured device/evaluation
evidence; no comparison result or ONNX compatibility is asserted without them.

See [the offline collection/evaluation workflow](../cv-service/evaluation/TEMPORAL.md).
Numeric unit fixtures and a blank browser camera prove software behavior/runtime,
not human accuracy. Physical iOS Safari/Android Chrome, consented athlete clips,
instructor agreement, disjoint athlete evaluation and release approval are still
required before coaching-quality or universal mobile compatibility claims.
