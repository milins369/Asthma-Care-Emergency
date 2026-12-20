r"""Hindi voice sanity check for the Aerion breathing trainer.

Run inside the `.venv-aerion` environment:
    .venv-aerion/Scripts/python.exe test_hindi.py

Uses ONLY Chatterbox Multilingual V3, through breathe_api.ChatterboxEngine
(sentence-split generation, stricter repetition penalty, no librosa
time-stretch - see test_english.py for the full rationale).

Hindi spelling note: the word for breath is written "सास" (saas). It is NOT
"सांस" - the trailing nasal is silent, and the extra matra made Chatterbox
pronounce it as "saans", which is wrong.
"""

import soundfile as sf

from breathe_api import engine

text = (
    "एरियन सास प्रशिक्षण में आपका स्वागत है। "
    "आराम से बैठें। "
    "धीरे-धीरे सास अंदर लें। "
    "अब धीरे-धीरे सास बाहर छोड़ें। "
    "अपने शरीर को आराम दें।"
)

print("Generating Hindi speech (sentence-by-sentence, no time-stretch)...")

audio, sr = engine.synthesize(text, "hi")

sf.write(
    "aerion_hindi_test.wav",
    audio,
    sr,
    subtype="PCM_16",
)

print(f"SUCCESS! Clean Hindi audio written ({len(audio) / sr:.1f}s, sr={sr}).")
