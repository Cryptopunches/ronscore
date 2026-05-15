import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import { fetchScore, resolveName } from "./api";

const API_BASE = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

// ── Constants ────────────────────────────────────────────────────────────────
const METRICS = [
  { key:"nft",      label:"NFT Volume",      weight:20.95, varColor:"--m-nft",      desc:"ERC-721 / ERC-1155 transfer events" },
  { key:"dex",      label:"DEX Volume",      weight:20.54, varColor:"--m-dex",      desc:"Estimated DEX trading volume (USD)" },
  { key:"contract", label:"Contract Volume", weight:16.37, varColor:"--m-contract", desc:"Contract interactions" },
  { key:"gas",      label:"Gas Spend",       weight:18.13, varColor:"--m-gas",      desc:"RON spent on gas fees" },
  { key:"active",   label:"Active Users",    weight:12.89, varColor:"--m-active",   desc:"Unique user addresses" },
  { key:"new",      label:"New Users",       weight:11.12, varColor:"--m-new",      desc:"First-time user addresses" },
];

const BENCHMARKS = {
  nft: 50000, dex: 2000000, contract: 5000,
  gas: 50.0,  active: 10000, new: 3000,
};

const DEMO_WALLETS = [
  { addr:"0xeC0d6b3aD548A8b508dB986f33232768F8164016", label:"sample wallet" },
  { addr:"0x7d0556d55ca1a92708681e2e231733ebd922597d", label:"katana dex" },
];

const TIERS = [
  { name:"Getting Started", min:0,  max:15,  color:"oklch(0.70 0.13 30)",  dot:"#fb923c" },
  { name:"Building",        min:15, max:40,  color:"oklch(0.74 0.17 295)", dot:"#a78bfa" },
  { name:"Active Builder",  min:40, max:65,  color:"oklch(0.78 0.16 75)",  dot:"#fbbf24" },
  { name:"Power Builder",   min:65, max:85,  color:"oklch(0.82 0.14 200)", dot:"#22d3ee" },
  { name:"Elite Builder",   min:85, max:100, color:"oklch(0.86 0.18 130)", dot:"#a3e635" },
];

const REWARD = { base:1.0, bonus:1.5, max:250 };
const rewardAt    = (s) => REWARD.base*s + REWARD.bonus*(s*s)/100;
const scoreForRON = (r) => Math.min(100, Math.max(0, (-1 + Math.sqrt(1 + 0.06*r)) / 0.03));

function tier(score) { return [...TIERS].reverse().find(t => score >= t.min) || TIERS[0]; }
function nextTier(score) { return TIERS.find(t => score < t.min); }

const fmt = {
  int: (n) => Math.round(n).toLocaleString("en-US"),
  ron: (n) => n.toLocaleString("en-US", { maximumFractionDigits:4 }) + " RON",
  usd: (n) => "$" + n.toLocaleString("en-US", { maximumFractionDigits:0 }),
  pts: (n) => (n >= 0 ? "+" : "") + n.toFixed(2) + " pts",
  addrShort: (a) => a.slice(0,6) + "…" + a.slice(-4),
};

function formatRaw(k, raw) {
  if (k === "dex") return fmt.usd(raw);
  if (k === "gas") return raw.toLocaleString("en-US", { maximumFractionDigits:4 }) + " RON";
  return fmt.int(raw);
}

function formatBenchmark(k, frac) {
  const v = BENCHMARKS[k] * frac;
  return formatRaw(k, v);
}

// ── API transform ────────────────────────────────────────────────────────────
function transformResponse(apiData) {
  const sb = apiData.score_breakdown;
  return {
    label:   tier(apiData.score).name,
    balance: apiData.ron_balance,
    kind:    apiData.is_contract ? "Contract Deployer" : "EOA Wallet",
    score:   apiData.score,
    raw: {
      nft:      sb.nft_volume.raw_value,
      dex:      sb.dex_volume.raw_value,
      contract: sb.contract_volume.raw_value,
      gas:      sb.gas_spend.raw_value,
      active:   sb.active_users.raw_value,
      new:      sb.new_users.raw_value,
    },
    pct: {
      nft:      sb.nft_volume.normalized_pct,
      dex:      sb.dex_volume.normalized_pct,
      contract: sb.contract_volume.normalized_pct,
      gas:      sb.gas_spend.normalized_pct,
      active:   sb.active_users.normalized_pct,
      new:      sb.new_users.normalized_pct,
    },
    pts: {
      nft:      sb.nft_volume.contribution_to_score,
      dex:      sb.dex_volume.contribution_to_score,
      contract: sb.contract_volume.contribution_to_score,
      gas:      sb.gas_spend.contribution_to_score,
      active:   sb.active_users.contribution_to_score,
      new:      sb.new_users.contribution_to_score,
    },
    dataQuality: apiData.data_quality,
    queryWindow: apiData.query_window,
  };
}

