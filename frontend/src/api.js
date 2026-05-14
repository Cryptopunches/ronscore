const BASE = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

export async function fetchScore(address, days = 30) {
  const res = await fetch(`${BASE}/score/${encodeURIComponent(address)}?days=${days}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail ?? "Request failed");
  return data;
}

export async function resolveName(name) {
  const lower = name.toLowerCase().trim();
  if (lower.endsWith(".eth")) {
    const res = await fetch(`https://api.ensideas.com/ens/resolve/${encodeURIComponent(lower)}`);
    if (!res.ok) throw new Error("Name not found");
    const data = await res.json();
    if (!data.address || data.address === "0x0000000000000000000000000000000000000000")
      throw new Error("Name not found");
    return data.address;
  }
  throw new Error("Only .eth names are supported right now");
}
