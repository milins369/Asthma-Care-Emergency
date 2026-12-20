import json
import os
import re
import tarfile
import tempfile
import time
import urllib.request
import uuid
import wave
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

import boto3

from aerion_dynamodb import record_activity, validate_patient_id
import numpy as np
import sherpa_onnx
import sounddevice as sd
from huggingface_hub import hf_hub_download
from piper_tts import PiperVoice, SynthesisConfig

# S3 stores audio and transcripts only. ASR and TTS stay on-device:
#   English ASR : NVIDIA Parakeet TDT 0.6B v2
#   Hindi ASR   : AI4Bharat IndicConformer
#   TTS         : Piper en_US-amy / hi_IN-priyamvada
AWS_REGION = "ap-southeast-2"
S3_BUCKET = "aerion-audio-milin-2026"
S3_PREFIX = "aerion/private"
UPLOAD_TO_S3 = os.environ.get("AERION_S3", "1") == "1"

SAMPLE_RATE = 16000
CHANNELS = 1
SILENCE_THRESHOLD = 0.015
SILENCE_DURATION = 2.5
MAX_RECORD_SECONDS = 45
# Windows opens the speaker a fraction late and clips the start of each utterance.
LEAD_SILENCE_SEC = 0.4

BASE_DIR = Path(__file__).resolve().parent
MODELS_DIR = BASE_DIR / "models"
EN_ASR_DIR = MODELS_DIR / "sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8"
EN_ASR_URL = (
    "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/"
    "sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.tar.bz2"
)
HI_ASR_REPO = "udyogmandir/indicconformer-sherpa-onnx"
HI_ASR_FILES = ("hi/model.int8.onnx", "hi/tokens.txt")
PIPER_VOICES_REPO = "rhasspy/piper-voices"
PIPER_VOICE_FILES = {
    "en": "en/en_US/amy/medium/en_US-amy-medium.onnx",
    "hi": "hi/hi_IN/priyamvada/medium/hi_IN-priyamvada-medium.onnx",
}

SCRIPTS = {
    "en": {
        "intro": "HEY THERE, I AM AERION.",
        "questions": {
            "symptoms_today": "Did you experience any of the following asthma symptoms today: {ticked_items}?",
            "symptom_triggers": "If yes, what do you think may have triggered your symptoms?",
            "missed_activities": "Did you miss or avoid any activities today due to asthma symptoms?",
            "sleep_quality": "How did you sleep last night?",
            "preventive_meds": "Did you take your daily preventive medications for asthma, other than your quick-relief inhaler, today?",
            "missed_meds_reason": "If not, was it because you felt fine, simply forgot, were too busy, were out of medication, or for another reason? If another reason, please specify.",
            "quick_relief_inhaler": "Did you use your quick-relief inhaler today?",
            "asthma_attack": "Did you have an asthma attack today?",
            "peak_flow": "Please state your peak flow reading for today, and specify whether you measured it in the morning or at night.",
        },
        "patient_motivation_and_signoff": (
            "Thank you for checking in today. Remember, every small step you take to track your health "
            "brings you closer to easier breaths and happier days. You are in control, and you are doing great. "
            "Take care, stay positive, and have a wonderful day. This is Aerion signing off. Goodbye."
        ),
    },
    "hi": {
        "intro": "नमस्ते, मैं एरियन हूँ।",
        "questions": {
            "symptoms_today": "क्या आपने आज अस्थमा के इनमें से किसी भी लक्षण का अनुभव किया: {ticked_items}?",
            "symptom_triggers": "यदि हाँ, तो आपके अनुसार आपके लक्षण किस कारण से शुरू हुए होंगे?",
            "missed_activities": "क्या आपने आज अस्थमा के लक्षणों के कारण कोई गतिविधि छोड़ी या टाली?",
            "sleep_quality": "कल रात आपको नींद कैसी आई?",
            "preventive_meds": "क्या आपने आज अपने क्विक-रिलीफ इनहेलर के अलावा, अस्थमा की अपनी दैनिक निवारक दवा ली?",
            "missed_meds_reason": "यदि नहीं, तो क्या इसका कारण यह था कि आप ठीक महसूस कर रहे थे, बस भूल गए, बहुत व्यस्त थे, दवा खत्म हो गई थी, या कोई अन्य कारण? यदि कोई अन्य कारण है, तो कृपया बताएं।",
            "quick_relief_inhaler": "क्या आपने आज अपने क्विक-रिलीफ इनहेलर का उपयोग किया?",
            "asthma_attack": "क्या आपको आज अस्थमा का दौरा पड़ा था?",
            "peak_flow": "कृपया आज की अपनी पीक फ्लो रीडिंग बताएं, और यह भी स्पष्ट करें कि आपने इसे सुबह मापा था या रात में।",
        },
        "patient_motivation_and_signoff": (
            "आज बात करने के लिए धन्यवाद। याद रखें, अपने स्वास्थ्य पर ध्यान देने का हर छोटा कदम आपको "
            "बेहतर सांसों और खुशहाल दिनों के करीब ले जाता है। आप बहुत अच्छा कर रहे हैं। "
            "अपना ख्याल रखें, खुश रहें और सकारात्मक बने रहें। एरियन की ओर से अलविदा।"
        ),
    },
}

