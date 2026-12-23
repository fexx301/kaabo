import { canClaim, claimDeadline } from "./predicate.js";

// Classifies claimable balances for one recipient. Pure: takes Horizon records, returns verdicts.
export function classify(records, address, net, now) {
  return records.map((r) => {
    const mine = r.claimants.find((c) => c.destination === address);
    const [code, issuer] = r.asset === "native" ? ["XLM", null] : r.asset.split(":");
    let refusal = null;
    if (!mine) refusal = "not-for-this-address";
    else if (code !== "USDC") refusal = "unsupported-asset";
    else if (issuer !== net.usdcIssuer) refusal = "lookalike-usdc";
    else if (!canClaim(mine.predicate, now)) refusal = "not-claimable-now";
    else if (Number(r.amount) < net.minClaimUsdc) refusal = "below-minimum";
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

// Everything waiting for this address, from the ledger alone: no link, no Kaabo database.
export async function fetchInbox(net, address, now = Date.now() / 1000) {
  const res = await fetch(`${net.horizon}/claimable_balances?claimant=${address}&limit=200&order=desc`, {
    signal: AbortSignal.timeout(10_000),
  }).catch(() => { throw Error("horizon-unavailable"); });
  if (!res.ok) throw Error("horizon-unavailable");
  const records = (await res.json())._embedded.records;
  return classify(records, address, net, now);
}

// Who a parked payment is for: the claimant who didn't create it. Claimants come in no fixed order.
export const recipientOf = (balance, creator) =>
  (balance.claimants.find((c) => c.destination !== creator) ?? balance.claimants[0]).destination;
