import requests
import os
from dotenv import load_dotenv

load_dotenv()

API_KEY = os.getenv("SKYMAVIS_API_KEY")

# Replace with any Ronin wallet address to test
WALLET = "0xa095948d04f"  # Replace with your full wallet address

url = "https://api-gateway.skymavis.com/rpc"

headers = {
    "X-API-Key": API_KEY,
    "Content-Type": "application/json"
}

# Test 1: Get RON balance
payload = {
    "jsonrpc": "2.0",
    "method": "eth_getBalance",
    "params": [WALLET, "latest"],
    "id": 1
}

response = requests.post(url, json=payload, headers=headers)
data = response.json()

if "result" in data:
    # Convert from wei to RON
    balance_wei = int(data["result"], 16)
    balance_ron = balance_wei / 10**18
    print(f"✅ Connected! RON Balance: {balance_ron:.4f} RON")
else:
    print(f"❌ Error: {data}")
