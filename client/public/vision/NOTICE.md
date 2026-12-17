# Browser pose runtime

Google MediaPipe Tasks Vision 0.10.32: Apache-2.0 as declared by its npm package.
SDK files are copied unchanged with their existing copyright/license headers.
The accompanying APACHE-2.0.txt contains the Apache license text.

The Pose Landmarker Heavy float16/1 asset reuses the repository's reviewed
cv-service/model-manifest.json URL, byte size and SHA256. Its linked upstream
model card states Apache-2.0. This is licensing provenance, not a claim of expert
validation or legal certification of a deployment. Source and model-card links
are retained in client/src/lib/vision/asset-lock.json.

Generated runtime files are deliberately outside Git. Before builds,
client/scripts/provision-vision.cjs checks the exact SDK version, verifies all
locked SDK/WASM bytes, and verifies the versioned model. All browser requests
are same-origin. Athlete media is never supplied to this provisioning process.
