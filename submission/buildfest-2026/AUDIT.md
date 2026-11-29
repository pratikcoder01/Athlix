# Repository and hosted audit — 29 November 2026

Reviewed README, feature status, verification history, AI evaluation/security,
architecture, operations, tournament policy and CV pose/geometry/overlay source.
Baseline is main `6e31fb2`, not a fresh hackathon-only repository. No historical
attribution, commits or development dates were rewritten.

## Reliability findings

- Frontend and official assets were previously live verified at the baseline.
- Current unauthenticated host probe reached the frontend but timed out on API
  health/CORS. A bounded retry passed all five health/readiness/CORS/document
  contracts. This supports a transient/cold-start risk, not a proven root cause.
- Hosted private CV inference is not established by the Node readiness endpoint.
  No authenticated production video was submitted during this increment.
- Existing analyzer already supplies synchronized overlay, frame/time controls
  and movement charts. Added current-frame angles/visibility and a local report
  without changing uploads, calculations, consent, identity or result retention.
- Public sample remains independent of optional CV hosting; it is authored
  geometry, never passed off as measured inference or human footage.
- Authentication/role/ownership guarantees remain in the original API path;
  sample interactions use memory only. No payments, privileged demo route,
  secret, database or hosting-plan changes are included.

## Competition and evaluation

Owner reports both organizer approval and permissioned footage are available.
The actual reference and clip/path are awaited. The organizer listing was found
and checked; sources and the required two-platform process are in SUBMISSION_FIELDS.md. A submission eligibility
claim must be tied to the organizer's actual approval and permitted period.
No human-labeled benchmark, customer interview outcomes, demo recording or
measured Lighthouse result has been supplied or fabricated.

## Deployment boundary

Review branch `feat/buildfest-2026-showcase`, targeting main. Existing Vercel
preview automation may build this source; production approval from the earlier
branding release does not authorize this increment. Normal deployment uses the
existing reviewed auth/API origin and Firebase configuration. No new environment
variables, database migrations or backend deployment are required for these UI
changes. A real CV demonstration separately needs its private service ready and
a consented clip with actual reproducible outputs.
