# RonScore

**RonScore** is a Ronin blockchain Builder Score tracker and optimizer. It lets builders on the Ronin network check their estimated monthly Proof of Distribution (PoD) score — the metric that determines how much RON they earn in builder rewards each cycle.

---

## What is Proof of Distribution (PoD)?

Ronin's PoD system rewards builders based on the real economic activity their apps generate on the network. Each month, the protocol measures six on-chain metrics and distributes RON rewards proportionally to each builder's weighted score.

| Metric | Weight |
|---|---|
| NFT Volume | 20.95% |
| DEX Volume | 20.54% |
| Gas Spend | 18.13% |
| Contract Volume | 16.37% |
| Active Users | 12.89% |
| New Users | 11.12% |

A builder's score (0–100) is calculated by normalizing each raw metric against a top-10% benchmark and applying the weights above.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Python, FastAPI |
| Blockchain | Ronin L2 (EVM-compatible) |
| Data source | Sky Mavis API (JSON-RPC) |
| Frontend (planned) | React, deployed on Vercel |

---

## Current Stage — Backend v1

The FastAPI backend is built and ready to run locally. It accepts a Ronin wallet address, pulls on-chain data from the Sky Mavis RPC, computes an estimated PoD score across all 6 metrics, and returns clean JSON.

### What's working
- `GET /` — health check
- `GET /score/{wallet_address}?days=7` — full PoD score with per-metric breakdown
- Pulls live data: RON balance, transaction count, ERC-20/721 Transfer events, Katana Swap events
- Paginated `eth_getLogs` queries (handles large block ranges automatically)
- Detects whether the address is a contract or EOA
- Returns normalization percentages, weights, and per-metric contribution to the final score

### Known limitations (v1)
- `contract_volume` and `gas_spend` are scaled from lifetime tx count — a transaction indexer would give exact per-period figures
- `dex_volume` is estimated at $500 per Katana Swap event (no price oracle yet)
- `new_users` is estimated at 30% of active users (no historical user registry available via basic RPC)
- ERC-1155 transfers not yet counted in NFT volume

### What's next
- Wire in Sky Mavis Skynet REST API for indexed transaction history
- Add a `/compare` endpoint (two wallets side by side)
- Build the React frontend with score card UI
- Deploy backend to a cloud host and frontend to Vercel

---

## Setup

**1. Install dependencies**
```bash
pip install -r requirements.txt
```

**2. Configure your API key**

Open `.env` and add your Sky Mavis API key:
```
SKYMAVIS_API_KEY=your_key_here
```

**3. Run the server**
```bash
uvicorn main:app --reload
```

Server runs at `http://localhost:8000`

**4. Test a wallet**
```
GET http://localhost:8000/score/0xYourWalletAddress?days=7
```

Interactive API docs available at `http://localhost:8000/docs`

---

## Example Response

```json
{
  "wallet": "0xabc...123",
  "score": 34.21,
  "is_contract": false,
  "ron_balance": 12.5,
  "score_breakdown": {
    "nft_volume": {
      "raw_value": 87,
      "normalized_pct": 17.4,
      "weight_pct": 20.95,
      "contribution_to_score": 3.64
    },
    "dex_volume": { "...": "..." }
  },
  "query_window": {
    "days": 7,
    "from_block": 40123456,
    "to_block": 40325456,
    "blocks_scanned": 201600
  },
  "data_quality": {
    "partial_log_data": false,
    "estimation_notes": ["..."]
  }
}
```
