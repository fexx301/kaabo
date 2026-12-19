// The four acts on Stellar testnet through the HTTP API. Local keys stand in for both wallets.
// Run: npm run e2e   (needs internet)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { Account, Asset, Keypair, Operation as Op, TransactionBuilder } from "@stellar/stellar-sdk";
import { createKaabo, serve } from "../src/server.js";

let server, base, kaabo, USDC;
const S = Keypair.random(); // the sender: has XLM and test USDC
const R = Keypair.random(); // the recipient: a brand-new address, never funded
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(route, body = {}) {
  const res = await fetch(`${base}/api/${route}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json();
  if (!res.ok) throw Error(json.error);
  return json;
}
const horizon = async (path) => (await fetch(kaabo.net.horizon + path)).json();
const usdcOf = async (id) => Number((await horizon("/accounts/" + id)).balances.find((b) => b.asset_code === "USDC")?.balance ?? 0);
const sponsoring = async () => (await horizon("/accounts/" + kaabo.sponsor.publicKey())).num_sponsoring;
async function local(kp, ...ops) {
  const a = await horizon("/accounts/" + kp.publicKey());
  const t = new TransactionBuilder(new Account(kp.publicKey(), a.sequence), { fee: "10000", networkPassphrase: kaabo.net.passphrase }).setTimeout(60);
  ops.forEach((o) => t.addOperation(o));
  const tx = t.build();
  tx.sign(kp);
  const res = await fetch(kaabo.net.horizon + "/transactions", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ tx: tx.toXDR() }) });
  return { ok: res.ok, body: await res.json() };
}
// Wallet side: sign what Kaabo built, hand it back for the sponsor's countersignature.
async function signAndSubmit(kp, built) {
  const tx = TransactionBuilder.fromXDR(built.xdr, kaabo.net.passphrase);
  tx.sign(kp);
  return api("submit", { address: kp.publicKey(), signed: tx.toXDR() });
}
const friendbot = (id) => fetch(`${kaabo.net.friendbot}?addr=${id}`);

before(async () => {
  kaabo = await createKaabo({ network: "testnet" });
  USDC = new Asset("USDC", kaabo.net.usdcIssuer);
  server = serve(kaabo, { port: 0 });
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
  await friendbot(S.publicKey());
  const r = await local(S, Op.changeTrust({ asset: USDC }),
    Op.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: "5000", destination: S.publicKey(), destAsset: USDC, destAmount: "6", path: [] }));
  assert.ok(r.ok, JSON.stringify(r.body.extras?.result_codes));
});
after(() => server?.close());

test("act 1: a plain USDC payment to a fresh address fails on the ledger", async () => {
  const r = await local(S, Op.payment({ destination: R.publicKey(), asset: USDC, amount: "2" }));
  assert.equal(r.ok, false);
  assert.match(JSON.stringify(r.body.extras.result_codes), /op_no_destination/);
});

test("act 2: Kaabo sees the address isn't ready and parks the payment; the sender needs no extra XLM", async () => {
  assert.deepEqual(await api("route", { address: R.publicKey() }), { route: "park", reason: "no-account" });
  const before = await sponsoring();
  const built = await api("send", { address: S.publicKey(), to: R.publicKey(), amount: "2" });
  assert.equal(built.summary.route, "park");
  assert.equal(built.summary.reserveCarriedBy, kaabo.sponsor.publicKey());
  const { hash } = await signAndSubmit(S, built);
  console.log("parked", hash);
  assert.equal(await sponsoring(), before + 2, "the sponsor carries one reserve per claimant");
  const { payments } = await api("outbox", { address: S.publicKey() });
  assert.deepEqual(payments.map((p) => [p.to, p.amount, p.status]), [[R.publicKey(), "2.0000000", "waiting"]]);
});

test("act 3: the recipient finds it, names the real sender, and claims with one signature into an independent wallet", async () => {
  const before = await sponsoring();
  const inbox = await api("inbox", { address: R.publicKey() });
  const [b] = inbox.balances.filter((x) => !x.refusal);
  assert.equal(b.sender, S.publicKey());
  const built = await api("activate", { address: R.publicKey(), independent: true });
  const { hash } = await signAndSubmit(R, built);
  console.log("activated", hash);
  const acct = await horizon("/accounts/" + R.publicKey());
  assert.equal(acct.sponsor, undefined);
  assert.ok(acct.balances.every((x) => !x.sponsor));
  assert.equal(await sponsoring(), before - 2, "claiming released the parked reserves; nothing else stays sponsored");
  assert.deepEqual((await api("outbox", { address: S.publicKey() })).payments, []);
});

test("act 4: the next payment to the same address goes direct", async () => {
  assert.deepEqual(await api("route", { address: R.publicKey() }), { route: "direct", reason: "ready" });
  const was = await usdcOf(R.publicKey());
  const built = await api("send", { address: S.publicKey(), to: R.publicKey(), amount: "1" });
  assert.deepEqual(built.summary.operations, ["payment"]);
  const { hash } = await signAndSubmit(S, built);
  console.log("direct", hash);
  assert.equal(+(await usdcOf(R.publicKey()) - was).toFixed(7), 1);
});

test("an unclaimed payment expires and the sender takes it back, with the reserve released", async () => {
  const nobody = Keypair.random().publicKey();
  const before = await sponsoring();
  const was = await usdcOf(S.publicKey());
  await signAndSubmit(S, await api("send", { address: S.publicKey(), to: nobody, amount: "1", expiresIn: 20 }));
  const [p] = (await api("outbox", { address: S.publicKey() })).payments;
  await assert.rejects(api("reclaim", { address: S.publicKey(), balanceId: p.id }), /not-claimable-now/);
  await sleep(26_000);
  assert.equal((await api("outbox", { address: S.publicKey() })).payments[0].status, "reclaimable");
  const { hash } = await signAndSubmit(S, await api("reclaim", { address: S.publicKey(), balanceId: p.id }));
  console.log("reclaimed", hash);
  assert.equal(await usdcOf(S.publicKey()), was);
  assert.equal(await sponsoring(), before);
});

test("drain guard: a wallet still sponsored by Kaabo can't send through it until it becomes independent", async () => {
  const kept = Keypair.random();
  await signAndSubmit(S, await api("send", { address: S.publicKey(), to: kept.publicKey(), amount: "1" }));
  await signAndSubmit(kept, await api("activate", { address: kept.publicKey(), independent: false }));
  await assert.rejects(api("send", { address: kept.publicKey(), to: Keypair.random().publicKey(), amount: "1" }), /sender-sponsored/);
  await signAndSubmit(kept, await api("activate", { address: kept.publicKey(), independent: true }));
  const built = await api("send", { address: kept.publicKey(), to: S.publicKey(), amount: "0.5" });
  assert.equal(built.summary.route, "direct");
});

test("mainnet refuses to leave a wallet sponsored (reads public mainnet Horizon only)", async () => {
  const { createKaabo: make } = await import("../src/server.js");
  const main = await make({ network: "mainnet", sponsor: Keypair.random() });
  await assert.rejects(main.routes.activate({ address: Keypair.random().publicKey(), balanceIds: [], independent: false }), /independence-required/);
  assert.equal((await main.routes.config()).requireIndependence, true);
});

test("refusals before anything is signed", async () => {
  const me = S.publicKey(), fresh = Keypair.random().publicKey();
  await assert.rejects(api("send", { address: me, to: me, amount: "1" }), /same-address/);
  await assert.rejects(api("send", { address: me, to: fresh, amount: "-1" }), /bad-amount/);
  await assert.rejects(api("send", { address: me, to: fresh, amount: "1.12345678" }), /bad-amount/);
  await assert.rejects(api("send", { address: me, to: fresh, amount: "1000" }), /sender-insufficient-usdc/);
  await assert.rejects(api("send", { address: me, to: fresh, amount: "0.1" }), /below-minimum/);
  await assert.rejects(api("send", { address: me, to: fresh, amount: "1", expiresIn: 5 }), /bad-expiry/);
  await assert.rejects(api("send", { address: fresh, to: me, amount: "1" }), /sender-not-found/);
  await assert.rejects(api("send", { address: me, to: "GNOTANADDRESS", amount: "1" }), /bad-address/);

  // An exchange-style address that requires a memo (SEP-29): refused, never paid directly.
  const exchange = Keypair.random();
  await friendbot(exchange.publicKey());
  assert.ok((await local(exchange, Op.changeTrust({ asset: USDC }), Op.manageData({ name: "config.memo_required", value: "1" }))).ok);
  assert.deepEqual(await api("route", { address: exchange.publicKey() }), { route: "refuse", reason: "memo-required" });
  await assert.rejects(api("send", { address: me, to: exchange.publicKey(), amount: "1" }), /memo-required/);
});
