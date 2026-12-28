export const swapCap = (net, xlmAmount) => +(xlmAmount * net.maxUsdcPerXlm).toFixed(7);

export const hopAsset = (h) =>
  h === "native" || h?.asset_type === "native"
    ? "native"
    : { code: h.asset_code ?? h.code, issuer: h.asset_issuer ?? h.issuer };

// Pick the best path returned by Horizon: prefer a direct 0-hop route if it is within 2% of the cheapest,
// otherwise use the cheapest multi-hop DEX route (Stellar routes intermediate hops atomically without trustlines).
export function pickPath(records) {
  if (!records?.length) return null;
  const sorted = [...records].sort((a, b) => Number(a.source_amount) - Number(b.source_amount) || a.path.length - b.path.length);
  const cheapest = sorted[0];
  const direct = sorted.find((r) => r.path.length === 0);
  if (direct && Number(direct.source_amount) <= Number(cheapest.source_amount) * 1.02) return direct;
  return cheapest;
}

// USDC needed to receive `xlmAmount` XLM on the Stellar DEX, with a cap the recipient sees before signing.
export async function quoteIndependence(net, xlmAmount) {
  const q = new URLSearchParams({
    source_assets: `USDC:${net.usdcIssuer}`, destination_asset_type: "native", destination_amount: xlmAmount.toFixed(7),
  });
  const res = await fetch(`${net.horizon}/paths/strict-receive?${q}`, { signal: AbortSignal.timeout(10_000) })
    .catch(() => { throw Error("horizon-unavailable"); });
  if (!res.ok) throw Error("horizon-unavailable");
  const best = pickPath((await res.json())._embedded.records);
  if (!best) throw Error("no-swap-route");
  const cost = Number(best.source_amount);
  // 2% headroom for price movement between quote and signature, never above the cap for this much XLM.
  const cap = swapCap(net, xlmAmount);
  const swapMax = Math.min(+(cost * 1.02).toFixed(7), cap);
  if (cost > cap) throw Error("swap-above-cap");
  return { cost, swapMax, path: best.path.map(hopAsset) };
}
