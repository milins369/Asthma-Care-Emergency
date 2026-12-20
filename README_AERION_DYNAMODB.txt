AERION DYNAMODB INTEGRATION
===========================

Files
-----
aerion_dynamodb.py
    Shared DynamoDB writer. Writes the existing AerionPatientActivities schema.
chatbot3_with_question_analytics_dynamodb.py
    Your existing Strands/NVIDIA/RAG chatbot with patient-scoped S3 analytics
    and one CHATBOT item in DynamoDB per logged question.
voicebot_dynamodb.py
    Your existing offline Hindi/English voicebot with patient-scoped S3
    recordings/transcripts and one VOICE item in DynamoDB per completed session.

DynamoDB schema used (unchanged)
--------------------------------
PK = PATIENT#<six-digit-id>
SK = DAY#YYYY-MM-DD#HH:MM:SS.ffffff#<activity_uuid>
activity_id, activity_type, data (Map), date, timestamp

Environment
-----------
AWS_REGION=ap-southeast-2
AERION_DYNAMODB_TABLE=AerionPatientActivities
AERION_PATIENT_ID=<six digits>   # optional for local CLI testing

The process needs AWS credentials with dynamodb:PutItem on the table and
s3:PutObject on the two existing buckets. No AWS keys should be hard-coded.

Chatbot local test
------------------
python chatbot3_with_question_analytics_dynamodb.py --source s3 --patient-id 123456 --log-questions --ask "How do inhalers work?"

If using a local knowledge-base file, replace --source s3 with --source local.
The --log-questions flag enables question analytics + DynamoDB activity write.

Voicebot local test
-------------------
python voicebot_dynamodb.py --patient-id 123456

IMPORTANT MOBILE INTEGRATION NOTE
---------------------------------
These files accept patient_id as an explicit function argument / CLI value.
They are not, by themselves, an HTTP API. React Native cannot call a Python
script directly: the next backend step is to expose these functions through
FastAPI endpoints and pass request.patient_id into them. The current voicebot
still records from the machine microphone (sounddevice); for mobile use, the
React Native app must upload a recorded audio file to a FastAPI endpoint and
the backend must transcribe that uploaded file rather than opening a local mic.

Privacy change
--------------
The shared daily voice transcript file upload has been removed. Voice files,
transcripts, and session JSON are stored under patient-specific S3 prefixes:
aerion/private/users/<patient_id>/<date>/<session_id>/...

Chatbot analytics are stored under:
analytics/users/<patient_id>/<date>/<event_id>.json