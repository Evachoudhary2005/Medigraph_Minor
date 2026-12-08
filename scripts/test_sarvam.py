import os
from pathlib import Path
from dotenv import load_dotenv
from sarvamai import SarvamAI

root_env = Path(__file__).resolve().parents[1] / ".env"
if root_env.exists():
    load_dotenv(root_env, override=True)

api_key = os.environ.get("SARVAM_API_KEY")
if not api_key:
    raise RuntimeError("SARVAM_API_KEY is not set in the environment or .env")

client = SarvamAI(api_subscription_key=api_key)
response = client.chat.completions(
    model="sarvam-105b-conversations",
    messages=[
        {"role": "user", "content": "Reply with one short sentence confirming Sarvam AI medical intake connection is working."}
    ],
    temperature=0.2,
    max_tokens=60,
)
print(response.choices[0].message.content)
