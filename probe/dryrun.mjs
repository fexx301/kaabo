// Testnet dry run: drives the server's routes, signing as the recipient with a local key instead of MetaMask.
import * as S from "@stellar/stellar-sdk";
import assert from "node:assert/strict";
const r = S.Keypair.random(), base = "http://127.0.0.1:3189/";
const call = async (p, b) => { const x = await fetch(base + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); const j = await x.json(); if (!x.ok) throw Error(p + ": " + j.error); return j; };
const a = r.publicKey();
assert.equal((await call("status", { address: a })).exists, false);
console.log("send", await call("send", { address: a }));
const { xdr, networkPassphrase } = await call("prepare", { address: a });
const tx = S.TransactionBuilder.fromXDR(xdr, networkPassphrase);
// tampering must be refused
const bad = S.TransactionBuilder.fromXDR(xdr, networkPassphrase); bad.sign(S.Keypair.random());
await assert.rejects(call("submit", { address: a, signed: bad.toXDR() }), /recipient signature/);
tx.sign(r);
const res = await call("submit", { address: a, signed: tx.toXDR() });
console.log("claim", res);
const acct = await new S.Horizon.Server("https://horizon-testnet.stellar.org").loadAccount(a);
console.log("recipient balances", acct.balances.map(b => `${b.asset_code || "XLM"} ${b.balance} sponsor=${b.sponsor || ""}`), "account sponsor", acct.sponsor);
assert.equal(acct.balances.find(b => b.asset_code === "USDC").balance, "1.0000000");
assert.equal(acct.balances.find(b => b.asset_type === "native").balance, "0.0000000");
console.log("DRY RUN PASS");