# Follow-ups. Triggers only after a clear yes; missed-meds reason only after a clear no.
YES_FOLLOWUPS = {"symptom_triggers": "symptoms_today"}
NO_FOLLOWUPS = {"missed_meds_reason": "preventive_meds"}

s3_client = boto3.client("s3", region_name=AWS_REGION)
MODEL_PATHS: Dict[str, Path] = {}
_recognizers: Dict[str, "sherpa_onnx.OfflineRecognizer"] = {}
_voices: Dict[str, PiperVoice] = {}

_YES_RE = re.compile(r"\b(yes|yeah|yep|yup|haan|han|ha)\b|हाँ|हां", re.I)
_NO_RE = re.compile(
    r"\b(no|nope|nah|never|didn't|did not|nahi|nahin|not)\b|नहीं|नही|(?<![\w])ना(?![\w])",
    re.I,
)
_NUMBER_WORDS = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6,
    "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12,
    "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60,
    "seventy": 70, "eighty": 80, "ninety": 90, "hundred": 100,
}


def _download_file(url: str, dest: Path) -> None:
    if dest.exists():
        return
    dest.parent.mkdir(parents=True, exist_ok=True)

    def report(block_num: int, block_size: int, total_size: int) -> None:
        if total_size > 0 and block_num % 200 == 0:
            done = block_num * block_size
            print(f"[DOWNLOAD] {dest.name}: {min(100, done * 100 // total_size)}%", flush=True)

    tmp = dest.with_suffix(dest.suffix + ".part")
    print(f"[DOWNLOAD] {url}", flush=True)
    urllib.request.urlretrieve(url, tmp, reporthook=report)
    tmp.replace(dest)


def ensure_models() -> Dict[str, Path]:
    paths: Dict[str, Path] = {}
    if not (EN_ASR_DIR / "encoder.int8.onnx").exists():
        tar_path = MODELS_DIR / "sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.tar.bz2"
        _download_file(EN_ASR_URL, tar_path)
        print("[SETUP] Extracting English Parakeet model...", flush=True)
        with tarfile.open(tar_path, "r:bz2") as tf:
            tf.extractall(MODELS_DIR, filter="data")
        tar_path.unlink(missing_ok=True)

    for name in ("encoder", "decoder", "joiner"):
        paths[f"en_{name}"] = EN_ASR_DIR / f"{name}.int8.onnx"
    paths["en_tokens"] = EN_ASR_DIR / "tokens.txt"

    hi_dir = MODELS_DIR / "indicconformer-hi"
    for rel in HI_ASR_FILES:
        hf_hub_download(repo_id=HI_ASR_REPO, filename=rel, local_dir=str(hi_dir))
    paths["hi_model"] = hi_dir / "hi" / "model.int8.onnx"
    paths["hi_tokens"] = hi_dir / "hi" / "tokens.txt"

    piper_dir = MODELS_DIR / "piper"
    for lang, onnx_rel in PIPER_VOICE_FILES.items():
        for rel in (onnx_rel, onnx_rel + ".json"):
            hf_hub_download(repo_id=PIPER_VOICES_REPO, filename=rel, local_dir=str(piper_dir))
        paths[f"{lang}_tts"] = piper_dir / onnx_rel
    return paths


