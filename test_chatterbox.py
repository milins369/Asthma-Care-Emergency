from chatterbox.mtl_tts import ChatterboxMultilingualTTS

print("Loading Chatterbox Multilingual V3...")

# IMPORTANT: Use a string, not torch.device()
device = "cpu"

model = ChatterboxMultilingualTTS.from_pretrained(
    device=device,
    t3_model="v3"
)

print("\nSUCCESS!")
print("Chatterbox Multilingual V3 is loaded.")

print("\nSupported languages:")

for code, language in model.get_supported_languages().items():
    print(code, "-", language)