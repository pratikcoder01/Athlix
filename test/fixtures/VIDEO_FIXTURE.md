# Blank video software fixture

`blank-pose-2s.webm` is a generated uniform-grey, non-person VP8/WebM clip:
640 × 480, 20 fps, 40 frames, 2 seconds, no audio. It is a browser decoder and
real pose-runtime negative fixture, not human karate data or a kata reference.
No pose results or scores are embedded. The actual pinned model must produce
observations from decoded pixels in the browser test.

SHA256: `13d49f8ab09fe19a912e76e1c4d549cc948053249c19006aaed11f00fa077e69`.
Size: 4692 bytes. `generate_blank_video.py` documents generation using OpenCV/VP8;
encoder versions can produce different bytes, so intentionally review and update
the hash if regenerating the fixture. This repository-generated blank content
contains no participant data or third-party footage.
