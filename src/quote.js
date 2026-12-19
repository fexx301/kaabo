export const swapCap = (net, xlmAmount) => +(xlmAmount * net.maxUsdcPerXlm).toFixed(7);

// USDC needed to receive `xlmAmount` XLM on the Stellar DEX, with a cap the recipient sees before signing.
export async function quoteIndependence(net, xlmAmount) {
  const q = new URLSearchParams({
    source_assets: `USDC:${net.usdcIssuer}`, destination_asset_type: "native", destination_amount: xlmAmount.toFixed(7),
  });
  const res = await fetch(`${net.horizon}/paths/strict-receive?${q}`, { signal: AbortSignal.timeout(10_000) })
    .catch(() => { throw Error("horizon-unavailable"); });
  if (!res.ok) throw Error("horizon-unavailable");
  const direct = (await res.json())._embedded.records.find((r) => r.path.length === 0);
  if (!direct) throw Error("no-swap-route");
  const cost = Number(direct.source_amount);
  // 2% headroom for price movement between quote and signature, never above the cap for this much XLM.
  const cap = swapCap(net, xlmAmount);
  const swapMax = Math.min(+(cost * 1.02).toFixed(7), cap);
  if (cost > cap) throw Error("swap-above-cap");
  return { cost, swapMax };
}