def _num_threads() -> int:
    return max(1, min(8, os.cpu_count() or 2))


def get_recognizer(lang: str) -> "sherpa_onnx.OfflineRecognizer":
    if lang in _recognizers:
        return _recognizers[lang]
    if lang == "en":
        rec = sherpa_onnx.OfflineRecognizer.from_transducer(
            encoder=str(MODEL_PATHS["en_encoder"]),
            decoder=str(MODEL_PATHS["en_decoder"]),
            joiner=str(MODEL_PATHS["en_joiner"]),
            tokens=str(MODEL_PATHS["en_tokens"]),
            num_threads=_num_threads(),
            model_type="nemo_transducer",
        )
    else:
        rec = sherpa_onnx.OfflineRecognizer.from_nemo_ctc(
            model=str(MODEL_PATHS["hi_model"]),
            tokens=str(MODEL_PATHS["hi_tokens"]),
            num_threads=_num_threads(),
        )
    _recognizers[lang] = rec
    return rec


def get_voice(lang: str) -> PiperVoice:
    if lang in _voices:
        return _voices[lang]
    onnx_path = MODEL_PATHS[f"{lang}_tts"]
    try:
        voice = PiperVoice.load(str(onnx_path), config_path=str(onnx_path) + ".json")
    except TypeError:
        voice = PiperVoice.load(str(onnx_path))
    _voices[lang] = voice
    return voice


def speak(text: str, lang: str = "en") -> None:
    """Speak with Piper. Leading silence keeps the audio device from eating word one."""
    text = " ".join(text.split())
    print(f"\n[AERION]: {text}")
    voice = get_voice(lang)
    try:
        chunks = voice.synthesize(text, syn_config=SynthesisConfig(volume=1.0))
    except TypeError:
        chunks = voice.synthesize(text)

    pieces, rate = [], 22050
    for chunk in chunks:
        rate = int(chunk.sample_rate)
        samples = getattr(chunk, "audio_int16_array", None)
        if samples is None:
            samples = np.frombuffer(bytes(chunk.audio_int16_bytes), dtype=np.int16)
        pieces.append(np.array(samples, dtype=np.int16, copy=True))
    if not pieces:
        return

    audio = np.concatenate(pieces)
    lead = np.zeros(int(rate * LEAD_SILENCE_SEC), dtype=np.int16)
    tail = np.zeros(int(rate * 0.12), dtype=np.int16)
    sd.play(np.concatenate([lead, audio, tail]), samplerate=rate)
    sd.wait()


def record_until_silence() -> bytes:
    print("[LISTENING... Speak your answer now]")
    chunk_samples = int(SAMPLE_RATE * 0.1)
    recorded: List[np.ndarray] = []
    speech_started = False
    silence_elapsed = 0.0
    start = time.time()

    with sd.InputStream(samplerate=SAMPLE_RATE, channels=CHANNELS, dtype="int16") as stream:
        while True:
            chunk, _ = stream.read(chunk_samples)
            rms = float(np.sqrt(np.mean((chunk.astype(np.float32) / 32768.0) ** 2)))
            recorded.append(chunk.copy())
            if rms > SILENCE_THRESHOLD:
                speech_started = True
                silence_elapsed = 0.0
            elif speech_started:
                silence_elapsed += 0.1
            elapsed = time.time() - start
            if (speech_started and silence_elapsed >= SILENCE_DURATION) or elapsed >= MAX_RECORD_SECONDS:
                break

    print("[PROCESSING AUDIO...]")
    return np.concatenate(recorded, axis=0).tobytes()


