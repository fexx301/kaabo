// Testnet dry run of claim + upgrade through the server routes; local key stands in for MetaMask.
import * as S from "@stellar/stellar-sdk";
import assert from "node:assert/strict";
const r = S.Keypair.random(), a = r.publicKey(), base = "http://127.0.0.1:3189/";
const call = async (p, b) => { const x = await fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); const j = await x.json(); if (!x.ok) throw Error(p + ": " + j.error); return j; };
const signRun = async (route) => { const { xdr, networkPassphrase } = await call(route, { address: a }); const t = S.TransactionBuilder.fromXDR(xdr, networkPassphrase); t.sign(r); return call("submit", { address: a, signed: t.toXDR() }); };
await call("send", { address: a });
console.log("claim", await signRun("prepare"));
console.log("upgrade", await signRun("upgrade"));
const acct = await new S.Horizon.Server("https://horizon-testnet.stellar.org").loadAccount(a);
console.log(acct.sponsor ?? "no account sponsor", acct.balances.map(b => `${b.asset_code || "XLM"} ${b.balance} sponsor=${b.sponsor ?? "-"}`));
assert.ok(!acct.sponsor && acct.balances.every(b => !b.sponsor));
assert.equal(acct.balances.find(b => b.asset_type === "native").balance, "1.6000000");
console.log("UPGRADE DRY RUN PASS");
