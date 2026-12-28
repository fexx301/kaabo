import { canClaim, claimDeadline } from "./predicate.js";

// Classifies claimable balances for one recipient. Pure: takes Horizon records, returns verdicts.
export function classify(records, address, net, now, { minClaimUsdc = net.minClaimUsdc } = {}) {
  return records.map((r) => {
    const mine = r.claimants.find((c) => c.destination === address);
    const [code, issuer] = r.asset === "native" ? ["XLM", null] : r.asset.split(":");
    let refusal = null;
    if (!mine) refusal = "not-for-this-address";
    else if (code !== "USDC") refusal = "unsupported-asset";
    else if (issuer !== net.usdcIssuer) refusal = "lookalike-usdc";
    else if (!canClaim(mine.predicate, now)) refusal = "not-claimable-now";
    else if (Number(r.amount) < minClaimUsdc) refusal = "below-minimum";
    return {
      id: r.id,
      amount: r.amount,
      asset: r.asset,
      // The other claimant is the sender. `sponsor` is whoever carries the reserve, which is Kaabo for payments sent through it.
      sender: r.claimants.find((c) => c.destination !== address)?.destination ?? r.sponsor,
      createdAt: r.last_modified_time,
      claimUntil: mine ? claimDeadline(mine.predicate) : null,
      refusal,
    };
  });
}

// Raw Horizon claimable balances for an address. If the 200-record page is full (e.g. dust/lookalike spam),
// also query Circle USDC directly so legitimate payments cannot be pushed off the page.
export async function fetchClaimableBalances(net, address) {
  const get = async (query) => {
    const res = await fetch(`${net.horizon}/claimable_balances?${query}`, {
      signal: AbortSignal.timeout(10_000),
    }).catch(() => { throw Error("horizon-unavailable"); });
    if (!res.ok) throw Error("horizon-unavailable");
    return (await res.json())._embedded.records;
  };
  const records = await get(`claimant=${address}&limit=200&order=desc`);
  if (records.length >= 200) {
    const seen = new Set(records.map((r) => r.id));
    const usdc = await get(`claimant=${address}&asset=USDC:${net.usdcIssuer}&limit=200&order=desc`);
    for (const r of usdc) if (!seen.has(r.id)) records.push(r);
  }
  return records;
}

// Everything waiting for this address, from the ledger alone: no link, no Kaabo database.
export async function fetchInbox(net, address, now = Date.now() / 1000, options) {
  return classify(await fetchClaimableBalances(net, address), address, net, now, options);
}

// Who a parked payment is for: the claimant who didn't create it. Claimants come in no fixed order.
export const recipientOf = (balance, creator) =>
  (balance.claimants.find((c) => c.destination !== creator) ?? balance.claimants[0]).destination;