def transcribe_wav(wav_path: str, lang: str) -> str:
    with wave.open(wav_path) as wf:
        samples = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0
    recognizer = get_recognizer(lang)
    stream = recognizer.create_stream()
    stream.accept_waveform(SAMPLE_RATE, samples)
    recognizer.decode_streams([stream])
    return stream.result.text.strip()


def _s3_put(key: str, data: bytes, content_type: str) -> str:
    s3_client.put_object(Bucket=S3_BUCKET, Key=key, Body=data, ContentType=content_type)
    return f"s3://{S3_BUCKET}/{key}"


def _transcript_doc(session_id: str, question_key: str, lang: str, transcript: str) -> bytes:
    doc = {
        "jobName": f"{session_id}-{question_key}",
        "status": "COMPLETED",
        "languageCode": "hi-IN" if lang == "hi" else "en-IN",
        "identifiedLanguage": lang,
        "engine": "local-sherpa-onnx",
        "results": {"transcripts": [{"transcript": transcript}]},
    }
    return json.dumps(doc, ensure_ascii=False).encode("utf-8")


def detect_language(transcript_en: str, transcript_hi: str) -> str:
    combined = f"{transcript_en} {transcript_hi}".lower()
    if any(w in combined for w in ("hindi", "हिंदी", "हिन्दी")):
        return "hi"
    if any(w in combined for w in ("english", "angrezi", "अंग्रेजी", "अंग्रेज़ी")):
        return "en"
    return "hi" if re.search(r"[\u0900-\u097F]", combined) else "en"


def listen_upload_and_transcribe(session_id: str, question_key: str, stt_lang: Optional[str], patient_id: str) -> Dict[str, str]:
    patient_id = validate_patient_id(patient_id)
    pcm = record_until_silence()
    tmp = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
    wav_path = tmp.name
    tmp.close()
    session_prefix = f"{S3_PREFIX}/users/{patient_id}/{datetime.now().astimezone():%Y-%m-%d}/{session_id}"
    s3_key = f"{session_prefix}/{question_key}.wav"
    s3_uri = f"s3://{S3_BUCKET}/{s3_key}"
    transcript_key = f"{session_prefix}/{question_key}.transcript.json"
    transcript_uri = f"s3://{S3_BUCKET}/{transcript_key}"

    try:
        with wave.open(wav_path, "wb") as wf:
            wf.setnchannels(CHANNELS)
            wf.setsampwidth(2)
            wf.setframerate(SAMPLE_RATE)
            wf.writeframes(pcm)

        if UPLOAD_TO_S3:
            try:
                s3_uri = _s3_put(s3_key, Path(wav_path).read_bytes(), "audio/wav")
                print(f"[S3 UPLOADED]: {s3_uri}")
            except Exception as exc:
                print(f"[S3 WARNING]: Could not upload to S3 ({exc}). Continuing with local transcription...")
                s3_uri = "upload_failed"

        if stt_lang is None:
            transcript_en = transcribe_wav(wav_path, "en")
            transcript_hi = transcribe_wav(wav_path, "hi")
            lang = detect_language(transcript_en, transcript_hi)
            transcript = transcript_hi if lang == "hi" else transcript_en
        else:
            lang = stt_lang
            transcript = transcribe_wav(wav_path, lang)
        print(f"[PATIENT]: {transcript}")

        if UPLOAD_TO_S3 and s3_uri != "upload_failed":
            try:
                transcript_uri = _s3_put(
                    transcript_key,
                    _transcript_doc(session_id, question_key, lang, transcript),
                    "application/json",
                )
            except Exception as exc:
                print(f"[S3 WARNING]: Could not upload transcript ({exc}).")

        return {"transcript": transcript, "s3_uri": s3_uri, "transcript_s3_uri": transcript_uri, "lang": lang}
    finally:
        if os.path.exists(wav_path):
            os.remove(wav_path)


