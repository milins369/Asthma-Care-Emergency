"""One-shot verification: downloads models, then checks TTS->ASR round trips."""
import json
import wave
from pathlib import Path

import voicebot

results = {}
voicebot.setup()

OUT = Path("smoke_output")
OUT.mkdir(exist_ok=True)


def synth_to_wav(text: str, lang: str, path: Path) -> None:
    voice = voicebot.get_voice(lang)
    pcm = bytearray()
    rate = 22050
    for chunk in voice.synthesize(text):
        rate = chunk.sample_rate
        pcm.extend(chunk.audio_int16_bytes)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(rate)
        wf.writeframes(bytes(pcm))
    results[f"tts_{lang}_wav_bytes"] = path.stat().st_size


en_text = "I used my quick relief inhaler twice today and my peak flow was four hundred and twenty."
hi_text = "आज मुझे सांस फूलने की शिकायत थी और मैंने अपनी दवा ली।"

synth_to_wav(en_text, "en", OUT / "tts_en.wav")
synth_to_wav(hi_text, "hi", OUT / "tts_hi.wav")

results["asr_en_on_parakeet_test_wav"] = voicebot.transcribe_wav(
    str(Path(voicebot.EN_ASR_DIR) / "test_wavs" / "0.wav"), "en"
)
results["asr_en_roundtrip"] = voicebot.transcribe_wav(str(OUT / "tts_en.wav"), "en")
results["asr_hi_roundtrip"] = voicebot.transcribe_wav(str(OUT / "tts_hi.wav"), "hi")

ok_en = len(results["asr_en_roundtrip"]) > 0 and any(
    w in results["asr_en_roundtrip"].lower() for w in ["inhaler", "peak", "flow", "twice"]
)
ok_hi = len(results["asr_hi_roundtrip"]) > 0 and any(
    w in results["asr_hi_roundtrip"] for w in ["सांस", "दवा", "फूलना", "आज"]
)
results["checks"] = {"english_roundtrip_ok": ok_en, "hindi_roundtrip_ok": ok_hi}

with open("smoke_results.json", "w", encoding="utf-8") as f:
    json.dump(results, f, indent=2, ensure_ascii=False)

print("SMOKE_DONE")
print(json.dumps(results, ensure_ascii=False, indent=2))
