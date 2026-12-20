import boto3

dynamodb = boto3.resource(
    "dynamodb",
    region_name="ap-southeast-2"
)

table = dynamodb.Table("AerionPatientActivities")

print("Table:", table.name)
print("Status:", table.table_status)

print("SUCCESS: Aerion DynamoDB connected!")