def parse_yes_no(text: str) -> Optional[bool]:
    """True only for a clear yes/haan. Negatives are checked so 'didn't' is not a yes."""
    yes, no = bool(_YES_RE.search(text)), bool(_NO_RE.search(text))
    if yes and not no:
        return True
    if no and not yes:
        return False
    return None


def parse_peak_flow(text: str) -> Dict[str, Optional[object]]:
    numbers = [int(n) for n in re.findall(r"\b\d{2,3}\b", text)]
    if not numbers:
        numbers = [_NUMBER_WORDS[w] for w in text.lower().split() if w in _NUMBER_WORDS]
    low = text.lower()
    if re.search(r"\b(morning|subah)\b|\d\s*a\.?m\.?\b", low) or "सुबह" in text:
        when = "morning"
    elif re.search(r"\b(night|evening|pm|raat|shaam)\b|\d\s*p\.?m\.?\b", low) or any(w in text for w in ("रात", "शाम")):
        when = "night"
    else:
        when = None
    return {"reading_l_min": numbers[0] if numbers else None, "time_of_day": when}


def parse_missed_meds_reason(text: str) -> str:
    low = text.lower()
    if any(w in low for w in ("fine", "good", "okay", "theek", "ठीक")):
        return "Felt fine"
    if any(w in low for w in ("forgot", "forget", "bhool", "भूल")):
        return "Simply forgot"
    if any(w in low for w in ("busy", "vyast", "व्यस्त")):
        return "Were too busy"
    if any(w in low for w in ("out of", "finished", "empty", "khatam", "खत्म")):
        return "Were out of medication"
    return f"Other: {text}"


def select_language_by_voice(session_id: str, patient_id: str) -> str:
    while True:
        speak("Which language would you like to continue in? Please say English.", "en")
        speak("हिंदी में जारी रखने के लिए, हिंदी बोलें।", "hi")
        res = listen_upload_and_transcribe(session_id, "language_choice", stt_lang=None, patient_id=patient_id)
        if res["transcript"].strip():
            return res["lang"]
        speak("Please say English.", "en")
        speak("कृपया हिंदी बोलें।", "hi")


