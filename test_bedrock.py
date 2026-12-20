import boto3

client = boto3.client(
    "bedrock-runtime",
    region_name="ap-southeast-2"
)

response = client.converse(
    modelId="amazon.nova-lite-v1:0",
    messages=[
        {
            "role": "user",
            "content": [
                {"text": "Hello Nova! Introduce yourself briefly."}
            ]
        }
    ],
    inferenceConfig={
        "maxTokens": 200
    }
)

print(response["output"]["message"]["content"][0]["text"])