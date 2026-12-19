// End-to-end on Stellar testnet through the HTTP API. A local key stands in for the wallet.
// Run: npm run e2e   (needs internet; about 2 minutes)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { Account, Asset, Keypair, Operation as Op, TransactionBuilder } from "@stellar/stellar-sdk";
import { createKaabo, serve } from "../src/server.js";

let server, base, kaabo;
const R = Keypair.random(); // the recipient: brand new, no XLM, never touched by anyone
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(route, body = {}) {
  const res = await fetch(`${base}/api/${route}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) throw Error(json.error);
  return json;
}
const sign = (xdr, kp = R) => { const tx = TransactionBuilder.fromXDR(xdr, kaabo.net.passphrase); tx.sign(kp); return tx.toXDR(); };
const account = async (id) => (await fetch(`${kaabo.net.horizon}/accounts/${id}`)).json();

before(async () => {
  kaabo = await createKaabo({ network: "testnet" });
  server = serve(kaabo, { port: 0 });
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server?.close());

test("a stranger's payment and a lookalike both appear; only the real one is claimable", async () => {
  await api("demo/park", { address: R.publicKey(), amount: 5 });
  await api("demo/lookalike", { address: R.publicKey() });
  const inbox = await api("inbox", { address: R.publicKey() });
  assert.equal(inbox.state.exists, false);
  const real = inbox.balances.filter((b) => !b.refusal);
  assert.equal(real.length, 1);
  assert.equal(real[0].amount, "5.0000000");
  assert.ok(real[0].claimUntil > Date.now() / 1000 + 86400);
  assert.ok(inbox.balances.some((b) => b.refusal === "lookalike-usdc"));
});

test("the lookalike is refused if asked for by id", async () => {
  const { balances } = await api("inbox", { address: R.publicKey() });
  const fake = balances.find((b) => b.refusal === "lookalike-usdc");
  await assert.rejects(api("activate", { address: R.publicKey(), balanceIds: [fake.id] }), /lookalike-usdc/);
});

test("a tampered or foreign-signed transaction is never countersigned", async () => {
  const { xdr } = await api("activate", { address: R.publicKey() });
  await assert.rejects(api("submit", { address: R.publicKey(), signed: sign(xdr, Keypair.random()) }), /missing-recipient-signature/);
  const other = TransactionBuilder.fromXDR(xdr, kaabo.net.passphrase);
  const changed = new TransactionBuilder(new Account(other.source, "1"), { fee: "100", networkPassphrase: kaabo.net.passphrase })
    .setTimeout(60).addOperation(Op.payment({ destination: kaabo.sponsor.publicKey(), asset: Asset.native(), amount: "1", source: R.publicKey() })).build();
  changed.sign(R);
  await assert.rejects(api("submit", { address: R.publicKey(), signed: changed.toXDR() }), /transaction-changed/);
});

test("one signature: account created, USDC claimed, wallet independent, sponsor owes nothing", async () => {
  const before = await account(kaabo.sponsor.publicKey());
  const { xdr, summary } = await api("activate", { address: R.publicKey(), independent: true });
  assert.equal(summary.createsAccount, true);
  assert.equal(summary.independent, true);
  assert.equal(summary.swap.xlm, 1.6);
  const { hash } = await api("submit", { address: R.publicKey(), signed: sign(xdr) });
  assert.match(hash, /^[0-9a-f]{64}$/);
  console.log("activation", hash);

  const acct = await account(R.publicKey());
  assert.equal(acct.sponsor, undefined);
  assert.ok(acct.balances.every((b) => !b.sponsor));
  assert.equal(acct.balances.find((b) => b.asset_type === "native").balance, "1.6000000");
  assert.ok(Number(acct.balances.find((b) => b.asset_code === "USDC").balance) > 4);
  const after = await account(kaabo.sponsor.publicKey());
  assert.equal(after.num_sponsoring, before.num_sponsoring, "no reserves left tied up");
});

test("the same money cannot be claimed twice", async () => {
  const { balances } = await api("inbox", { address: R.publicKey() });
  assert.equal(balances.filter((b) => !b.refusal).length, 0);
  await assert.rejects(api("activate", { address: R.publicKey() }), /nothing-to-do/);
});

test("the wallet pays someone on its own, fee from its own XLM", async () => {
  const friend = Keypair.random();
  await fetch(`${kaabo.net.friendbot}?addr=${friend.publicKey()}`);
  const a = await account(R.publicKey());
  const tx = new TransactionBuilder(new Account(R.publicKey(), a.sequence), { fee: "100", networkPassphrase: kaabo.net.passphrase })
    .setTimeout(60).addOperation(Op.payment({ destination: friend.publicKey(), asset: Asset.native(), amount: "0.05" })).build();
  tx.sign(R);
  const res = await fetch(`${kaabo.net.horizon}/transactions`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ tx: tx.toXDR() }) });
  assert.equal(res.status, 200);
});

test("an expired payment is refused to the recipient and goes back to the sender", async () => {
  const late = Keypair.random();
  await api("demo/park", { address: late.publicKey(), amount: 1, expiresIn: 20 });
  await sleep(26_000);
  const { balances } = await api("inbox", { address: late.publicKey() });
  const b = balances.find((x) => x.asset.startsWith("USDC:"));
  assert.equal(b.refusal, "not-claimable-now");
  await assert.rejects(api("activate", { address: late.publicKey(), balanceIds: [b.id] }), /not-claimable-now/);
  const { hash } = await api("demo/reclaim", { balanceId: b.id });
  assert.match(hash, /^[0-9a-f]{64}$/);
  const after = await api("inbox", { address: late.publicKey() });
  assert.equal(after.balances.filter((x) => x.id === b.id).length, 0);
});

test("input at the boundary is rejected", async () => {
  await assert.rejects(api("inbox", { address: "not-an-address" }), /bad-address/);
  await assert.rejects(api("demo/park", { address: R.publicKey(), amount: 1000 }), /bad-demo-input/);
  await assert.rejects(api("submit", { address: Keypair.random().publicKey(), signed: "x" }), /stale-transaction/);
});
