"""
Aerion standalone guided breathing timer (calm neural Hindi + English voices).
- Never cuts off or skips words (waits for each cue to finish speaking).
- Generates clean calm MP3 cues once (~2s total), then starts in 0s forever.

Run:
    python breathe_assist.py
"""

import asyncio
import ctypes
import msvcrt
import subprocess
import sys
import time
from pathlib import Path

CACHE_DIR = Path(__file__).resolve().parent / "breathe_cache"
CACHE_DIR.mkdir(exist_ok=True)

# Asthma-friendly 1:2 inhale-to-exhale ratios (no long breath-holds, no fast mode)
MODES = {
    "moderate": {"inhale": 2.5, "hold": 0, "exhale": 5.0},  # calm pursed-lip
    "slow":     {"inhale": 3.5, "hold": 0, "exhale": 7.0},  # deep calm
}

VOICES = {
    "en": "en-US-ChristopherNeural",  # calm male English voice
    "hi": "hi-IN-MadhurNeural",       # calm male Hindi voice
}

# Clean punctuation (no "..." which causes Hindi neural TTS to drop words)
CUES = {
    "en": {
        "intro": "Sit comfortably. Relax your shoulders. Let your breath settle. We will begin shortly.",
        "breathe_in": "Breathe in.",
        "hold": "Hold.",
        "breathe_out": "Breathe out slowly.",
        "encouragement": "You are doing great. Keep your exhale slow and steady.",
        "complete": "Well done. Your breathing session is complete. Breathe normally.",
    },
    "hi": {
        "intro": "आराम से बैठें। कंधे ढीले रखें। अपनी सास को स्थिर होने दें। हम शीघ्र शुरू करेंगे।",
        "breathe_in": "सास अंदर लें।",
        "hold": "सास रोक कर रखें।",
        "breathe_out": "सास धीरे बाहर छोड़ें।",
        "encouragement": "आप बहुत अच्छा कर रहे हैं। सास धीरे बाहर छोड़ते रहें।",
        "complete": "बहुत बढ़िया। आपका सास अभ्यास पूरा हुआ। अब सामान्य रूप से सास लें।",
    },
}


def _ensure_edge_tts():
    try:
        import edge_tts
        return edge_tts
    except ImportError:
        print("Installing lightweight neural voice engine (one-time)...")
        subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", "edge-tts"])
        import edge_tts
        return edge_tts


async def _generate_missing(lang: str, missing: list[tuple[str, Path]]) -> None:
    edge_tts = _ensure_edge_tts()
    voice = VOICES[lang]
    tasks = []
    for key, out_path in missing:
        comm = edge_tts.Communicate(
            CUES[lang][key],
            voice=voice,
            rate="-18%",   # calm and unhurried, without dragging past the breath window
            pitch="-3Hz",  # gentle, relaxed tone
        )
        tasks.append(comm.save(str(out_path)))
    await asyncio.gather(*tasks)


def get_cue_files(lang: str, keys: list[str]) -> dict[str, Path]:
    files: dict[str, Path] = {}
    missing: list[tuple[str, Path]] = []

    for key in keys:
        out_path = CACHE_DIR / f"{lang}__{key}__neural_v2.mp3"
        files[key] = out_path
        if not out_path.is_file() or out_path.stat().st_size == 0:
            missing.append((key, out_path))

    if missing:
        print(f"Preparing {len(missing)} clean {lang.upper()} voice cues (one-time)...")
        asyncio.run(_generate_missing(lang, missing))

    return files


def _mci(cmd: str) -> str:
    buf = ctypes.create_unicode_buffer(128)
    ctypes.windll.winmm.mciSendStringW(cmd, buf, 128, 0)
    return buf.value


def stop_audio() -> None:
    _mci("close aerion")


def _check_quit() -> bool:
    if msvcrt.kbhit():
        k = msvcrt.getwch()
        if k.lower() == "q" or k == "\x1b":
            return True
    return False


