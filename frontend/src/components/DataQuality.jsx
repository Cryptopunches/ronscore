export default function DataQuality({ data }) {
  const { method, estimation_notes } = data;

  return (
    <div className="w-full max-w-2xl mx-auto border border-gray-800 rounded-2xl p-5 bg-gray-950">
      <div className="flex items-center gap-2 mb-3">
        <span className="w-2 h-2 rounded-full bg-yellow-500 flex-shrink-0" />
        <span className="text-xs font-semibold text-gray-400 uppercase tracking-widest">
          Data Quality
        </span>
      </div>
      <p className="text-xs text-gray-500 mb-3">
        Method: <span className="text-gray-400">{method}</span>
      </p>
      <ul className="flex flex-col gap-1.5">
        {estimation_notes.map((note, i) => (
          <li key={i} className="text-xs text-gray-600 flex gap-2">
            <span className="text-gray-700 flex-shrink-0">—</span>
            {note}
          </li>
        ))}
      </ul>
    </div>
  );
}
