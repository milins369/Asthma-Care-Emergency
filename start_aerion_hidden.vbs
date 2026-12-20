Set shell = CreateObject("WScript.Shell")
repo = "C:\Users\HELLY SHAH\Documents\GitHub\Asthma-Care-Emergency"
shell.Run "cmd /c cd /d """ & repo & """ && set ASTHMA_SOURCE=s3 && set AERION_PRELOAD_VOICE=1 && set WEARABLE_AWS_REGION=ap-southeast-2 && """ & repo & "\.venv\Scripts\python.exe"" -m uvicorn aerion_ai_api:app --host 127.0.0.1 --port 8020", 0, False
shell.Run """C:\Program Files (x86)\cloudflared\cloudflared.exe"" tunnel --no-autoupdate --url http://127.0.0.1:8020", 0, False