// ── CSV export ────────────────────────────────────────────────────────────────
function exportCSV(addr, data, win) {
  const rows = [
    ["Wallet", addr],
    ["Score", data.score],
    ["Tier", data.label],
    ["RON Balance", data.balance],
    ["Window", win],
    [""],
    ["Metric", "Raw Value", "Normalized (%)", "Weight (%)", "Points Contributed"],
    ...METRICS.map(m => [
      m.label,
      data.raw[m.key],
      data.pct[m.key].toFixed(2),
      m.weight,
      data.pts[m.key].toFixed(2),
    ]),
    [""],
    ["Total Score", data.score],
    ["Est. Monthly RON", rewardAt(data.score).toFixed(2)],
  ];
  const csv = rows.map(r => r.join(",")).join("\n");
  const blob = new Blob([csv], { type:"text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ronscore-${addr.slice(0,8)}-${win}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ── Hooks ────────────────────────────────────────────────────────────────────
function useRONPrice() {
  const [price, setPrice] = useState(null);
  useEffect(() => {
    const fetch_ = () =>
      fetch("https://api.coingecko.com/api/v3/simple/price?ids=ronin&vs_currencies=usd")
        .then(r => r.json())
        .then(d => setPrice(d?.ronin?.usd ?? null))
        .catch(() => {});
    fetch_();
    const id = setInterval(fetch_, 60_000);
    return () => clearInterval(id);
  }, []);
  return price;
}

function useCountUp(target, on, dur = 900) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!on) { setV(0); return; }
    let raf, start;
    const step = (t) => {
      if (start == null) start = t;
      const p = Math.min(1, (t - start) / dur);
      setV(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, on, dur]);
  return v;
}

function useDebounce(value, delay) {
  const [deb, setDeb] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDeb(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return deb;
}

// ── Name Resolver ─────────────────────────────────────────────────────────────
function NameResolverHint({ value, onResolved }) {
  const [state, setState] = useState(null); // null | "resolving" | { addr } | { err }
  const debounced = useDebounce(value, 600);

  useEffect(() => {
    const v = debounced.trim().toLowerCase();
    if (!v.endsWith(".eth")) { setState(null); return; }
    setState("resolving");
    resolveName(v)
      .then(addr => { setState({ addr }); onResolved(addr); })
      .catch(e   => setState({ err: e.message }));
  }, [debounced]);

  if (!state) return null;
  if (state === "resolving") return (
    <div className="mt-1.5 text-[11px] font-mono flex items-center gap-1.5" style={{ color:"var(--fg-mute)" }}>
      <span className="spin-slow inline-block w-2.5 h-2.5 border border-current border-t-transparent rounded-full"/>
      resolving…
    </div>
  );
  if (state.err) return (
    <div className="mt-1.5 text-[11px] font-mono" style={{ color:"oklch(.78 .18 25)" }}>! {state.err}</div>
  );
  return (
    <div className="mt-1.5 text-[11px] font-mono" style={{ color:"var(--accent)" }}>
      → {state.addr}
    </div>
  );
}

// ── Header ───────────────────────────────────────────────────────────────────
function Header({ liveBlock, mode, setMode, ronPrice }) {
  const navigate = useNavigate();
  return (
    <header className="relative z-20 border-b" style={{ borderColor:"var(--line)" }}>
      <div className="max-w-[1180px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-2">
        <button onClick={() => { navigate("/"); setMode("single"); }} className="flex items-center gap-3">
          <div className="relative w-8 h-8 rounded-lg grid place-items-center font-display font-bold text-[15px]"
            style={{ background:"linear-gradient(135deg, var(--accent), color-mix(in oklch, var(--accent) 50%, black))", color:"#0b0d12" }}>
            R
            <span className="absolute -right-1 -bottom-1 w-2.5 h-2.5 rounded-full pulse-dot"
              style={{ background:"var(--accent)", boxShadow:"0 0 12px var(--accent)" }}/>
          </div>
          <div className="leading-tight text-left">
            <div className="font-display font-semibold text-[15px] tracking-tight">RonScore</div>
            <div className="text-[11px]" style={{ color:"var(--fg-mute)" }}>Ronin Builder Score · unofficial</div>
          </div>
        </button>

        <div className="flex items-center gap-2">
          <div className="flex chip rounded-lg p-0.5 text-[11.5px]">
            {["single","compare"].map(m => (
              <button key={m} type="button" onClick={() => { setMode(m); navigate("/"); }}
                className="px-2.5 sm:px-3 py-1.5 rounded-md font-mono transition capitalize"
                style={ m === mode
                  ? { background:"var(--accent)", color:"#0b0d12", fontWeight:600 }
                  : { color:"var(--fg-dim)" }}>
                {m === "compare" ? "⇌" : "Score"}
                <span className="hidden sm:inline">{m === "compare" ? " Compare" : ""}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3 text-[11.5px] font-mono" style={{ color:"var(--fg-dim)" }}>
          <span className="hidden md:flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full pulse-dot" style={{ background:"#22c55e" }}/>
            mainnet
          </span>
          {ronPrice != null && (
            <span className="hidden md:flex items-center gap-1.5 chip rounded-md px-2 py-0.5">
              <span className="text-[10px]" style={{ color:"var(--fg-mute)" }}>RON</span>
              <span style={{ color:"var(--accent)" }}>${ronPrice.toFixed(3)}</span>
            </span>
          )}
          <span className="hidden lg:inline">
            block <span style={{ color:"var(--fg)" }}>{liveBlock.toLocaleString()}</span> <span className="blink">▍</span>
          </span>
          <a href="https://docs.roninchain.com" target="_blank" rel="noopener noreferrer"
            className="chip px-2.5 py-1 rounded-md hover:bg-white/5 transition" style={{ color:"var(--fg-dim)" }}>
            PoD Docs ↗
          </a>
        </div>
      </div>
    </header>
  );
}

// ── Hero / Search ─────────────────────────────────────────────────────────────
function Hero({ value, setValue, value2, setValue2, win, setWin, loading, loading2, onSubmit, mode }) {
  const [resolved, setResolved] = useState(null);
  const [resolved2, setResolved2] = useState(null);
  const handleSubmit = (e) => { e.preventDefault(); onSubmit(resolved || value, resolved2 || value2); };

  return (
    <section className="relative">
      <div className="absolute inset-0 grid-bg pointer-events-none"/>
      <div className="absolute inset-0 aurora pointer-events-none"/>
      <div className="absolute inset-0 scanline pointer-events-none mix-blend-overlay"/>

      <div className="relative max-w-[1180px] mx-auto px-4 sm:px-6 pt-10 sm:pt-16 pb-8 sm:pb-10 text-center">
        <div className="inline-flex items-center gap-2 chip rounded-full px-3 py-1 text-[11px] font-mono" style={{ color:"var(--fg-dim)" }}>
          <span className="w-1.5 h-1.5 rounded-full pulse-dot" style={{ background:"var(--accent)" }}/>
          Proof of Distribution · 6 metrics · weighted scoring
        </div>

        <h1 className="mt-6 font-display font-bold tracking-tight text-[clamp(36px,7vw,84px)] leading-[.95]">
          {mode === "compare" ? (
            <>Compare two <br/><span style={{ background:"linear-gradient(90deg, var(--accent), color-mix(in oklch, var(--accent) 40%, white))", WebkitBackgroundClip:"text", backgroundClip:"text", color:"transparent" }}>Ronin builders.</span></>
          ) : (
            <>Measure how a wallet <br/><span style={{ background:"linear-gradient(90deg, var(--accent), color-mix(in oklch, var(--accent) 40%, white))", WebkitBackgroundClip:"text", backgroundClip:"text", color:"transparent" }}>builds on Ronin.</span></>
          )}
        </h1>

        <form onSubmit={handleSubmit} className="mt-9 max-w-[760px] mx-auto">
          {mode === "compare" ? (
            <div className="space-y-2">
              <div className="card focus-ring rounded-2xl p-1.5 flex items-center gap-1.5">
                <div className="pl-3 pr-1 text-[11px] font-mono" style={{ color:"var(--fg-mute)" }}>A</div>
                <input value={value} onChange={e => setValue(e.target.value)}
                  placeholder="wallet A — address or name.eth"
                  className="flex-1 bg-transparent outline-none font-mono text-[13px] py-2.5 placeholder:opacity-50"
                  style={{ color:"var(--fg)" }}/>
              </div>
              <NameResolverHint value={value} onResolved={setResolved}/>
              <div className="flex items-center gap-3">
                <div className="flex-1 h-px" style={{ background:"var(--line)" }}/>
                <span className="font-mono text-[11px]" style={{ color:"var(--fg-mute)" }}>vs</span>
                <div className="flex-1 h-px" style={{ background:"var(--line)" }}/>
              </div>
              <div className="card focus-ring rounded-2xl p-1.5 flex items-center gap-1.5">
                <div className="pl-3 pr-1 text-[11px] font-mono" style={{ color:"var(--fg-mute)" }}>B</div>
                <input value={value2} onChange={e => setValue2(e.target.value)}
                  placeholder="wallet B — address or name.eth"
                  className="flex-1 bg-transparent outline-none font-mono text-[13px] py-2.5 placeholder:opacity-50"
                  style={{ color:"var(--fg)" }}/>
              </div>
              <NameResolverHint value={value2} onResolved={setResolved2}/>
              <div className="flex items-center gap-2 pt-1">
                <div className="flex chip rounded-lg p-0.5 text-[11.5px] mr-1.5">
                  {["7d","14d","30d"].map(w => (
                    <button key={w} type="button" onClick={() => setWin(w)}
                      className="px-2.5 py-1.5 rounded-md font-mono transition"
                      style={ w === win ? { background:"var(--accent)", color:"#0b0d12", fontWeight:600 } : { color:"var(--fg-dim)" }}>
                      {w}
                    </button>
                  ))}
                </div>
                <button type="submit" disabled={loading || loading2 || !value.trim() || !value2.trim()}
                  className="flex-1 rounded-xl px-5 py-2.5 text-[13px] font-semibold transition active:scale-[.98] disabled:opacity-60"
                  style={{ background:"var(--accent)", color:"#0b0d12" }}>
                  {(loading || loading2) ? "Scoring…" : "Compare →"}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="card focus-ring rounded-2xl p-1.5 flex items-center gap-1.5"
                style={{ boxShadow:"0 30px 80px -40px var(--accent-glow)" }}>
                <div className="pl-3 pr-1 text-[11px] font-mono" style={{ color:"var(--fg-mute)" }}>0x</div>
                <input value={value} onChange={e => setValue(e.target.value)}
                  placeholder="wallet address or name.eth"
                  className="flex-1 bg-transparent outline-none font-mono text-[13px] py-3 placeholder:opacity-50 min-w-0"
                  style={{ color:"var(--fg)" }}/>
                <div className="hidden sm:flex chip rounded-lg p-0.5 text-[11.5px] mr-1.5">
                  {["7d","14d","30d"].map(w => (
                    <button key={w} type="button" onClick={() => setWin(w)}
                      className="px-2.5 py-1.5 rounded-md font-mono transition"
                      style={ w === win ? { background:"var(--accent)", color:"#0b0d12", fontWeight:600 } : { color:"var(--fg-dim)" }}>
                      {w}
                    </button>
                  ))}
                </div>
                <button type="submit" disabled={loading || !value.trim()}
                  className="rounded-xl px-4 sm:px-5 py-2.5 text-[13px] font-semibold transition active:scale-[.98] disabled:opacity-60 shrink-0"
                  style={{ background:"var(--accent)", color:"#0b0d12" }}>
                  {loading ? "…" : "→"}
                  <span className="hidden sm:inline">{loading ? "Scoring" : " Get Score"}</span>
                </button>
              </div>
              <NameResolverHint value={value} onResolved={setResolved}/>
              <div className="flex sm:hidden chip rounded-lg p-0.5 text-[11.5px] mt-2">
                {["7d","14d","30d"].map(w => (
                  <button key={w} type="button" onClick={() => setWin(w)}
                    className="flex-1 py-2 rounded-md font-mono transition"
                    style={ w === win ? { background:"var(--accent)", color:"#0b0d12", fontWeight:600 } : { color:"var(--fg-dim)" }}>
                    {w}
                  </button>
                ))}
              </div>
            </>
          )}

          {mode === "single" && (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px] font-mono" style={{ color:"var(--fg-mute)" }}>
              <span>try:</span>
              {DEMO_WALLETS.map(d => (
                <button key={d.addr} type="button" onClick={() => setValue(d.addr)}
                  className="chip px-2 py-1 rounded-md hover:bg-white/5 transition">
                  {fmt.addrShort(d.addr)} <span style={{ color:"var(--fg-dim)" }}>· {d.label}</span>
                </button>
              ))}
            </div>
          )}
        </form>
      </div>
    </section>
  );
}

// ── Identicon ─────────────────────────────────────────────────────────────────
function mulberry32(a) { return function() { a |= 0; a = a + 0x6D2B79F5 | 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function Identicon({ addr, size = "w-11 h-11" }) {
  const cells = useMemo(() => {
    const seed = parseInt(addr.slice(2,10), 16) || 1;
    const rng = mulberry32(seed);
    return Array.from({ length:25 }, () => rng() < 0.5);
  }, [addr]);
  const hues = useMemo(() => {
    const seed = parseInt(addr.slice(10,18), 16) || 7;
    return [seed % 360, (seed * 3) % 360];
  }, [addr]);
  return (
    <div className={`${size} rounded-xl overflow-hidden grid grid-cols-5 grid-rows-5 shrink-0`}
      style={{ background:`linear-gradient(135deg, oklch(.55 .12 ${hues[0]}), oklch(.65 .14 ${hues[1]}))` }}>
      {cells.map((c, i) => <div key={i} style={{ background: c ? "rgba(255,255,255,.85)" : "transparent" }}/>)}
    </div>
  );
}

// ── Radial Gauge ──────────────────────────────────────────────────────────────
function RadialGauge({ score, animate, compact = false }) {
  const value = useCountUp(score, animate, 1100);
  const pct = Math.max(0, Math.min(100, value)) / 100;
  const size = compact ? 220 : 360;
  const stroke = compact ? 10 : 14;
  const r = (size - stroke) / 2 - 8;
  const c = 2 * Math.PI * r;
  const arcLen = c * 0.75;
  const dash = arcLen * pct;
  const t = tier(score);
  const ticks = compact ? 40 : 60;
  return (
    <div className="relative w-full mx-auto" style={{ maxWidth:size, aspectRatio:"1/1" }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 w-full h-full">
        <defs>
          <linearGradient id={`gauge-grad-${compact}`} x1="0" x2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity=".95"/>
            <stop offset="100%" stopColor={t.dot}/>
          </linearGradient>
          <filter id={`gauge-glow-${compact}`}><feGaussianBlur stdDeviation="3"/></filter>
        </defs>
        <g transform={`translate(${size/2} ${size/2})`}>
          {Array.from({ length:ticks }).map((_, i) => {
            const a = (-225 + (i/(ticks-1))*270) * Math.PI/180;
            const inner = r-8, outer = r+6;
            const active = (i/(ticks-1)) <= pct;
            return <line key={i}
              x1={Math.cos(a)*inner} y1={Math.sin(a)*inner}
              x2={Math.cos(a)*outer} y2={Math.sin(a)*outer}
              stroke={active ? "var(--accent)" : "var(--line)"}
              strokeWidth={active ? 1.4 : 1} strokeLinecap="round"
              opacity={active ? .9 : .55}/>;
          })}
        </g>
        <g transform={`translate(${size/2} ${size/2}) rotate(135)`}>
          <circle r={r} fill="none" stroke="var(--line)" strokeWidth={stroke}
            strokeDasharray={`${arcLen} ${c}`} strokeLinecap="round" opacity=".35"/>
          <circle r={r} fill="none" stroke={`url(#gauge-grad-${compact})`} strokeWidth={stroke}
            strokeDasharray={`${dash} ${c}`} strokeLinecap="round"
            filter={`url(#gauge-glow-${compact})`} opacity=".9"/>
          <circle r={r} fill="none" stroke={`url(#gauge-grad-${compact})`} strokeWidth={stroke-6}
            strokeDasharray={`${dash} ${c}`} strokeLinecap="round"/>
        </g>
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <div className="text-center">
          <div className={`font-mono uppercase tracking-[0.18em] ${compact?"text-[9px]":"text-[11px]"}`} style={{ color:"var(--fg-mute)" }}>builder score</div>
          <div className="font-display font-bold tnum leading-none mt-1" style={{
            fontSize: compact ? "clamp(52px,7vw,72px)" : "clamp(96px,13vw,156px)",
            background:`linear-gradient(180deg, var(--fg), color-mix(in oklch, var(--accent) 70%, var(--fg)))`,
            WebkitBackgroundClip:"text", backgroundClip:"text", color:"transparent",
          }}>
            {value.toFixed(1)}
          </div>
          <div className={`font-mono ${compact?"text-[9px]":"text-[11px]"}`} style={{ color:"var(--fg-mute)" }}>/ 100</div>
          <div className={`mt-2 inline-flex items-center gap-1.5 chip rounded-full px-2.5 py-1 ${compact?"text-[10px]":"text-[12px]"} font-mono`}
            style={{ borderColor:`color-mix(in oklch, ${t.color} 60%, var(--line))` }}>
            <span className="w-1.5 h-1.5 rounded-full pulse-dot" style={{ background:t.dot, boxShadow:"0 0 10px "+t.dot }}/>
            <span style={{ color:t.color }}>{t.name}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Share Button ──────────────────────────────────────────────────────────────
function ShareButton({ addr, addr2 }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    const path = addr2
      ? `/compare/${addr}/${addr2}`
      : `/wallet/${addr}`;
    const url = `${window.location.origin}${path}`;
    navigator.clipboard?.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };
  return (
    <button onClick={copy}
      className="chip rounded-lg px-3 py-1.5 text-[11.5px] font-mono hover:bg-white/5 transition flex items-center gap-1.5"
      style={{ color: copied ? "var(--accent)" : "var(--fg-dim)" }}>
      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5"><path d="M10 2H6a1 1 0 00-1 1v8a1 1 0 001 1h6a1 1 0 001-1V5l-3-3z" fill="none" stroke="currentColor" strokeWidth="1.4"/><path d="M10 2v3h3" fill="none" stroke="currentColor" strokeWidth="1.4"/><path d="M4 4H3a1 1 0 00-1 1v8a1 1 0 001 1h6a1 1 0 001-1v-1" fill="none" stroke="currentColor" strokeWidth="1.4"/></svg>
      {copied ? "copied!" : "share link"}
    </button>
  );
}

// ── Share Section ─────────────────────────────────────────────────────────────
function ShareSection({ addr, data }) {
  const scoreVal = data.score;
  const ronVal   = rewardAt(scoreVal).toFixed(1);
  const tierName = tier(scoreVal).name;
  const ogImgUrl = `${API_BASE}/og/image/${addr}?score=${scoreVal}&ron=${ronVal}`;
  const ogUrl    = `${API_BASE}/og/${addr}?score=${scoreVal}&ron=${ronVal}`;
  const tweetText = `My Ronin Builder Score is ${scoreVal.toFixed(1)}/100 — ${tierName}\nEst. ${ronVal} RON/month from Proof of Distribution rewards\n\n`;
  const tweetUrl  = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}&url=${encodeURIComponent(ogUrl)}`;

  return (
    <div className="card p-4 space-y-3">
      <div className="text-[10.5px] font-mono uppercase tracking-[.18em]" style={{ color:"var(--fg-mute)" }}>share your score</div>
      <a href={ogImgUrl} target="_blank" rel="noopener noreferrer" className="block rounded-xl overflow-hidden lift"
        style={{ border:"1px solid var(--line)" }} title="Click to open full card">
        <img src={ogImgUrl} alt="Score card" className="w-full block"/>
      </a>
      <div className="flex gap-2">
        <a href={tweetUrl} target="_blank" rel="noopener noreferrer"
          className="flex-1 chip rounded-lg px-3 py-2 text-[12px] font-mono hover:bg-white/5 transition flex items-center justify-center gap-1.5"
          style={{ color:"var(--fg-dim)" }}>
          <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="currentColor"><path d="M12.6 2h2.1L9.9 7.4 15.5 14h-4l-3.3-4.3L4.6 14H2.5l5.2-5.8L2 2h4.1l3 3.9L12.6 2zm-.7 10.8h1.2L4.2 3.2H2.9l9 9.6z"/></svg>
          Post to X
        </a>
        <ShareButton addr={addr}/>
      </div>
    </div>
  );
}

// ── Post to X (compare) ───────────────────────────────────────────────────────
function PostToX({ addr, data, addr2, data2 }) {
  const scoreA = data.score.toFixed(1);
  const scoreB = data2.score.toFixed(1);
  const text = `I compared two Ronin builders on RonScore:\n\n${fmt.addrShort(addr)} → ${scoreA}/100 · ${tier(data.score).name}\n${fmt.addrShort(addr2)} → ${scoreB}/100 · ${tier(data2.score).name}\n\n`;
  const shareUrl = `${window.location.origin}/compare/${addr}/${addr2}`;
  const tweetUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl)}`;
  return (
    <a href={tweetUrl} target="_blank" rel="noopener noreferrer"
      className="chip rounded-lg px-3 py-1.5 text-[11.5px] font-mono hover:bg-white/5 transition flex items-center gap-1.5"
      style={{ color:"var(--fg-dim)" }}>
      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="currentColor"><path d="M12.6 2h2.1L9.9 7.4 15.5 14h-4l-3.3-4.3L4.6 14H2.5l5.2-5.8L2 2h4.1l3 3.9L12.6 2zm-.7 10.8h1.2L4.2 3.2H2.9l9 9.6z"/></svg>
      Post to X
    </a>
  );
}

// ── Embed Code ────────────────────────────────────────────────────────────────
function EmbedCode({ addr }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const embedUrl = `${window.location.origin}/embed/${addr}`;
  const snippet  = `<iframe src="${embedUrl}" width="420" height="60" frameborder="0" style="border:none;border-radius:12px;overflow:hidden;"></iframe>`;

  const copy = () => {
    navigator.clipboard?.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div>
      <button onClick={() => setOpen(o => !o)}
        className="w-full chip rounded-lg px-3 py-2 text-[12px] font-mono hover:bg-white/5 transition flex items-center gap-1.5 justify-center"
        style={{ color:"var(--fg-dim)" }}>
        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.4"><rect x="1" y="4" width="14" height="8" rx="2"/><path d="M5 7l-2 1 2 1M11 7l2 1-2 1" strokeLinecap="round" strokeLinejoin="round"/></svg>
        {open ? "hide embed code" : "get embed code"}
      </button>
      {open && (
        <div className="mt-2 card-inset p-3 space-y-2">
          <div className="text-[10.5px] font-mono" style={{ color:"var(--fg-mute)" }}>
            Drop this into any HTML page or portfolio site:
          </div>
          <div className="relative">
            <pre className="font-mono text-[10px] p-3 rounded-lg overflow-x-auto"
              style={{ background:"oklch(0.15 0.02 260)", color:"var(--accent)", lineHeight:1.5 }}>
              {snippet}
            </pre>
            <button onClick={copy}
              className="absolute top-2 right-2 chip rounded px-2 py-1 text-[10px] font-mono hover:bg-white/5 transition"
              style={{ color: copied ? "var(--accent)" : "var(--fg-mute)" }}>
              {copied ? "copied!" : "copy"}
            </button>
          </div>
          <div className="text-[10px] font-mono" style={{ color:"var(--fg-mute)" }}>
            Preview: <a href={embedUrl} target="_blank" rel="noopener noreferrer" className="hover:opacity-70 transition" style={{ color:"var(--accent)" }}>{embedUrl} ↗</a>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Wallet Identity ───────────────────────────────────────────────────────────
function WalletIdentity({ addr, data, win }) {
  const [copied, setCopied] = useState(false);
  const copy = () => { navigator.clipboard?.writeText(addr); setCopied(true); setTimeout(() => setCopied(false), 1100); };
  return (
    <div className="card p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div className="text-[10.5px] font-mono uppercase tracking-[0.18em]" style={{ color:"var(--fg-mute)" }}>wallet</div>
        <span className="chip rounded-md px-2 py-0.5 text-[10.5px] font-mono" style={{ color:"var(--fg-dim)" }}>{data.kind}</span>
      </div>
      <button onClick={copy} className="text-left flex items-center gap-2">
        <Identicon addr={addr}/>
        <div className="min-w-0 flex-1">
          <div className="font-mono text-[12.5px] truncate" style={{ color:"var(--fg)" }}>{addr}</div>
          <div className="text-[11px]" style={{ color:"var(--fg-mute)" }}>{copied ? "copied" : "click to copy"}</div>
        </div>
      </button>
      <div className="grid grid-cols-2 gap-2">
        <div className="card-inset px-3 py-2.5">
          <div className="text-[10.5px] font-mono uppercase tracking-[.16em]" style={{ color:"var(--fg-mute)" }}>balance</div>
          <div className="font-mono text-[15.5px] mt-0.5 tnum">{fmt.ron(data.balance)}</div>
        </div>
        <div className="card-inset px-3 py-2.5">
          <div className="text-[10.5px] font-mono uppercase tracking-[.16em]" style={{ color:"var(--fg-mute)" }}>window</div>
          <div className="font-mono text-[15.5px] mt-0.5 tnum">
            {win} <span style={{ color:"var(--fg-mute)" }}>· {data.queryWindow?.blocks_scanned?.toLocaleString() ?? "—"} blocks</span>
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between text-[11px] font-mono" style={{ color:"var(--fg-mute)" }}>
        <span>tx <span style={{ color:"var(--fg)" }}>{fmt.int(data.raw.contract)}</span></span>
        <span>users <span style={{ color:"var(--fg)" }}>{fmt.int(data.raw.active)}</span></span>
        <span>nft tx <span style={{ color:"var(--fg)" }}>{fmt.int(data.raw.nft)}</span></span>
      </div>
    </div>
  );
}

// ── Metric Icon ───────────────────────────────────────────────────────────────
function MetricIcon({ kind }) {
  const map = {
    nft:      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5"><path d="M3 5l5-3 5 3v6l-5 3-5-3V5z" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>,
    dex:      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5"><path d="M3 11h10M3 5h10M3 11l3-3M13 5l-3 3" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round"/></svg>,
    contract: <svg viewBox="0 0 16 16" className="w-3.5 h-3.5"><rect x="3" y="3" width="10" height="10" rx="1.5" stroke="currentColor" strokeWidth="1.5" fill="none"/><path d="M6 7h4M6 10h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>,
    gas:      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5"><path d="M5 3h4l2 2v8H5V3z" fill="none" stroke="currentColor" strokeWidth="1.5"/><path d="M11 7l1.5-.5V11" fill="none" stroke="currentColor" strokeWidth="1.5"/></svg>,
    active:   <svg viewBox="0 0 16 16" className="w-3.5 h-3.5"><circle cx="6" cy="6" r="2.5" stroke="currentColor" strokeWidth="1.5" fill="none"/><path d="M2 13c0-2 2-3.5 4-3.5s4 1.5 4 3.5" stroke="currentColor" strokeWidth="1.5" fill="none"/><circle cx="11.5" cy="6" r="1.8" stroke="currentColor" strokeWidth="1.3" fill="none"/></svg>,
    new:      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5"><circle cx="8" cy="6" r="2.5" stroke="currentColor" strokeWidth="1.5" fill="none"/><path d="M3 13c0-2.5 2.2-4 5-4s5 1.5 5 4" stroke="currentColor" strokeWidth="1.5" fill="none"/><path d="M11 3v3M9.5 4.5h3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/></svg>,
  };
  const colorVar = { nft:"--m-nft", dex:"--m-dex", contract:"--m-contract", gas:"--m-gas", active:"--m-active", new:"--m-new" }[kind];
  return (
    <div className="w-7 h-7 rounded-lg grid place-items-center shrink-0"
      style={{ background:`color-mix(in oklch, var(${colorVar}) 18%, transparent)`, color:`var(${colorVar})` }}>
      {map[kind]}
    </div>
  );
}

// ── Metric Row ────────────────────────────────────────────────────────────────
function MetricRow({ m, raw, pct, pts, animate }) {
  const v = useCountUp(pct, animate, 900);
  const ptsAnim = useCountUp(pts, animate, 900);
  return (
    <div className="card-inset px-5 py-4 lift relative overflow-hidden">
      <div className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r"
        style={{ background:`var(${m.varColor})`, boxShadow:`0 0 12px var(${m.varColor})` }}/>
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <MetricIcon kind={m.key}/>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[14px]" style={{ color:"var(--fg)" }}>{m.label}</span>
              <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded"
                style={{ background:`color-mix(in oklch, var(${m.varColor}) 20%, transparent)`, color:`var(${m.varColor})` }}>
                {m.weight.toFixed(2)}% weight
              </span>
            </div>
            <div className="text-[11.5px] mt-0.5 truncate" style={{ color:"var(--fg-mute)" }}>{m.desc}</div>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="font-mono tnum text-[15px]" style={{ color:"var(--fg)" }}>{formatRaw(m.key, raw)}</div>
          <div className="font-mono tnum text-[12px] mt-0.5" style={{ color: pts > 0 ? `var(${m.varColor})` : "var(--fg-mute)" }}>{fmt.pts(ptsAnim)}</div>
        </div>
      </div>
      <div className="mt-3 relative h-2 rounded-full overflow-hidden" style={{ background:"oklch(0.28 0.02 260 / .6)" }}>
        <div className="absolute inset-y-0 left-0 rounded-full" style={{
          width:`${Math.max(0, Math.min(100, v))}%`,
          background:`linear-gradient(90deg, color-mix(in oklch, var(${m.varColor}) 60%, transparent), var(${m.varColor}))`,
          boxShadow:`0 0 14px var(${m.varColor})`,
        }}/>
        {[0.25,0.5,0.75].map(p => (
          <span key={p} className="absolute top-0 bottom-0 w-px"
            style={{ left:`${p*100}%`, background:"oklch(0.45 0 0 / .35)" }}/>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] font-mono" style={{ color:"var(--fg-mute)" }}>
        <span>{v.toFixed(1)}% of benchmark</span>
        <span>max {m.weight.toFixed(2)} pts</span>
      </div>
    </div>
  );
}

// ── Metric Compare Row ─────────────────────────────────────────────────────────
function MetricCompareRow({ m, dataA, dataB }) {
  const pctA = dataA?.pct[m.key] || 0;
  const pctB = dataB?.pct[m.key] || 0;
  const aWins = pctA > pctB;
  const tied  = Math.abs(pctA - pctB) < 0.5;
  return (
    <div className="card-inset px-4 py-3">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4">
        <div className="text-right">
          <div className="font-mono text-[12.5px]" style={{ color: !tied && aWins ? "var(--fg)" : "var(--fg-dim)" }}>
            {formatRaw(m.key, dataA?.raw[m.key] || 0)}
            {!tied && aWins && <span className="ml-1.5 text-[9px] font-mono px-1 py-0.5 rounded" style={{ background:`var(${m.varColor})`, color:"#0b0d12" }}>W</span>}
          </div>
          <div className="mt-1.5 flex justify-end">
            <div className="h-1.5 rounded-full overflow-hidden" style={{ width:"80px", background:"oklch(0.28 0.02 260)" }}>
              <div className="h-full float-right rounded-full transition-all duration-700"
                style={{ width:`${Math.min(100,pctA)}%`, background:`var(${m.varColor})` }}/>
            </div>
          </div>
          <div className="text-[10px] font-mono mt-0.5" style={{ color:"var(--fg-mute)" }}>{pctA.toFixed(1)}%</div>
        </div>

        <div className="text-center flex flex-col items-center gap-1">
          <MetricIcon kind={m.key}/>
          <div className="text-[10px] font-mono whitespace-nowrap" style={{ color:"var(--fg-mute)" }}>{m.label}</div>
          <div className="text-[9px] font-mono" style={{ color:"var(--fg-mute)" }}>{m.weight}% wt</div>
        </div>

        <div className="text-left">
          <div className="font-mono text-[12.5px]" style={{ color: !tied && !aWins ? "var(--fg)" : "var(--fg-dim)" }}>
            {!tied && !aWins && <span className="mr-1.5 text-[9px] font-mono px-1 py-0.5 rounded" style={{ background:`var(${m.varColor})`, color:"#0b0d12" }}>W</span>}
            {formatRaw(m.key, dataB?.raw[m.key] || 0)}
          </div>
          <div className="mt-1.5">
            <div className="h-1.5 rounded-full overflow-hidden" style={{ width:"80px", background:"oklch(0.28 0.02 260)" }}>
              <div className="h-full rounded-full transition-all duration-700"
                style={{ width:`${Math.min(100,pctB)}%`, background:`var(${m.varColor})` }}/>
            </div>
          </div>
          <div className="text-[10px] font-mono mt-0.5" style={{ color:"var(--fg-mute)" }}>{pctB.toFixed(1)}%</div>
        </div>
      </div>
    </div>
  );
}

// ── Breakdown Header ──────────────────────────────────────────────────────────
function BreakdownHeader({ addr, data, win }) {
  const total = METRICS.reduce((s, m) => s + (data.pts[m.key] || 0), 0);
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-[10.5px] font-mono uppercase tracking-[0.18em]" style={{ color:"var(--fg-mute)" }}>score breakdown</div>
          <div className="mt-1 font-display font-semibold text-[18px]">6 Proof of Distribution metrics</div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => exportCSV(addr, data, win)}
            className="chip rounded-lg px-2.5 py-1.5 text-[11px] font-mono hover:bg-white/5 transition flex items-center gap-1.5"
            style={{ color:"var(--fg-dim)" }}>
            <svg viewBox="0 0 16 16" className="w-3 h-3"><path d="M8 2v8M5 7l3 3 3-3M3 12h10" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>
            CSV
          </button>
          <div className="text-right">
            <div className="text-[10.5px] font-mono uppercase tracking-[.16em]" style={{ color:"var(--fg-mute)" }}>contributed</div>
            <div className="font-mono tnum text-[16px]">{total.toFixed(2)} <span className="text-[12px]" style={{ color:"var(--fg-mute)" }}>/ 100</span></div>
          </div>
        </div>
      </div>
      <div className="mt-3 flex h-2.5 rounded-full overflow-hidden" style={{ background:"oklch(.28 .02 260 / .6)" }}>
        {METRICS.map(m => {
          const w = data.pts[m.key] || 0;
          if (w <= 0) return null;
          return <span key={m.key} title={`${m.label} · ${w.toFixed(2)} pts`}
            style={{ width:`${w}%`, background:`var(${m.varColor})`, boxShadow:`0 0 12px var(${m.varColor})` }}/>;
        })}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono" style={{ color:"var(--fg-dim)" }}>
        {METRICS.map(m => (
          <span key={m.key} className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-sm" style={{ background:`var(${m.varColor})` }}/>
            {m.label} <span style={{ color:"var(--fg-mute)" }}>{(data.pts[m.key]||0).toFixed(2)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

// ── Data Quality ──────────────────────────────────────────────────────────────
function DataQualityBlock({ dataQuality }) {
  const notes = dataQuality?.estimation_notes || [];
  const method = dataQuality?.method || "—";
  return (
    <div className="card p-5">
      <div className="flex items-center gap-2">
        <span className="w-1.5 h-1.5 rounded-full pulse-dot" style={{ background:"#fbbf24" }}/>
        <div className="text-[10.5px] font-mono uppercase tracking-[0.18em]" style={{ color:"var(--fg-mute)" }}>data quality</div>
        <div className="ml-auto chip rounded-md px-2 py-0.5 text-[10.5px] font-mono" style={{ color:"var(--fg-dim)" }}>{method}</div>
      </div>
      <ul className="mt-3 space-y-1.5 font-mono text-[12px]" style={{ color:"var(--fg-dim)" }}>
        {notes.map((r, i) => <li key={i} className="flex gap-2"><span style={{ color:"var(--fg-mute)" }}>—</span>{r}</li>)}
      </ul>
    </div>
  );
}

// ── Reward Curve ──────────────────────────────────────────────────────────────
const RewardCurve = ({ score, scoreB, target, setTarget, hover, setHover }) => {
  const W = 720, H = 220, P = { l:44, r:16, t:14, b:22 };
  const xS = (s) => P.l + (s/100) * (W-P.l-P.r);
  const yS = (r) => H - P.b - (r/REWARD.max) * (H-P.t-P.b);
  const pts = Array.from({ length:101 }, (_,s) => [xS(s), yS(rewardAt(s))]);
  const linePath = pts.map((p,i) => (i===0?"M":"L")+p[0].toFixed(2)+" "+p[1].toFixed(2)).join(" ");
  const areaPath = linePath + ` L ${xS(100)} ${yS(0)} L ${xS(0)} ${yS(0)} Z`;
  const svgRef = useRef(null);
  const playing = hover != null ? hover : target;
  const onMove = (e) => {
    const rect = svgRef.current.getBoundingClientRect();
    const x = (e.clientX-rect.left)*(W/rect.width);
    setHover(+Math.max(0,Math.min(100,((x-P.l)/(W-P.l-P.r))*100)).toFixed(1));
  };
  return (
    <div className="mt-4 relative rounded-xl overflow-hidden" style={{ background:"oklch(0.20 0.025 260)", border:"1px solid var(--line)" }}>
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block cursor-crosshair"
        onMouseMove={onMove} onMouseLeave={() => setHover(null)}
        onClick={(e) => { const rect=svgRef.current.getBoundingClientRect(); const x=(e.clientX-rect.left)*(W/rect.width); setTarget(Math.round(Math.max(0,Math.min(100,((x-P.l)/(W-P.l-P.r))*100)))); }}>
        <defs>
          <linearGradient id="area-grad" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity=".40"/>
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0"/>
          </linearGradient>
          <linearGradient id="line-grad" x1="0" x2="1">
            <stop offset="0%" stopColor="oklch(.7 .14 295)"/>
            <stop offset="100%" stopColor="oklch(.86 .18 130)"/>
          </linearGradient>
          <filter id="line-glow"><feGaussianBlur stdDeviation="2.5"/></filter>
        </defs>
        {TIERS.map(t => (
          <rect key={t.name} x={xS(t.min)} y={P.t} width={xS(t.max)-xS(t.min)} height={H-P.t-P.b}
            fill={t.color} opacity={t.min<=score && score<t.max ? 0.08 : 0.04}/>
        ))}
        {[0,50,100,150,200,250].map(r => (
          <g key={r}>
            <line x1={P.l} x2={W-P.r} y1={yS(r)} y2={yS(r)} stroke="var(--line)" strokeDasharray="2 4" opacity=".55"/>
            <text x={P.l-8} y={yS(r)+3} textAnchor="end" fontFamily="JetBrains Mono,monospace" fontSize="9.5" fill="var(--fg-mute)">{r}</text>
          </g>
        ))}
        <path d={areaPath} fill="url(#area-grad)"/>
        <path d={linePath} fill="none" stroke="url(#line-grad)" strokeWidth="2.5" filter="url(#line-glow)" opacity=".7"/>
        <path d={linePath} fill="none" stroke="url(#line-grad)" strokeWidth="1.5"/>
        <line x1={xS(score)} x2={xS(score)} y1={yS(rewardAt(score))} y2={H-P.b} stroke="var(--accent)" strokeWidth="1" strokeDasharray="3 3" opacity=".7"/>
        <circle cx={xS(score)} cy={yS(rewardAt(score))} r="9" fill="var(--accent)" opacity=".22"/>
        <circle cx={xS(score)} cy={yS(rewardAt(score))} r="4.5" fill="var(--accent)" stroke="#0b0d12" strokeWidth="2"/>
        <g transform={`translate(${xS(score)} ${yS(rewardAt(score))-16})`}>
          <rect x="-22" y="-12" width="44" height="14" rx="3" fill="#0b0d12" stroke="var(--accent)" strokeOpacity=".6"/>
          <text x="0" y="-2" textAnchor="middle" fontFamily="JetBrains Mono,monospace" fontSize="9" fill="var(--accent)">{scoreB != null ? "A" : "YOU"} · {score.toFixed(1)}</text>
        </g>
        {scoreB != null && (
          <>
            <line x1={xS(scoreB)} x2={xS(scoreB)} y1={yS(rewardAt(scoreB))} y2={H-P.b} stroke="#a78bfa" strokeWidth="1" strokeDasharray="3 3" opacity=".7"/>
            <circle cx={xS(scoreB)} cy={yS(rewardAt(scoreB))} r="4.5" fill="#a78bfa" stroke="#0b0d12" strokeWidth="2"/>
            <g transform={`translate(${xS(scoreB)} ${yS(rewardAt(scoreB))-16})`}>
              <rect x="-22" y="-12" width="44" height="14" rx="3" fill="#0b0d12" stroke="#a78bfa" strokeOpacity=".6"/>
              <text x="0" y="-2" textAnchor="middle" fontFamily="JetBrains Mono,monospace" fontSize="9" fill="#a78bfa">B · {scoreB.toFixed(1)}</text>
            </g>
          </>
        )}
        {scoreB == null && (
          <>
            <line x1={xS(playing)} x2={xS(playing)} y1={P.t} y2={H-P.b} stroke="oklch(0.86 0.18 130)" strokeWidth="1" strokeDasharray="2 4" opacity=".55"/>
            <circle cx={xS(playing)} cy={yS(rewardAt(playing))} r="5" fill="oklch(0.86 0.18 130)" stroke="#0b0d12" strokeWidth="2"/>
            <g transform={`translate(${xS(playing)+(playing>80?-56:8)} ${yS(rewardAt(playing))-8})`}>
              <rect x="0" y="-10" width="60" height="22" rx="4" fill="#0b0d12" stroke="oklch(0.86 0.18 130)" strokeOpacity=".6"/>
              <text x="6" y="0" fontFamily="JetBrains Mono,monospace" fontSize="9" fill="var(--fg-mute)">score {playing.toFixed(0)}</text>
              <text x="6" y="9" fontFamily="JetBrains Mono,monospace" fontSize="10" fill="oklch(0.86 0.18 130)" fontWeight="600">{rewardAt(playing).toFixed(1)} RON</text>
            </g>
          </>
        )}
      </svg>
    </div>
  );
};

// ── Tier Ladder ───────────────────────────────────────────────────────────────
function TierLadder({ score }) {
  return (
    <div className="mt-5">
      <div className="text-[10.5px] font-mono uppercase tracking-[0.18em] mb-2.5" style={{ color:"var(--fg-mute)" }}>tier ladder · monthly RON estimate</div>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {TIERS.map(t => {
          const active = score >= t.min && score < (t.max + 0.01);
          return (
            <div key={t.name} className={`card-inset px-3 py-2.5 relative overflow-hidden ${active?"lift":""}`}
              style={{
                borderColor: active ? t.color : "var(--line)",
                background: active ? `linear-gradient(180deg, color-mix(in oklch, ${t.color} 14%, var(--bg-2)), var(--bg-2))` : "var(--bg-2)",
                boxShadow: active ? `0 0 28px -10px ${t.color}` : "none"
              }}>
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full" style={{ background:t.dot, boxShadow:active?`0 0 8px ${t.dot}`:"none" }}/>
                <span className="text-[11px] font-semibold" style={{ color:t.color }}>{t.name}</span>
              </div>
              <div className="mt-1 font-mono tnum text-[13.5px]" style={{ color: active ? "var(--fg)" : "var(--fg-dim)" }}>
                {rewardAt(t.min).toFixed(0)}–{rewardAt(t.max).toFixed(0)} <span className="text-[10.5px]" style={{ color:"var(--fg-mute)" }}>RON</span>
              </div>
              <div className="text-[10.5px] font-mono" style={{ color:"var(--fg-mute)" }}>score {t.min}–{t.max}</div>
              {active && <div className="absolute right-2 top-2 text-[9px] font-mono px-1.5 py-0.5 rounded" style={{ background:t.color, color:"#0b0d12", fontWeight:700 }}>YOU</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── What It Takes ─────────────────────────────────────────────────────────────
function WhatItTakes({ currentScore, ronPrice }) {
  const [targetRON, setTargetRON] = useState(Math.round(rewardAt(currentScore) + 30));
  const needed = scoreForRON(targetRON);
  const gap = Math.max(0, needed - currentScore);
  const frac = needed / 100;
  return (
    <div className="card p-5">
      <div className="text-[10.5px] font-mono uppercase tracking-[0.18em]" style={{ color:"var(--fg-mute)" }}>what it takes</div>
      <div className="mt-1 font-display font-semibold text-[18px]">Reverse-engineer your target</div>
      <div className="mt-4 flex items-center gap-3">
        <span className="text-[13px] font-mono shrink-0" style={{ color:"var(--fg-dim)" }}>I want</span>
        <input type="range" min={1} max={250} step={1} value={targetRON}
          onChange={e => setTargetRON(+e.target.value)} className="flex-1 ronscore-slider"/>
        <div className="font-mono text-[14px] tnum w-28 text-right">
          <span style={{ color:"var(--accent)" }}>{targetRON}</span>
          <span className="text-[11px] ml-1" style={{ color:"var(--fg-mute)" }}>RON/mo</span>
          {ronPrice && <div className="text-[10px] font-mono" style={{ color:"var(--fg-mute)" }}>${(targetRON * ronPrice).toFixed(2)}</div>}
        </div>
      </div>

      <div className="mt-4 grid sm:grid-cols-3 gap-3">
        <div className="card-inset p-3">
          <div className="text-[10px] font-mono uppercase tracking-[.16em]" style={{ color:"var(--fg-mute)" }}>required score</div>
          <div className="font-mono tnum text-[22px] mt-1" style={{ color:"var(--fg)" }}>{needed.toFixed(1)}</div>
          <div className="text-[10.5px] font-mono mt-0.5" style={{ color: gap > 0 ? "oklch(.78 .18 25)" : "#86efac" }}>
            {gap > 0 ? `+${gap.toFixed(1)} pts needed` : "already there!"}
          </div>
        </div>
        <div className="card-inset p-3">
          <div className="text-[10px] font-mono uppercase tracking-[.16em]" style={{ color:"var(--fg-mute)" }}>est. reward</div>
          <div className="font-mono tnum text-[22px] mt-1" style={{ color:"var(--accent)" }}>{targetRON} RON</div>
          <div className="text-[10.5px] font-mono mt-0.5" style={{ color:"var(--fg-mute)" }}>
            vs {rewardAt(currentScore).toFixed(1)} RON now
          </div>
        </div>
        <div className="card-inset p-3">
          <div className="text-[10px] font-mono uppercase tracking-[.16em]" style={{ color:"var(--fg-mute)" }}>tier</div>
          <div className="font-mono text-[13px] mt-1" style={{ color: tier(needed).color }}>{tier(needed).name}</div>
          <div className="text-[10.5px] font-mono mt-0.5" style={{ color:"var(--fg-mute)" }}>
            at score {needed.toFixed(0)}
          </div>
        </div>
      </div>

      <div className="mt-4">
        <div className="text-[10.5px] font-mono uppercase tracking-[.16em] mb-2" style={{ color:"var(--fg-mute)" }}>
          activity needed (per metric, uniform distribution)
        </div>
        <div className="space-y-2">
          {METRICS.map(m => (
            <div key={m.key} className="flex items-center gap-3">
              <MetricIcon kind={m.key}/>
              <div className="text-[11px] sm:text-[12px] font-semibold w-20 sm:w-28 shrink-0" style={{ color:"var(--fg-dim)" }}>{m.label}</div>
              <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background:"oklch(0.28 0.02 260)" }}>
                <div className="h-full rounded-full" style={{
                  width:`${Math.min(100, frac*100)}%`,
                  background:`var(${m.varColor})`,
                }}/>
              </div>
              <div className="font-mono text-[12px] tnum w-32 text-right" style={{ color:`var(${m.varColor})` }}>
                {formatBenchmark(m.key, frac)}
              </div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] font-mono" style={{ color:"var(--fg-mute)" }}>
          These are estimates assuming uniform performance across all metrics. Specializing in high-weight metrics (NFT, DEX) may get you there faster.
        </p>
      </div>
    </div>
  );
}

// ── Reward Projection ─────────────────────────────────────────────────────────
function RewardProjection({ score, scoreB, ronPrice }) {
  const [hover, setHover] = useState(null);
  const [target, setTarget] = useState(Math.min(100, Math.round(score) + 20));
  const earned = rewardAt(score);
  const targeted = rewardAt(target);
  const upside = targeted - earned;
  const toUSD = (ron) => ronPrice ? ` · $${(ron * ronPrice).toFixed(2)}` : "";
  const next = nextTier(score);
  const toNext = next ? (next.min - score) : 0;
  return (
    <div className="card p-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="text-[10.5px] font-mono uppercase tracking-[0.18em]" style={{ color:"var(--fg-mute)" }}>reward projection</div>
          <div className="mt-1 font-display font-semibold text-[18px]">How RON scales with your score</div>
          <div className="text-[12px]" style={{ color:"var(--fg-dim)" }}>Illustrative — curve is non-linear, top builders earn disproportionately more.</div>
        </div>
        <div className="flex items-center gap-2">
          <div className="card-inset px-3 py-2 text-right">
            <div className="text-[10.5px] font-mono uppercase tracking-[0.16em]" style={{ color:"var(--fg-mute)" }}>at your score</div>
            <div className="font-mono tnum text-[16px]">{earned.toFixed(2)} <span className="text-[11px]" style={{ color:"var(--fg-mute)" }}>RON / mo</span></div>
            {ronPrice && <div className="text-[11px] font-mono" style={{ color:"var(--fg-mute)" }}>${(earned * ronPrice).toFixed(2)} USD</div>}
          </div>
          {scoreB == null && (
            <div className="card-inset px-3 py-2 text-right" style={{ borderColor:"color-mix(in oklch, var(--accent) 50%, var(--line))" }}>
              <div className="text-[10.5px] font-mono uppercase tracking-[0.16em]" style={{ color:"var(--accent)" }}>at score {target}</div>
              <div className="font-mono tnum text-[16px]">{targeted.toFixed(2)} <span className="text-[11px]" style={{ color:"var(--fg-mute)" }}>RON</span></div>
              {ronPrice && <div className="text-[11px] font-mono" style={{ color:"var(--fg-mute)" }}>${(targeted * ronPrice).toFixed(2)} USD</div>}
            </div>
          )}
        </div>
      </div>
      <RewardCurve score={score} scoreB={scoreB} target={target} setTarget={setTarget} hover={hover} setHover={setHover}/>
      <div className="mt-3 flex items-center justify-between text-[11px] font-mono" style={{ color:"var(--fg-mute)" }}>
        <span>0</span><span>20</span><span>40</span><span>60</span><span>80</span><span>100</span>
      </div>
      {scoreB == null && (
        <>
          <div className="mt-4 flex items-center gap-3">
            <div className="text-[11px] font-mono uppercase tracking-[0.16em] shrink-0" style={{ color:"var(--fg-mute)" }}>what if →</div>
            <input type="range" min={0} max={100} step={1} value={target}
              onChange={(e) => setTarget(+e.target.value)} className="flex-1 ronscore-slider"/>
            <div className="font-mono text-[12.5px] tnum w-12 text-right">{target}</div>
          </div>
          <div className="mt-4 grid sm:grid-cols-2 gap-3">
            <div className="card-inset p-3 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg grid place-items-center" style={{ background:"color-mix(in oklch, var(--accent) 18%, transparent)", color:"var(--accent)" }}>
                <svg viewBox="0 0 16 16" className="w-4 h-4"><path d="M3 12l4-5 3 3 3-5" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </div>
              <div>
                <div className="text-[11px] font-mono uppercase tracking-[0.16em]" style={{ color:"var(--fg-mute)" }}>upside at target</div>
                <div className="font-mono tnum text-[15px]">
                  <span style={{ color: upside >= 0 ? "#86efac" : "#fca5a5" }}>{upside >= 0?"+":""}{upside.toFixed(2)} RON</span>
                  <span className="ml-1 text-[11px]" style={{ color:"var(--fg-mute)" }}>· per month</span>
                </div>
                {ronPrice && <div className="text-[11px] font-mono mt-0.5" style={{ color:"var(--fg-mute)" }}>{upside >= 0 ? "+" : ""}${(upside * ronPrice).toFixed(2)} USD</div>}
              </div>
            </div>
            {next ? (
              <div className="card-inset p-3 flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg grid place-items-center" style={{ background:`color-mix(in oklch, ${next.color} 22%, transparent)`, color:next.color }}>
                  <svg viewBox="0 0 16 16" className="w-4 h-4"><path d="M8 2v12M3 7l5-5 5 5" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round"/></svg>
                </div>
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-[0.16em]" style={{ color:"var(--fg-mute)" }}>next tier — <span style={{ color:next.color }}>{next.name}</span></div>
                  <div className="font-mono tnum text-[15px]">
                    <span style={{ color:"var(--fg)" }}>+{toNext.toFixed(1)} pts</span>
                    <span className="mx-2" style={{ color:"var(--fg-mute)" }}>→</span>
                    <span style={{ color:"var(--fg)" }}>{rewardAt(next.min).toFixed(0)} RON</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="card-inset p-3 flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg grid place-items-center" style={{ background:"color-mix(in oklch, #a3e635 22%, transparent)", color:"#a3e635" }}>
                  <svg viewBox="0 0 16 16" className="w-4 h-4"><path d="M8 1l1.8 4 4.4.4-3.4 3 1 4.4L8 10.6 4.2 12.8l1-4.4-3.4-3L6.2 5 8 1z" fill="currentColor"/></svg>
                </div>
                <div>
                  <div className="text-[11px] font-mono uppercase tracking-[0.16em]" style={{ color:"var(--fg-mute)" }}>top tier reached</div>
                  <div className="font-mono text-[13px]" style={{ color:"#a3e635" }}>Elite Builder · max rewards</div>
                </div>
              </div>
            )}
          </div>
          <TierLadder score={score}/>
        </>
      )}
    </div>
  );
}

// ── Loading Shell ─────────────────────────────────────────────────────────────
function LoadingShell({ double = false }) {
  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 pb-24">
      <div className={`grid gap-4 sm:gap-6 ${double ? "md:grid-cols-2" : "lg:grid-cols-[420px_1fr]"}`}>
        {Array.from({ length: double ? 2 : 1 }).map((_, i) => (
          <div key={i} className="card p-8 grid place-items-center min-h-[420px] relative overflow-hidden">
            <div className="absolute inset-0 shimmer opacity-60"/>
            <div className="relative text-center">
              <div className="text-[11px] font-mono uppercase tracking-[.18em] blink" style={{ color:"var(--fg-mute)" }}>scoring wallet</div>
              <div className="mt-3 flex items-center gap-2 font-mono text-[12px]" style={{ color:"var(--fg-dim)" }}>
                <span className="spin-slow inline-block w-3 h-3 border border-current border-t-transparent rounded-full"/>
                sampling on-chain data…
              </div>
            </div>
          </div>
        ))}
        {!double && (
          <div className="space-y-3">
            {Array.from({ length:6 }).map((_,i) => (
              <div key={i} className="card-inset p-5 h-[78px] relative overflow-hidden">
                <div className="absolute inset-0 shimmer opacity-40"/>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Error Banner ──────────────────────────────────────────────────────────────
function ErrorBanner({ message, onDismiss }) {
  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 pb-8">
      <div className="card-inset p-4 flex items-start gap-3" style={{ borderColor:"oklch(.74 .18 25 / .6)" }}>
        <span className="text-[11px] font-mono px-1.5 py-0.5 rounded" style={{ background:"oklch(.74 .18 25 / .2)", color:"oklch(.78 .18 25)" }}>!</span>
        <div className="flex-1">
          <div className="font-semibold text-[13px]" style={{ color:"oklch(.78 .18 25)" }}>Error</div>
          <div className="text-[12px] mt-0.5" style={{ color:"var(--fg-dim)" }}>{message}</div>
        </div>
        <button onClick={onDismiss} className="text-[11px] font-mono hover:opacity-70 transition" style={{ color:"var(--fg-mute)" }}>dismiss</button>
      </div>
    </div>
  );
}

// ── Empty Hint ────────────────────────────────────────────────────────────────
function EmptyHint() {
  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 pb-24">
      <div className="grid md:grid-cols-3 gap-3">
        {[
          { h:"6 metrics", d:"NFT, DEX, contracts, gas, active + new users — each weighted per PoD." },
          { h:"⇌ Compare", d:"Score two wallets side-by-side. See who wins each metric and by how much." },
          { h:"What it takes", d:"Set a RON/month target and see exactly what activity each metric requires." },
        ].map((c, i) => (
          <div key={i} className="card-inset p-4">
            <div className="text-[10.5px] font-mono uppercase tracking-[0.18em]" style={{ color:"var(--fg-mute)" }}>{String(i+1).padStart(2,"0")}</div>
            <div className="mt-1 font-display font-semibold text-[15px]">{c.h}</div>
            <div className="mt-1 text-[12.5px]" style={{ color:"var(--fg-dim)" }}>{c.d}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Result Pane ───────────────────────────────────────────────────────────────
function ResultPane({ result, win, onReset, ronPrice }) {
  const { addr, data } = result;
  const navigate = useNavigate();
  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 pb-24">
      <div className="grid lg:grid-cols-[420px_1fr] gap-4 sm:gap-6">
        <div className="space-y-4">
          <div className="card p-6 relative overflow-hidden rise glow-ring">
            <div className="absolute inset-0 grid-bg opacity-50 pointer-events-none"/>
            <div className="absolute -inset-10 aurora pointer-events-none"/>
            <div className="relative flex flex-col items-center">
              <RadialGauge score={data.score} animate={true}/>
            </div>
          </div>
          <WalletIdentity addr={addr} data={data} win={win}/>
          <div className="card-inset p-4 flex items-center justify-between">
            <div className="flex items-center gap-2 text-[12px]" style={{ color:"var(--fg-dim)" }}>
              <span className="w-1.5 h-1.5 rounded-full pulse-dot" style={{ background:"var(--accent)" }}/>
              <span>Est. monthly RON reward</span>
            </div>
            <div className="text-right">
              <div className="font-mono text-[15.5px] tnum">
                <span style={{ color:"var(--fg)" }}>{rewardAt(data.score).toFixed(2)}</span>
                <span className="ml-1 text-[12px]" style={{ color:"var(--fg-mute)" }}>RON / mo</span>
              </div>
              {ronPrice && <div className="text-[11px] font-mono" style={{ color:"var(--fg-mute)" }}>${(rewardAt(data.score) * ronPrice).toFixed(2)} USD</div>}
            </div>
          </div>
          <ShareSection addr={addr} data={data}/>
          <EmbedCode addr={addr}/>
          <button onClick={onReset} className="w-full chip rounded-lg px-3 py-2 text-[12px] font-mono hover:bg-white/5 transition" style={{ color:"var(--fg-dim)" }}>
            ← score another wallet
          </button>
        </div>

        <div className="space-y-4">
          <BreakdownHeader addr={addr} data={data} win={win}/>
          <div className="space-y-3">
            {METRICS.map((m, i) => (
              <div key={m.key} className={`rise rise-${i+1}`}>
                <MetricRow m={m} raw={data.raw[m.key]} pct={data.pct[m.key]} pts={data.pts[m.key]} animate={true}/>
              </div>
            ))}
          </div>
          <DataQualityBlock dataQuality={data.dataQuality}/>
          <RewardProjection score={data.score} ronPrice={ronPrice}/>
          <WhatItTakes currentScore={data.score} ronPrice={ronPrice}/>
        </div>
      </div>
    </div>
  );
}

// ── Compare Pane ──────────────────────────────────────────────────────────────
function ComparePane({ resultA, resultB, win, onReset }) {
  const scoreA = resultA.data.score;
  const scoreB = resultB.data.score;
  const aWinsOverall = scoreA >= scoreB;
  const winsA = METRICS.filter(m => (resultA.data.pct[m.key] || 0) > (resultB.data.pct[m.key] || 0)).length;
  const winsB = METRICS.filter(m => (resultB.data.pct[m.key] || 0) > (resultA.data.pct[m.key] || 0)).length;

  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 pb-24">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <div className="text-[10.5px] font-mono uppercase tracking-[.18em]" style={{ color:"var(--fg-mute)" }}>side-by-side comparison · {win}</div>
          <div className="mt-1 font-display font-semibold text-[20px]">
            <span style={{ color: aWinsOverall ? "var(--accent)" : "var(--fg-dim)" }}>{fmt.addrShort(resultA.addr)}</span>
            <span className="mx-3 font-mono text-[14px]" style={{ color:"var(--fg-mute)" }}>vs</span>
            <span style={{ color: !aWinsOverall ? "var(--accent)" : "var(--fg-dim)" }}>{fmt.addrShort(resultB.addr)}</span>
          </div>
        </div>
        <div className="flex gap-2">
          <PostToX addr={resultA.addr} data={resultA.data} addr2={resultB.addr} data2={resultB.data}/>
          <ShareButton addr={resultA.addr} addr2={resultB.addr}/>
          <button onClick={onReset} className="chip rounded-lg px-3 py-2 text-[12px] font-mono hover:bg-white/5 transition" style={{ color:"var(--fg-dim)" }}>
            ← new compare
          </button>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4 mb-6">
        {[{ r:resultA, wins:winsA, label:"A", isWinner: aWinsOverall },
          { r:resultB, wins:winsB, label:"B", isWinner:!aWinsOverall }].map(({ r, wins, label, isWinner }) => (
          <div key={label} className="card p-6 relative overflow-hidden"
            style={{ borderColor: isWinner ? "color-mix(in oklch, var(--accent) 50%, var(--line))" : "var(--line)" }}>
            {isWinner && <div className="absolute top-3 right-3 chip rounded-full px-2.5 py-1 text-[10px] font-mono font-bold" style={{ background:"var(--accent)", color:"#0b0d12" }}>WINNER</div>}
            <div className="text-[10px] font-mono uppercase tracking-[.18em] mb-3" style={{ color:"var(--fg-mute)" }}>Wallet {label}</div>
            <div className="flex flex-col items-center">
              <RadialGauge score={r.data.score} animate={true} compact={true}/>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <Identicon addr={r.addr} size="w-8 h-8"/>
              <div className="min-w-0">
                <div className="font-mono text-[11.5px] truncate" style={{ color:"var(--fg)" }}>{r.addr}</div>
                <div className="text-[10.5px] font-mono" style={{ color:"var(--fg-mute)" }}>{r.data.kind} · {fmt.ron(r.data.balance)}</div>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-center text-[11px] font-mono">
              <div className="card-inset py-2">
                <div style={{ color:"var(--fg-mute)" }}>monthly est.</div>
                <div style={{ color:"var(--accent)" }}>{rewardAt(r.data.score).toFixed(2)} RON</div>
              </div>
              <div className="card-inset py-2">
                <div style={{ color:"var(--fg-mute)" }}>metrics won</div>
                <div style={{ color: isWinner ? "var(--accent)" : "var(--fg-dim)" }}>{wins} / {METRICS.length}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="card p-5 mb-4">
        <div className="text-[10.5px] font-mono uppercase tracking-[.18em] mb-4" style={{ color:"var(--fg-mute)" }}>metric-by-metric comparison</div>
        <div className="space-y-3">
          {METRICS.map(m => <MetricCompareRow key={m.key} m={m} dataA={resultA.data} dataB={resultB.data}/>)}
        </div>
      </div>

      <RewardProjection score={scoreA} scoreB={scoreB}/>
    </div>
  );
}

// ── Footer ────────────────────────────────────────────────────────────────────
function Footer() {
  return (
    <footer className="border-t" style={{ borderColor:"var(--line)" }}>
      <div className="max-w-[1180px] mx-auto px-6 py-6 flex flex-wrap items-center justify-between gap-3 text-[11.5px] font-mono" style={{ color:"var(--fg-mute)" }}>
        <span>RonScore · unofficial Ronin PoD score estimator · not affiliated with Sky Mavis</span>
        <span className="flex items-center gap-3">
          <span>weights v2.3</span>
          <span>·</span>
          <a href="https://docs.roninchain.com" target="_blank" rel="noopener noreferrer" className="hover:text-white transition">methodology ↗</a>
        </span>
      </div>
    </footer>
  );
}

// ── App ───────────────────────────────────────────────────────────────────────
export default function App() {
  const { address, addr1, addr2 } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const isCompareURL = Boolean(addr1 && addr2);
  const isSingleURL  = Boolean(address);

  const [mode,     setMode]     = useState(isCompareURL ? "compare" : "single");
  const [value,    setValue]    = useState(addr1 || address || "");
  const [value2,   setValue2]   = useState(addr2 || "");
  const [win,      setWin]      = useState("30d");
  const [loading,  setLoading]  = useState(false);
  const [loading2, setLoading2] = useState(false);
  const [result,   setResult]   = useState(null);
  const [result2,  setResult2]  = useState(null);
  const [error,    setError]    = useState(null);
  const [block,    setBlock]    = useState(55577501);
  const ronPrice = useRONPrice();

  useEffect(() => {
    const id = setInterval(() => setBlock(b => b + 1 + (Math.random() < .5 ? 0 : 1)), 3000);
    return () => clearInterval(id);
  }, []);

  // Auto-submit when arriving on /wallet/:address or /compare/:addr1/:addr2
  useEffect(() => {
    if (isSingleURL && address) {
      runSingle(address, parseInt(win));
    } else if (isCompareURL && addr1 && addr2) {
      runCompare(addr1, addr2, parseInt(win));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runSingle(addr, days) {
    setLoading(true); setResult(null); setError(null);
    try {
      const apiData = await fetchScore(addr, days);
      setResult({ addr, data: transformResponse(apiData) });
      navigate(`/wallet/${addr}`, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function runCompare(a1, a2, days) {
    setLoading(true); setLoading2(true);
    setResult(null); setResult2(null); setError(null);
    try {
      const [d1, d2] = await Promise.all([fetchScore(a1, days), fetchScore(a2, days)]);
      setResult({ addr: a1,  data: transformResponse(d1) });
      setResult2({ addr: a2, data: transformResponse(d2) });
      navigate(`/compare/${a1}/${a2}`, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false); setLoading2(false);
    }
  }

  function handleSubmit(v1, v2) {
    const days = parseInt(win);
    if (mode === "compare" && v2?.trim()) {
      runCompare(v1.trim(), v2.trim(), days);
    } else {
      runSingle(v1.trim(), days);
    }
  }

  function reset() {
    setResult(null); setResult2(null); setError(null);
    setValue(""); setValue2("");
    navigate("/", { replace: true });
  }

  const showCompare = mode === "compare" && result && result2;
  const showSingle  = mode === "single"  && result;
  const showLoading = loading || loading2;

  return (
    <div className="min-h-screen flex flex-col">
      <Header liveBlock={block} mode={mode} setMode={(m) => { setMode(m); reset(); }} ronPrice={ronPrice}/>
      <main className="flex-1">
        <Hero
          value={value} setValue={setValue}
          value2={value2} setValue2={setValue2}
          win={win} setWin={setWin}
          loading={loading} loading2={loading2}
          onSubmit={handleSubmit}
          mode={mode}
        />
        {showLoading && <LoadingShell double={mode === "compare"}/>}
        {!showLoading && error && <ErrorBanner message={error} onDismiss={() => setError(null)}/>}
        {!showLoading && showCompare && <ComparePane resultA={result} resultB={result2} win={win} onReset={reset}/>}
        {!showLoading && showSingle  && <ResultPane result={result} win={win} onReset={reset} ronPrice={ronPrice}/>}
        {!showLoading && !result && !error && <EmptyHint/>}
      </main>
      <Footer/>
    </div>
  );
}
