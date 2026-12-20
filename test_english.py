r"""English voice sanity check for the Aerion breathing trainer.

Run inside the `.venv-aerion` environment:
    .venv-aerion/Scripts/python.exe test_english.py

Uses ONLY Chatterbox Multilingual V3, through breathe_api.ChatterboxEngine.
That engine fixes the old "echoing" output in three ways:

  1. Long text is split into short sentences and each sentence is generated
     separately. Feeding the whole paragraph to the T3 decoder in one pass
     is what made it drift into repeated ("echoed") phrases.
  2. Generation uses a lower temperature and a stronger repetition penalty
     than the library defaults.
  3. The librosa time-stretch (rate=0.75) is gone. It smeared the waveform
     into an audible echo and distorted the voice. In the real backend the
     slow pacing comes from silent gaps between cues, never from stretching
     the audio.
"""

import soundfile as sf

from breathe_api import engine

text = (
    "Welcome to Aerion. "
    "Find a comfortable position. "
    "Take a gentle breath in. "
    "And slowly breathe out. "
    "Allow your body to relax."
)

print("Generating English speech (sentence-by-sentence, no time-stretch)...")

audio, sr = engine.synthesize(text, "en")

sf.write(
    "aerion_english_test.wav",
    audio,
    sr,
    subtype="PCM_16",
)

print(f"SUCCESS! Clean English audio written ({len(audio) / sr:.1f}s, sr={sr}).")
