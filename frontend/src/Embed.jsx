import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { fetchScore } from "./api";

function getTierInfo(score) {
  if (score >= 85) return { name:"Elite Builder",   dot:"#a3e635" };
  if (score >= 65) return { name:"Power Builder",   dot:"#22d3ee" };
  if (score >= 40) return { name:"Active Builder",  dot:"#fbbf24" };
  if (score >= 15) return { name:"Building",        dot:"#a78bfa" };
  return             { name:"Getting Started",  dot:"#fb923c" };
}

const rewardAt = (s) => s + 1.5 * (s * s) / 100;

export default function EmbedPage() {
  const { address } = useParams();
  const [status, setStatus] = useState("loading");
  const [data,   setData]   = useState(null);

  useEffect(() => {
    if (!address) { setStatus("error"); return; }
    fetchScore(address, 30)
      .then(d => { setData(d); setStatus("done"); })
      .catch(() => setStatus("error"));
  }, [address]);

  const appUrl = `${window.location.origin}/wallet/${address}`;

  if (status === "loading") return (
    <div style={S.root}>
      <div style={{ ...S.chip, opacity:.6 }}>
        <span style={S.dot("#67e8f9")}/>
        <span style={S.label}>scoring…</span>
      </div>
    </div>
  );

  if (status === "error" || !data) return (
    <div style={S.root}>
      <div style={{ ...S.chip, opacity:.5 }}>
        <span style={S.label}>score unavailable</span>
      </div>
    </div>
  );

  const { name: tierName, dot: dotColor } = getTierInfo(data.score);
  const ron = rewardAt(data.score).toFixed(1);
  const shortAddr = address.slice(0,6) + "…" + address.slice(-4);

  return (
    <div style={S.root}>
      <a href={appUrl} target="_blank" rel="noopener noreferrer" style={{ textDecoration:"none" }}>
        <div style={S.chip}>
          <div style={S.scoreBlock}>
            <span style={S.scoreNum}>{data.score.toFixed(1)}</span>
            <span style={S.scoreDenom}>/100</span>
          </div>

          <div style={S.divider}/>

          <div style={{ display:"flex", alignItems:"center", gap:"6px" }}>
            <span style={S.dot(dotColor)}/>
            <span style={{ ...S.label, color: dotColor }}>{tierName}</span>
          </div>

          <div style={S.divider}/>

          <span style={S.label}>
            ~{ron} <span style={{ color:"rgba(255,255,255,0.35)" }}>RON/mo</span>
          </span>

          <div style={{ flex:1 }}/>

          <div style={{ textAlign:"right" }}>
            <div style={{ fontSize:"10px", color:"rgba(255,255,255,0.45)", fontFamily:"monospace" }}>{shortAddr}</div>
            <div style={{ fontSize:"9px",  color:"rgba(255,255,255,0.2)",  fontFamily:"monospace" }}>ronscore.xyz</div>
          </div>
        </div>
      </a>
    </div>
  );
}

// Inline styles — widget is self-contained, no Tailwind dependency
const S = {
  root: {
    margin: 0,
    padding: "8px",
    background: "#0b0d12",
    minHeight: "100vh",
    display: "flex",
    alignItems: "flex-start",
  },
  chip: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    padding: "10px 16px",
    background: "linear-gradient(135deg,#0f1319,#0b0d12)",
    border: "1px solid rgba(255,255,255,0.09)",
    borderRadius: "12px",
    width: "100%",
    cursor: "pointer",
    transition: "border-color .2s",
  },
  scoreBlock: { display:"flex", alignItems:"baseline", gap:"4px" },
  scoreNum:   { fontSize:"26px", fontWeight:"800", color:"white", lineHeight:1, fontFamily:"ui-monospace,monospace" },
  scoreDenom: { fontSize:"12px", color:"rgba(255,255,255,0.4)", fontFamily:"ui-monospace,monospace" },
  divider:    { width:"1px", height:"30px", background:"rgba(255,255,255,0.09)" },
  label:      { fontSize:"12px", color:"rgba(255,255,255,0.6)", fontFamily:"ui-monospace,monospace" },
  dot: (c)  => ({ width:"7px", height:"7px", borderRadius:"50%", background:c, boxShadow:`0 0 8px ${c}`, flexShrink:0, display:"inline-block" }),
};
