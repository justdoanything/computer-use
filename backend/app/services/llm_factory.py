from app.clients.aws_bedrock_client import AwsBedrockClient


def get_llm_client():
    return AwsBedrockClient()
