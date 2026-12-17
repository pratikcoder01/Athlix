# Vision 2.0 repository audit

Authoritative implementation base: `c01001ec72b0604d205e13cf9fa24b8db327b3cd`
from fetched `origin/main`. Initial checkout was the clean showcase branch at
`256ee3d`; it is preserved. New work uses `feat/athlix-realtime-kata-ai`.
477 tracked files were inventoried. Full graph, last 30 commit stats and kata/
analyzer/pose/demo history were recorded in private task logs before code edits.
No applicable AGENTS.md was found. User-requested main/feature branch workflow
takes precedence over CONTRIBUTING.md's older develop/feature convention.

## Architecture and reusable implementation

- Next15/React19 client, shared BrandLogo/Navbar/Footer and local fonts.
- `client/src/app/kata/page.tsx`: consented bounded upload, account-change cleanup,
  result polling, video playback, charts and observation export.
- `components/kata/WebcamRecorder.tsx`: records video for upload; it does not run
  live inference. `VideoOverlay.tsx` and `FrameInspector.tsx` display sampled results.
- `/demo` is explicitly synthetic and `/showcase` describes engineering evidence.
- Express `routes/cvRoutes.ts` and `controllers/cvController.ts` authenticate before
  multipart handling, derive owners, bound requests and proxy to private Python.
- `trainingController.ts`, `trainingPolicy.ts`, `client/src/lib/trainingApi.ts`:
  owner-only, versioned/idempotent journals; can save a user-approved summary.
- FastAPI `main.py`, `task_store.py`, `video_safety.py`: bounded single-instance
  admission, private SQLite results, isolation, TTL and temporary-media cleanup.
- `cv/pose_detector.py`, `cv/geometry.py`, `cv/rule_engine.py`: MediaPipe VIDEO mode,
  finite geometry, visibility filtering and provisional observed-component heuristics.
- `provision_model.py`/`model-manifest.json`: versioned Heavy asset, exact bytes/
  SHA256 and model-card Apache2 license statement. No request-time mutable download.
- Existing Docker/Compose/Render templates enforce private service credentials,
  non-root bounded workers and explicit model provisioning. Deployment is not
  authorized by a template; no hosting-plan change is needed for browser inference.

## Evidence and debt

