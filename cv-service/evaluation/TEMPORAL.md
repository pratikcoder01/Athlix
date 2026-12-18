# Local permissioned temporal research pipeline

No dataset or weights are supplied. Do not commit clips, names, pose trajectories,
permission documents or research exports. Keep this workspace outside Git with a
documented deletion/withdrawal process. A permission reference is an index into an
operator-controlled consent record, not proof of permission by itself.

1. A coach/admin explicitly opts into trajectory collection in Live Analysis.
   Record a real visible performance; enter source, permission, association and
   camera metadata; end practice and export the unreviewed JSON. No raw video is
   saved. Four normalized elbow/knee angles are retained, not full calibrated 3D.
2. Qualified annotators inspect the performance under the consent terms and add
   `annotations` to its JSON: actual `start`, `end` milliseconds and `techniqueId`.
   Use stable registry IDs or `unknown`, document side/view limitations separately,
   preserve model/version metadata, and retain independent review/disagreement.
   Do not change `reviewStatus` to claim approval through a self-authored flag.
3. Create `manifest.json`, an array of objects with `athleteId` (pseudonym),
   `sessionId` (unique across athletes), `permissionReference`, and a relative
   `path` to each local reference JSON. Reuse an athlete pseudonym consistently
   across sessions; do not put the same person into multiple identities.
4. From `cv-service`, run these commands against **your real local paths**:

```text
python evaluation/temporal.py ingest /private/dataset/manifest.json --output /private/dataset/segments.json
python evaluation/temporal.py split /private/dataset/segments.json --output /private/dataset/split.json
python evaluation/temporal.py validate /private/dataset/split.json
python evaluation/temporal.py train /private/dataset/split.json --distance <validation-selected-distance> --output /private/dataset/research-model.json
python evaluation/temporal.py evaluate /private/dataset/split.json --model /private/dataset/research-model.json --split validation --output /private/dataset/validation.json
python evaluation/temporal.py evaluate /private/dataset/split.json --model /private/dataset/research-model.json --split test --output /private/dataset/test.json
```

Ingestion validates provenance, finite normalized angles and ordered boundaries,
then resamples each segment to 16 ordered four-angle vectors. A deterministic
athlete-level split requires at least three people and produces train, validation
and test partitions. This minimum is a software condition, not an adequate study
size. Validation rejects athlete/session leakage. Ensure each relevant class and
camera subgroup has enough independent people before interpreting any result.

Training exports a JSON temporal centroid baseline using only training athletes.
Choose its rejection distance using validation athletes, record the selection
protocol and freeze it before opening test results. Never tune on the test set.
Evaluation reports per-class precision/recall/F1, confusion counts, rejection and
acceptance coverage, participant/observation counts and measured **offline Python**
latency. Browser camera/pose latency is a separate measured quantity. Include
annotation agreement, exclusions, camera/lighting subgroups and uncertainty
intervals in a human study; this script does not establish those automatically.

The exported artifact has `enabledForLive: false`. It cannot be imported into the
UI or silently replace the rule-based engine. It is neither a trained TCN/GRU nor
an ONNX artifact. A future browser adapter needs a pinned model hash, verified
input/class schema, unknown rejection, disjoint-athlete evaluation, reference
approval and resource/device measurements before activation. Historical scripts
under `training/` use older clip-level splitting and are not this release's
validation protocol. No accuracy result is inferred from running numeric tests.
