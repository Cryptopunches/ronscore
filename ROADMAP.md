# RonScore — Project Roadmap

```
PHASE 1 — BACKEND          PHASE 2 — FRONTEND         PHASE 3 — LAUNCH           PHASE 4 — OPTIMIZE
─────────────────────      ─────────────────────      ─────────────────────      ─────────────────────
✅ Project setup            ⬜ React app scaffold       ⬜ Deploy backend           ⬜ Real DEX price oracle
✅ RPC connection test      ⬜ Score card UI            ⬜ Deploy frontend          ⬜ ERC-1155 support
✅ FastAPI main.py          ⬜ Metric breakdown bars    ⬜ Custom domain            ⬜ /compare endpoint
✅ 6-metric PoD scoring     ⬜ Address input form       ⬜ Public beta              ⬜ Score history tracking
✅ Parallel sampling        ⬜ Loading states                                      ⬜ Optimizer tips
✅ Clean JSON response      ⬜ Mobile responsive                                   ⬜ Contract deployer lookup
✅ README + ROADMAP         ⬜ ronin: prefix support
```

---

## 📍 YOU ARE HERE

```
[████████████░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░]  ~25% complete
 Phase 1 done              Phase 2–4 ahead
```

---

## Phase 1 — Backend ✅ COMPLETE

| Task | Status | Notes |
|---|---|---|
| Project scaffold + deps | ✅ Done | `requirements.txt`, `.env`, `test_ronin.py` |
| Sky Mavis RPC connection | ✅ Done | API key verified, block 55,577,501 |
| `GET /` health endpoint | ✅ Done | Returns version + status |
| `GET /score/{address}` | ✅ Done | Full 6-metric PoD score |
| Address validation | ✅ Done | Accepts `0x` and `ronin:` prefix |
| EOA vs contract detection | ✅ Done | `eth_getCode` check |
| Parallel log sampling | ✅ Done | 8 × 500-block windows, extrapolated |
| Weighted scoring (0–100) | ✅ Done | All 6 PoD weights applied |
| Clean JSON response | ✅ Done | Breakdown, window, data quality |

---

## Phase 2 — Frontend ⬜ UP NEXT

**Stack:** React + Tailwind CSS, deployed on Vercel

| Task | Status | Priority |
|---|---|---|
| React app scaffold (Vite) | ⬜ Todo | High |
| Address input + submit | ⬜ Todo | High |
| Score card (big number) | ⬜ Todo | High |
| Per-metric breakdown bars | ⬜ Todo | High |
| Loading / error states | ⬜ Todo | High |
| Mobile responsive layout | ⬜ Todo | Medium |
| ronin: address auto-convert | ⬜ Todo | Medium |
| Copy score / share link | ⬜ Todo | Low |

---

## Phase 3 — Launch ⬜ AFTER FRONTEND

| Task | Status | Notes |
|---|---|---|
| Deploy backend (Railway or Render) | ⬜ Todo | Free tier works for MVP |
| Deploy frontend to Vercel | ⬜ Todo | Connect to live backend URL |
| Environment variables in Vercel | ⬜ Todo | Point `VITE_API_URL` to backend |
| Custom domain (optional) | ⬜ Todo | ronscore.xyz or similar |
| Public beta announcement | ⬜ Todo | Ronin Discord / Twitter |

---

## Phase 4 — Data Accuracy & Features ⬜ POST-LAUNCH

| Task | Status | Notes |
|---|---|---|
| Real DEX volume (price oracle) | ⬜ Todo | RON/USDC pair price feed |
| ERC-1155 TransferSingle events | ⬜ Todo | Adds NFT volume accuracy |
| `/compare` endpoint | ⬜ Todo | Side-by-side wallet scoring |
| Score history (time series) | ⬜ Todo | Store scores in DB over time |
| Contract deployer lookup | ⬜ Todo | Auto-find contracts from EOA |
| Optimizer recommendations | ⬜ Todo | "Do X to improve your score by Y" |

---

## API Reference (current)

```
GET /
  → { service, version, status }

GET /score/{wallet_address}?days=30
  → {
      wallet, score, is_contract, ron_balance,
      score_breakdown: {
        nft_volume, dex_volume, contract_volume,
        gas_spend, active_users, new_users
      },
      query_window: { days, from_block, to_block, blocks_scanned },
      data_quality: { method, rpc_limit, estimation_notes }
    }
```

---

## Known Limitations (v1)

- `eth_getLogs` capped at **500 blocks/call** by Sky Mavis RPC — we sample & extrapolate (±15% variance)
- `dex_volume` uses flat $500/swap estimate — no price oracle yet
- `new_users` is estimated at 30% of active_users (no historical user registry via RPC)
- EOA wallets score low on NFT/DEX metrics — PoD is designed for **contract deployers**
- Skynet REST API (indexed history) requires a higher Sky Mavis API tier
