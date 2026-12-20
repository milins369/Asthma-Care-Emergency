"""Quick status check for the two test WAVs (timestamps + duration + energy)."""
import datetime as dt
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

lines = []
for name in ("aerion_english_test.wav", "aerion_hindi_test.wav"):
    path = Path(name)
    if not path.exists():
        lines.append(f"{name}: MISSING")
        continue
    stat = path.stat()
    audio, sr = sf.read(str(path), dtype="float32")
    peak = float(np.max(np.abs(audio))) if audio.size else 0.0
    rms = float(np.sqrt(np.mean(audio ** 2))) if audio.size else 0.0
    lines.append(
        f"{name}: bytes={stat.st_size} mtime={dt.datetime.fromtimestamp(stat.st_mtime):%Y-%m-%d %H:%M:%S} "
        f"duration={len(audio) / sr:.2f}s sr={sr} peak={peak:.3f} rms={rms:.4f}"
    )

out = Path("wav_status.txt")
out.write_text("\n".join(lines) + "\n", encoding="utf-8")