def _sleep_interruptible(seconds: float) -> bool:
    """Sleep for `seconds`, returning True if user pressed Q/Esc."""
    deadline = time.monotonic() + max(0.0, seconds)
    while time.monotonic() < deadline:
        if _check_quit():
            return True
        time.sleep(min(0.05, max(0.0, deadline - time.monotonic())))
    return False


def play_and_wait(path: Path, min_phase_seconds: float, min_silence_after: float = 0.6) -> bool:
    """Play an MP3 completely without cutting it off, then wait the rest of the phase.
    Returns True if the user pressed Q/Esc to stop.
    """
    t0 = time.monotonic()
    _mci("close aerion")
    _mci(f'open "{path}" type mpegvideo alias aerion')
    _mci("play aerion")

    # Wait until playback actually finishes (never cut off mid-word)
    safety_deadline = t0 + 25.0
    while time.monotonic() < safety_deadline:
        if _check_quit():
            stop_audio()
            return True
        if _mci("status aerion mode").lower() != "playing":
            break
        time.sleep(0.05)

    stop_audio()
    spoken_duration = time.monotonic() - t0
    remaining = max(min_silence_after, min_phase_seconds - spoken_duration)
    return _sleep_interruptible(remaining)


def choose(label: str, options: tuple[str, ...], default: str) -> str:
    while True:
        val = input(f"{label} ({'/'.join(options)}) [{default}]: ").strip().lower() or default
        if val in options:
            return val
        print("Choose one of:", ", ".join(options))


def main() -> None:
    print("\n========== AERION ==========")
    lang = choose("Language", ("en", "hi"), "en")
    minutes = int(choose("Duration (minutes)", ("10", "20", "45"), "10"))
    mode = choose("Breathing pattern", ("moderate", "slow"), "moderate")

    cfg = MODES[mode]
    needed_keys = ["intro", "breathe_in", "breathe_out", "encouragement", "complete"]
    if cfg["hold"]:
        needed_keys.append("hold")
    cue_files = get_cue_files(lang, needed_keys)

    print(f"\nStarting {minutes}-minute {mode} session ({lang})...")
    print("Press Q to stop, or Ctrl+C to interrupt.\n")

    start = time.monotonic()
    end_time = start + (minutes * 60) - 12  # reserve 12s for completion cue
    halfway_time = start + (minutes * 30)
    encouraged = False

    def ts() -> str:
        elapsed = int(time.monotonic() - start)
        return f"[{elapsed // 60:02d}:{elapsed % 60:02d}]"

    try:
        print(f"{ts()} Intro")
        if play_and_wait(cue_files["intro"], min_phase_seconds=0, min_silence_after=2.5):
            print("Stopped.")
            return

        while time.monotonic() < end_time:
            print(f"{ts()} Breathe In")
            if play_and_wait(cue_files["breathe_in"], min_phase_seconds=cfg["inhale"]):
                print("Stopped.")
                return

            if cfg["hold"]:
                print(f"{ts()} Hold")
                if play_and_wait(cue_files["hold"], min_phase_seconds=cfg["hold"]):
                    print("Stopped.")
                    return

            print(f"{ts()} Breathe Out")
            if play_and_wait(cue_files["breathe_out"], min_phase_seconds=cfg["exhale"]):
                print("Stopped.")
                return

            if not encouraged and time.monotonic() >= halfway_time:
                encouraged = True
                print(f"{ts()} Encouragement")
                if play_and_wait(cue_files["encouragement"], min_phase_seconds=0, min_silence_after=1.5):
                    print("Stopped.")
                    return

        print(f"{ts()} Complete")
        play_and_wait(cue_files["complete"], min_phase_seconds=0, min_silence_after=0.5)
        print("\nSession complete.")
    except KeyboardInterrupt:
        stop_audio()
        print("\nStopped.")


if __name__ == "__main__":
    main()