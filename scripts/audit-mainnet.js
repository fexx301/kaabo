// How much Circle USDC is parked on Stellar mainnet for addresses that couldn't receive it directly?
// Reads public Horizon only; no keys. Usage: npm run audit:mainnet [-- 400]   (number of balances to sample)
import { NETWORKS } from "../src/config.js";

const net = NETWORKS.mainnet;
const want = Number(process.argv[2] ?? 200);
const get = async (url) => {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (res.status === 404) return null;
    if (res.ok) return res.json();
    if (attempt === 3) throw Error(`Horizon ${res.status} for ${url}`);
    await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
  }
};

// 1. The most recent outstanding Circle USDC claimable balances.
const balances = [];
let next = `${net.horizon}/claimable_balances?asset=USDC:${net.usdcIssuer}&order=desc&limit=200`;
while (balances.length < want && next) {
  const page = await get(next);
  balances.push(...page._embedded.records);
  next = page._embedded.records.length ? page._links.next.href : null;
}
balances.length = Math.min(balances.length, want);

// 2. Can each claimant receive USDC directly today?
const claimants = [...new Set(balances.flatMap((b) => b.claimants.map((c) => c.destination)))];
const readiness = new Map();
for (let i = 0; i < claimants.length; i += 8) {
  await Promise.all(claimants.slice(i, i + 8).map(async (id) => {
    const a = await get(`${net.horizon}/accounts/${id}`);
    readiness.set(id, !a ? "no-account"
      : a.balances.some((b) => b.asset_code === "USDC" && b.asset_issuer === net.usdcIssuer) ? "ready" : "no-trustline");
  }));
}

// 3. Classify each balance by its first claimant (the recipient in a sender/recipient pair).
const rows = { "no-account": [], "no-trustline": [], ready: [] };
for (const b of balances) rows[readiness.get(b.claimants[0].destination)].push(b);
const usdc = (list) => list.reduce((s, b) => s + Number(b.amount), 0);
const unconditional = balances.filter((b) => b.claimants.every((c) => c.predicate.unconditional)).length;
const dates = balances.map((b) => b.last_modified_time).sort();

const report = {
  sampled: balances.length, from: dates[0], to: dates.at(-1), totalUsdc: +usdc(balances).toFixed(2),
  unconditionalOnly: unconditional,
  recipient: Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, { balances: v.length, usdc: +usdc(v).toFixed(2) }])),
  distinctRecipients: new Set(balances.map((b) => b.claimants[0].destination)).size,
};
console.log(JSON.stringify(report, null, 2));
const cant = rows["no-account"].length + rows["no-trustline"].length;
console.log(`\n${cant} of ${balances.length} recent outstanding Circle USDC claimable balances (${(usdc(rows["no-account"]) + usdc(rows["no-trustline"])).toFixed(2)} USDC)` +
  ` are for an address that could not receive a plain USDC payment today: ${rows["no-account"].length} with no account, ${rows["no-trustline"].length} with no USDC trustline.`);