Baseline run [46269598331](https://github.com/pratikcoder01/Athlix/actions/runs/46269598331)
is completed/success at c01001e (JS141367284551/Python141367284803). Historical
verification documents contain older results; they are not fresh camera or
new-source acceptance. Local baseline: 76 client tests passed; full lint and
both workspace type checks passed. No webcam hardware or human-video accuracy
benchmark was exercised by these checks. gh CLI is unavailable; GitHub connector
reads provide PR/workflow evidence. Existing warnings about Node action runtime
and npm install-script approval must not be described as application failures.

SETUP_99_PERCENT_ACCURACY.md explicitly withdraws the old unsupported accuracy
promise. Optional training/classifier utilities do not establish trained weights,
expert-reviewed references, classifier accuracy or coaching usefulness. Model
presence and blank-video inference establish execution, not domain validation.
No reviewed Heian Shodan reference, consented evaluation dataset or temporal model
is supplied. Existing pose confidence is not technique-recognition accuracy.

## Decisions and security boundaries

Implement a separate browser live module inside the existing analyzer, with
explicit Live/Upload selection. Use actual getUserMedia frames and a bounded
one-in-flight worker path, pinned same-origin SDK/WASM/model assets, finite
body-normalized metrics, monotonic timestamps, EMA smoothing and broad temporal
observations. GPU attempts may fall back to CPU. Measure actual latency/FPS.
No synthetic or prerecorded landmark substitution is permitted in live mode.
Preserve upload APIs, consent, sessions, ownership and the public synthetic demo.
Do not upload camera frames or automatically retain raw media/pose trajectories.
Exports require explicit user action; journal saves use existing authenticated
owner-scoped APIs and contain summaries only. No paid LLM or new server secret.

All named karate techniques are taxonomy targets with provisional/unreviewed
rules, not proven labels. Without approved references, provide free practice and
mark guided comparison unavailable. Suppress unobservable/unsupported scores and
specific classifications. Temporal events need onset, completion, cooldown and
unknown rejection. Reference imports require bounded schemas and provenance;
an imported 'reviewed' flag cannot itself establish instructor authority.

The supplied brief ends mid-section16 at 'Detected movement observations'. Any
further requirements are unavailable; no omitted content is invented. Remaining
acceptance includes real camera/device testing, instructor references, athlete-
disjoint human evaluation and actual deployment verification. Production merge,
secret/database changes and hosting upgrades remain separately authorized actions.

## Implemented source and verification (17 December 2026)

The implementation is in `client/src/lib/vision/`,
`client/src/components/kata/LiveAnalysis.tsx`, the existing kata page's mode switch,
`client/public/vision/pose-worker.js` and the locked asset provisioner. Engine,
camera lifecycle, reference schema/DTW/alignment and shared Python geometry tests
are added. The local offline dataset workflow is
`cv-service/evaluation/temporal.py`; it produces a disabled research centroid
artifact, not deployed neural weights. The guide documents the actual limits.

Baseline job logs were retrieved: client 76 passed, server 481 passed/1 skipped,
Firebase 8 passed, Python 40 passed. Baseline logs also contain Node punycode and
legacy url.parse deprecation warnings. Those historical green checks do not
qualify the new source.

New local checks have passed: client 92 tests; backend 429 passed/9 skipped without
its isolated Mongo/Firebase services, including a real Mongoose password-middleware
test; Python 45 tests in the existing constrained virtual environment; lint and
both type checks. The browser test runs the actual pinned worker, WASM and model
against an explicitly generated blank camera input and checks no invented person,
no frame writes, stop/restart/unmount, denial, responsive layout and axe rules.
It passed with actual GPU runtime and CPU/WASM fallback on Edge. The latter
faults GPU construction only; actual CPU model results remain unmodified.
Local browser serving uses compiled
Next HTML/chunks without a listening server, so it does not qualify dynamic SSR,
API rewrites or production hosting. Actual HTTP/service/container regressions are
delegated to the existing CI workflow, with the new browser suite included.
The Vercel build command now uses `npm run build`, so the same verified asset
provisioning lifecycle runs on a fresh hosted build instead of being skipped by
the old direct `next build` override. `predev` also provisions fresh local checkouts.
No physical camera, human karate accuracy, iOS/Android hardware, instructor
reference, trained recognition or production deployment acceptance is claimed.

An earlier PR CI attempt exposed a real degraded-device issue: software GPU
inference returned empty landmark results at roughly 590 ms/frame, above the
500 ms freshness budget. The engine correctly suppressed stale geometry but
previously suppressed its timing display as well. Timing now reports all actual
completed calls, while stale geometry remains hidden. Three consecutive GPU
calls over 400 ms trigger CPU/WASM reinitialization. Tests exercise actual GPU
construction failure and real model calls with injected compute delay; results
are never replaced. Reports distinguish fresh sample count from all inference
calls, so tracking coverage includes discarded stale results.

Current dependency advisories required a Mongoose 9.13.6 upgrade and compatible
transitive lockfile updates. Its async save hook replaces removed next-callback
middleware; ObjectId/filter types were corrected without changing owner scopes.
An unused client Mongoose dependency was removed. See the official
[Mongoose 9 migration guide](https://mongoosejs.com/docs/migrating_to_9.html).
The current full npm audit reports **0 high/critical and 3 moderate** findings in
the existing development-only ts-node-dev → rimraf → glob chain, with no npm
compatible fix reported. The production-only npm audit reports zero findings.
This is not a zero-finding full audit or a reason to weaken
the high/critical CI gate. New database runtime behavior still requires the
isolated integration checks before release. No live database/index/secret change
was made.
