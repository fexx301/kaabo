// How much Circle USDC is parked on Stellar mainnet for addresses that couldn't receive it directly?
// Reads public Horizon only; no keys. Usage: npm run audit:mainnet [-- 400]   (number of balances to sample)
import { NETWORKS } from "../src/config.js";
import { recipientOf } from "../src/inbox.js";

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

const each = async (list, fn) => { for (let i = 0; i < list.length; i += 8) await Promise.all(list.slice(i, i + 8).map(fn)); };

// 2. Who created each one? The operation's source account; the reserve's sponsor can be someone else.
const creators = new Map();
await each(balances, async (b) => {
  const page = await get(`${net.horizon}/claimable_balances/${b.id}/operations?order=asc&limit=1`);
  if (!page) return; // claimed since step 1
  creators.set(b.id, page._embedded.records[0].source_account);
});
const known = balances.filter((b) => creators.has(b.id));
const to = (b) => recipientOf(b, creators.get(b.id));

// 3. Can each recipient receive USDC directly today?
const readiness = new Map();
await each([...new Set(known.map(to))], async (id) => {
  const a = await get(`${net.horizon}/accounts/${id}`);
  readiness.set(id, !a ? "no-account"
    : a.balances.some((b) => b.asset_code === "USDC" && b.asset_issuer === net.usdcIssuer) ? "ready" : "no-trustline");
});

// 4. Classify each payment by its recipient.
const rows = { "no-account": [], "no-trustline": [], ready: [] };
for (const b of known) rows[readiness.get(to(b))].push(b);
const usdc = (list) => list.reduce((s, b) => s + Number(b.amount), 0);
const unconditional = known.filter((b) => b.claimants.every((c) => c.predicate.unconditional)).length;
const dates = known.map((b) => b.last_modified_time).sort();

const report = {
  sampled: known.length, from: dates[0], to: dates.at(-1), totalUsdc: +usdc(known).toFixed(2),
  unconditionalOnly: unconditional,
  recipient: Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, { balances: v.length, usdc: +usdc(v).toFixed(2) }])),
  stuckAtLeastMinimum: [...rows["no-account"], ...rows["no-trustline"]].filter((b) => Number(b.amount) >= net.minClaimUsdc).length,
  distinctRecipients: new Set(known.map(to)).size, distinctSenders: new Set(creators.values()).size,
};
console.log(JSON.stringify(report, null, 2));
const cant = rows["no-account"].length + rows["no-trustline"].length;
console.log(`\n${cant} of ${known.length} recent outstanding Circle USDC claimable balances (${(usdc(rows["no-account"]) + usdc(rows["no-trustline"])).toFixed(2)} USDC)` +
  ` are for an address that could not receive a plain USDC payment today: ${rows["no-account"].length} with no account, ${rows["no-trustline"].length} with no USDC trustline.`);
