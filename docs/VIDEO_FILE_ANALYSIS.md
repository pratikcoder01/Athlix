# Video-file analysis on this device

Open `/kata` → **Upload Analysis** → **On this device**. Select a video and choose
**Analyze video on this device**. No sign-in, camera permission or hosted Python
processor is needed for this path. The app and pinned model assets still need
to be available in the browser. This is the default video-file option.

Use an MP4 or WebM that the browser can decode; H.264 MP4 is a useful compatibility
choice. MOV support depends on its codec/browser. AVI remains available through
the separate server option. The file limit is 25 MiB, duration 60 seconds,
dimensions at most 1920 on either side and 1920 × 1080 pixels overall, including
portrait 1080 × 1920. Unreadable duration, incompatible codecs and invalid files
produce an error; they never produce a fabricated successful report.

The analyzer pauses the preview, seeks sequentially in media time at up to ten
samples per second (maximum 600), and submits each actual decoded frame to the
same pinned MediaPipe worker used by live analysis. Processing is bounded to one
inference/transferable bitmap at a time and 640 pixels on the longest image side.
GPU/CPU fallback and asset verification are shared. A slow device may take longer
than the clip duration. Cancellation releases the model and stops further work.
Fast movements can fall between sampled frames; no full-rate capture or human
recognition accuracy is implied.

Play or seek the completed video to inspect the nearest sample within 150 ms.
The skeleton accounts for video letterboxing and pixel ratio. Angles and broad
temporal observations use `vision-2d-body-v1`; the existing server analyzer has
its own observation semantics and is not silently relabeled as this version.
Tracking coverage reports samples with sufficient full-body observation. It is
not technique accuracy. A blank/occluded video can complete with zero observed
poses, no movement labels and a null practice score. Named recognition, guided
comparison, force, calibrated speed, injury assessment and official judging
remain unavailable pending appropriate evidence.

## Privacy and cleanup

The selected file uses a local Blob URL. Video frames and up to 600 sampled pose
observations remain in tab memory for playback. No file, frame or trajectory is
sent to Express, Render, an AI provider or MongoDB by on-device analysis. Normal
application session requests and same-origin SDK/WASM/model downloads still run.
Clear, replacing the file, leaving the mode, account/role changes and unmounting
cancel work, discard observations and revoke the Blob URL. Cancelled or stale
operations cannot publish a late report into a new file/account view.

**Download video summary** is an explicit user action. Its JSON contains actual
aggregate measurements, versions, broad events, angle ranges and limitations;
it excludes the source video and pose trajectories. It does not automatically
create a journal record or establish qualified coaching approval.

## Existing server option

Choose **Server analysis** explicitly to use the original authenticated upload,
consent, request UUID/retry, private ownership, result polling, deletion and
FastAPI resource limits. That path still needs a configured, running CV service.
The page checks authenticated `/api/cv/availability` before enabling that option.
An unconfigured processor, an older API without this endpoint, or a failed check
leaves server analysis disabled while local analysis remains available. If server
processing fails after selection, **Use this video on my device** carries the
selected file into the local workspace; choose **Analyze video on this device**
to start. No second upload or file selection is needed. This configuration check
does not guarantee upstream service health.
The browser path never silently uploads a file when local decoding fails.
No paid service, backend secret or deployment-protection change is required to
enable the default on-device option. The existing paid Render CV template is
not deployed by these changes.

To reconnect Render for separate service inspection, connect the Render app in
Codex, sign in to the ATHLIX account and choose its workspace. The CLI alternative
is `render login`: open the fresh URL printed by that running command, approve
it before it expires, then verify with `render services --output json`. Expired
device links cannot be reused. Never paste account passwords or API keys into
chat. Connecting an account does not itself authorize a paid hosting change.

## Verification

`vision-file.test.cjs` tests file/metadata bounds, sequential media timestamps,
empty observation semantics, cancellation, local summary privacy and lookup gaps.
`file-kata-e2e.cjs` runs the real pinned model against a decoded non-person WebM
fixture and checks zero invented poses/scores, no CV requests or camera access,
summary download, codec errors, cancellation, mode/account cleanup, responsive
layout and accessibility. The original server-upload retry/consent test now
selects its explicit server option. These checks are software/runtime evidence;
human karate accuracy and physical mobile-browser qualification remain separate.
