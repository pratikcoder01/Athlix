"""Generate non-person decoder/inference test media; never a kata reference."""
from pathlib import Path
import hashlib
import cv2
import numpy as np

target = Path(__file__).resolve().with_name('blank-pose-2s.webm')
writer = cv2.VideoWriter(str(target), cv2.VideoWriter_fourcc(*'VP80'), 20, (640, 480))
if not writer.isOpened():
    raise RuntimeError('A VP8-capable OpenCV build is required')
try:
    for _ in range(40):
        writer.write(np.full((480, 640, 3), 128, dtype=np.uint8))
finally:
    writer.release()
print({'bytes': target.stat().st_size, 'sha256': hashlib.sha256(target.read_bytes()).hexdigest()})
