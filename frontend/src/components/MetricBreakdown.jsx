const METRIC_LABELS = {
  nft_volume:      "NFT Volume",
  dex_volume:      "DEX Volume",
  gas_spend:       "Gas Spend",
  contract_volume: "Contract Volume",
  active_users:    "Active Users",
  new_users:       "New Users",
};

const METRIC_DESCRIPTIONS = {
  nft_volume:      "ERC-721/ERC-20 transfer events",
  dex_volume:      "Estimated DEX trading volume (USD)",
  gas_spend:       "RON spent on gas fees",
  contract_volume: "Contract interactions",
  active_users:    "Unique user addresses",
  new_users:       "First-time user addresses",
};

function barColor(pct) {
  if (pct >= 70) return "bg-green-500";
  if (pct >= 40) return "bg-yellow-500";
  if (pct >= 15) return "bg-orange-500";
  return "bg-blue-500";
}

function formatRaw(metric, value) {
  if (metric === "dex_volume") return `$${value.toLocaleString()}`;
  if (metric === "gas_spend")  return `${value.toFixed(4)} RON`;
  return value.toLocaleString();
}

function MetricRow({ metricKey, data }) {
  const { raw_value, normalized_pct, weight_pct, contribution_to_score } = data;

  return (
    <div className="flex flex-col gap-1.5">
      {/* Header row */}
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-semibold text-white">{METRIC_LABELS[metricKey]}</span>
          <span className="text-xs text-gray-500">{weight_pct}% weight</span>
        </div>
        <div className="flex items-baseline gap-2 text-right">
          <span className="text-xs text-gray-400 font-mono">{formatRaw(metricKey, raw_value)}</span>
          <span className="text-xs text-gray-500">+{contribution_to_score.toFixed(2)} pts</span>
        </div>
      </div>

      {/* Bar track */}
      <div className="h-2 w-full bg-gray-800 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-700 ${barColor(normalized_pct)}`}
          style={{ width: `${Math.max(normalized_pct, normalized_pct > 0 ? 1 : 0)}%` }}
        />
      </div>

      {/* Sub-label */}
      <div className="flex justify-between text-xs text-gray-600">
        <span>{METRIC_DESCRIPTIONS[metricKey]}</span>
        <span>{normalized_pct.toFixed(1)}% of benchmark</span>
      </div>
    </div>
  );
}

export default function MetricBreakdown({ breakdown }) {
  return (
    <div className="w-full max-w-2xl mx-auto bg-gray-900 border border-gray-800 rounded-2xl p-6 sm:p-8">
      <h2 className="text-sm font-semibold text-gray-400 uppercase tracking-widest mb-6">
        Score Breakdown
      </h2>
      <div className="flex flex-col gap-6">
        {Object.entries(breakdown).map(([key, val]) => (
          <MetricRow key={key} metricKey={key} data={val} />
        ))}
      </div>
    </div>
  );
}
