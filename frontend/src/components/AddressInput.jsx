import { useState } from "react";

export default function AddressInput({ onSubmit, loading }) {
  const [value, setValue] = useState("");

  function handleSubmit(e) {
    e.preventDefault();
    const addr = value.trim();
    if (!addr) return;
    onSubmit(addr);
  }

  return (
    <form onSubmit={handleSubmit} className="w-full max-w-2xl mx-auto">
      <div className="flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="0x... or ronin:..."
          spellCheck={false}
          className="
            flex-1 bg-gray-900 border border-gray-700 rounded-xl px-4 py-3
            text-white placeholder-gray-500 font-mono text-sm
            focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500
            transition
          "
        />
        <button
          type="submit"
          disabled={loading || !value.trim()}
          className="
            px-6 py-3 rounded-xl font-semibold text-sm
            bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed
            transition whitespace-nowrap
          "
        >
          {loading ? "Scanning…" : "Get Score"}
        </button>
      </div>
    </form>
  );
}
