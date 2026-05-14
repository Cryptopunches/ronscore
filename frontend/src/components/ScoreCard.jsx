function scoreColor(score) {
  if (score >= 70) return "text-green-400";
  if (score >= 40) return "text-yellow-400";
  if (score >= 15) return "text-orange-400";
  return "text-red-400";
}

function scoreLabel(score) {
  if (score >= 70) return "Strong Builder";
  if (score >= 40) return "Active Builder";
  if (score >= 15) return "Early Builder";
  return "Getting Started";
}

export default function ScoreCard({ data }) {
  const { wallet, score, is_contract, ron_balance, query_window } = data;

  return (
    <div className="w-full max-w-2xl mx-auto bg-gray-900 border border-gray-800 rounded-2xl p-6 sm:p-8">
      {/* Wallet address */}
      <p className="text-gray-500 font-mono text-xs break-all mb-6">{wallet}</p>

      {/* Big score */}
      <div className="flex flex-col items-center gap-2 mb-6">
        <span className={`text-7xl sm:text-8xl font-black tabular-nums ${scoreColor(score)}`}>
          {score.toFixed(1)}
        </span>
        <span className="text-gray-400 text-sm font-medium">/ 100 Builder Score</span>
        <span className={`text-sm font-semibold px-3 py-1 rounded-full bg-gray-800 ${scoreColor(score)}`}>
          {scoreLabel(score)}
        </span>
      </div>

      {/* Meta row */}
      <div className="flex flex-wrap justify-center gap-4 text-xs text-gray-500">
        <span>
          <span className="text-gray-400 font-medium">{ron_balance.toLocaleString()}</span> RON balance
        </span>
        <span>·</span>
        <span>
          <span className="text-gray-400 font-medium">{is_contract ? "Contract" : "EOA Wallet"}</span>
        </span>
        <span>·</span>
        <span>
          <span className="text-gray-400 font-medium">{query_window.days}d</span> window
          &nbsp;({query_window.blocks_scanned.toLocaleString()} blocks)
        </span>
      </div>
    </div>
  );
}
