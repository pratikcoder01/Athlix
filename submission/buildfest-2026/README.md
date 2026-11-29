# ATHLIX — BUILDFEST 2026 working submission

Deadline: 18 December 2026, 20:00 IST, confirmed in the organizer listing; see [submission fields and sources](SUBMISSION_FIELDS.md). Increment began 29 November 2026 from existing main `6e31fb2`. Existing history and attribution remain intact. Owner reports organizer approval and permissioned footage are available; the approval reference and actual clip are awaited. This package does not certify eligibility of the pre-existing project.

## Abstract / problem / solution

The [full submission abstract](ABSTRACT.md) preserves the owner's supplied wording. The shorter Learnix description remains in [submission fields](SUBMISSION_FIELDS.md).

ATHLIX explores a connected karate-club workflow: explainable movement observations, private athlete practice, attendance and local tournament progression. Fragmented club operations and coaching usefulness are hypotheses requiring real interviews/evaluation. The public demo turns those workflows into a three-minute interactive story with no privileged production access.

## Architecture and implementation

Next.js/React → Express/Firebase → MongoDB and authenticated Socket.IO. Consented video → authenticated proxy → private FastAPI/MediaPipe bounded worker → heuristic report → temporary-media deletion. Demo state is React memory only. See [architecture](../../docs/ARCHITECTURE.md) and [evaluation protocol](../../docs/AI_EVALUATION.md).

`/demo`: synthetic frame navigation, angle series, reference overlay and JSON report; fictional journal and attendance; deterministic karate brackets with byes, progression, final winner and reset. Brackets reuse the production pure policy. `/showcase`: problem, solution, trust boundaries, dated engineering evidence, limitations, intended users, roadmap and attribution. Real authentication, APIs and video upload security are unchanged.

## Provenance and validation limits

The pose sequence is first-party authored mathematical geometry, not human footage or measured model output. Its fixed visibility is a fixture, never recognition accuracy. No external video is bundled. A supplied consented clip must be tied to a permission record and actual reproducible analysis before replacing this fallback. No customer interviews or human-labeled benchmark results have been supplied. The existing [evaluation protocol](../../docs/AI_EVALUATION.md) defines consent, person/session splits, coach disagreement, exclusion counts and uncertainty reporting.

## Three-minute pitch and recording script

1. 0:00–0:45: Deliver the owner's [personal pitch opening](PITCH_OPENING.md), preserved verbatim. This is a rehearsal allocation, not a measured recording duration.
2. 0:45–1:25: Scrub Kata lab frames, explain the cosine-rule angle and dashed reference, download the labeled synthetic report.
3. 1:25–2:00: Show five entrants, automatic byes, winner progression and champion. Reset.
4. 2:00–2:20: Add a fictional practice session and mark attendance; show changing totals.
5. 2:20–2:45: Open technical showcase; explain secured real-product boundaries and private CV worker.
6. 2:45–3:00: State current evaluation limits and the permissioned club pilot next step.

This is a recording script, not a completed demo video.

Presenter note: until the consented clip and actual analysis outputs are integrated, describe the public pose sequence as a synthetic explanation of the calculations, not a live or recorded MediaPipe analysis. Personal experience in the opening is owner-supplied; historical contributor attribution remains in Git.

## Judge questions

- **Is this sample AI output?** No; authored geometry demonstrates the interface/calculations. Real authenticated inference uses MediaPipe.
- **What accuracy was achieved?** No human-labeled benchmark yet; runtime execution and software tests are not accuracy measurements.
- **Does public access grant organizer privileges?** No; sample changes never call production event/account writes.
- **What happens during a CV outage?** The sample stays usable independently. Real uploads retain bounded failure/timeout behavior.
- **What is the innovation?** The proposed integration of explainable movement observations and club operations, without claiming a proprietary model or research novelty.
- **Who built it and when?** Git contributor history is authoritative. This increment is logged separately; prior work is not relabeled as competition-period development.

## Deployment and remaining gates

Feature branch only; production merge/deploy requires owner authorization. Existing Vercel auth/API origin and Firebase settings are retained; no new configuration or backend/database change is required. Checkout remains disabled. Real CV service/provider acceptance, consented footage/analysis, organizer approval reference, customer validation and measured Lighthouse results must be recorded separately. Do not claim targets or evaluation outcomes without actual measurements.