def run_aerion_call(ticked_items_by_lang: Dict[str, List[str]], patient_id: str) -> Dict:
    patient_id = validate_patient_id(patient_id)
    session_id = f"session-{datetime.now().strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6]}"
    language = select_language_by_voice(session_id, patient_id)
    q = SCRIPTS[language]["questions"]
    ticked = ticked_items_by_lang[language]

    raw: Dict[str, str] = {}
    audio_uris: Dict[str, str] = {}
    transcript_uris: Dict[str, str] = {}
    answers: Dict[str, Optional[bool]] = {}

    def ask(key: str) -> str:
        prompt = q[key].format(ticked_items=", ".join(ticked)) if key == "symptoms_today" else q[key]
        speak(prompt, language)
        res = listen_upload_and_transcribe(session_id, key, language, patient_id)
        raw[key] = res["transcript"]
        audio_uris[key] = res["s3_uri"]
        transcript_uris[key] = res["transcript_s3_uri"]
        return res["transcript"]

    speak(SCRIPTS[language]["intro"], language)

    order = (
        "symptoms_today", "symptom_triggers", "missed_activities", "sleep_quality",
        "preventive_meds", "missed_meds_reason", "quick_relief_inhaler", "asthma_attack", "peak_flow",
    )
    texts: Dict[str, Optional[str]] = {}
    for key in order:
        parent = YES_FOLLOWUPS.get(key)
        if parent is not None and answers.get(parent) is not True:
            texts[key] = None
            continue
        parent = NO_FOLLOWUPS.get(key)
        if parent is not None and answers.get(parent) is not False:
            texts[key] = None
            continue
        texts[key] = ask(key)
        if key in ("symptoms_today", "missed_activities", "preventive_meds", "quick_relief_inhaler", "asthma_attack"):
            answers[key] = parse_yes_no(texts[key])

    missed = texts["missed_activities"] or ""
    extracted = {
        "patient_id": patient_id,
        "session_id": session_id,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "language": language,
        "selected_symptoms_to_check": ticked,
        "experienced_symptoms": answers.get("symptoms_today"),
        "suspected_triggers": texts["symptom_triggers"],
        "missed_activities": answers.get("missed_activities"),
        "missed_activities_detail": missed or None,
        "sleep_quality": texts["sleep_quality"],
        "took_preventive_meds": answers.get("preventive_meds"),
        "missed_meds_reason": parse_missed_meds_reason(texts["missed_meds_reason"]) if texts["missed_meds_reason"] else None,
        "used_quick_relief_inhaler": answers.get("quick_relief_inhaler"),
        "had_asthma_attack": answers.get("asthma_attack"),
        "peak_flow": parse_peak_flow(texts["peak_flow"] or ""),
    }

    speak(SCRIPTS[language]["patient_motivation_and_signoff"], language)

    record = {
        "extracted_data": extracted,
        "raw_transcripts": raw,
        "s3_audio_files": audio_uris,
        "s3_transcript_files": transcript_uris,
    }
    # Store each patient's complete session separately; never append raw answers
    # from different patients into a shared daily transcript file.
    today_date = datetime.now().astimezone().strftime("%Y-%m-%d")
    session_prefix = f"{S3_PREFIX}/users/{patient_id}/{today_date}/{session_id}"
    filename = f"aerion_{patient_id}_{session_id}.json"
    Path(filename).write_text(json.dumps(record, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\n[DONE] Saved complete patient data to: {filename}")

    # Upload a patient-specific transcript text file for convenient review.
    transcript_lines = [f"Session: {session_id} | Patient: {patient_id} | Language: {language}"]
    transcript_lines.extend(f"{key}: {answer_text}" for key, answer_text in raw.items())
    transcript_bytes = ("\n".join(transcript_lines) + "\n").encode("utf-8")
    transcript_key = f"{session_prefix}/session_transcription.txt"
    session_json_key = f"{session_prefix}/session.json"
    if UPLOAD_TO_S3:
        _s3_put(transcript_key, transcript_bytes, "text/plain; charset=utf-8")
        _s3_put(session_json_key, json.dumps(record, indent=2, ensure_ascii=False).encode("utf-8"), "application/json")

    # One DynamoDB item per completed voice session, using the existing table schema.
    record_activity(
        patient_id, "VOICE",
        {"session_id": session_id, "status": "COMPLETED", "language": language,
         "transcription": "\n".join(f"{k}: {v}" for k, v in raw.items()),
         "s3_bucket": S3_BUCKET if UPLOAD_TO_S3 else None,
         "s3_transcript_key": transcript_key if UPLOAD_TO_S3 else None,
         "s3_session_key": session_json_key if UPLOAD_TO_S3 else None},
    )
    # ------------------------------
    return record

def setup() -> None:
    global MODEL_PATHS
    print("[SETUP] Preparing local models (one-time download)...", flush=True)
    MODEL_PATHS = ensure_models()
    print("[SETUP] Ready!\n", flush=True)

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Aerion offline voice assessment")
    parser.add_argument("--patient-id", default=os.getenv("AERION_PATIENT_ID"), required=not bool(os.getenv("AERION_PATIENT_ID")), help="Six-digit patient ID passed by the app/backend")
    cli_args = parser.parse_args()
    setup()
    run_aerion_call({
        "en": ["coughing", "wheezing", "shortness of breath"],
        "hi": ["खांसी", "घरघराहट", "सांस फूलना"],
    }, patient_id=cli_args.patient_id)