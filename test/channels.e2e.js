// Several people at once on Stellar testnet, through the HTTP API.
// Run: npm run e2e   (needs internet)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { Account, Asset, Claimant, Keypair, Operation as Op, TransactionBuilder } from "@stellar/stellar-sdk";
import { createKaabo, serve } from "../src/server.js";

const PEOPLE = 8;
const running = [];
const horizon = async (k, path) => (await fetch(k.net.horizon + path)).json();

// A Kaabo with `count` brand-new addresses, each with 2 USDC parked for it by one stranger.
async function open(count, options) {
  const kaabo = await createKaabo({ network: "testnet", ...options });
  const server = serve(kaabo, { port: 0 });
  running.push(server);
  await new Promise((r) => server.once("listening", r));
  const api = async (route, body = {}) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/${route}`, { method: "POST", body: JSON.stringify(body) });
    const json = await res.json();
    if (!res.ok) throw Error(json.error);
    return json;
  };
  const people = Array.from({ length: count }, () => Keypair.random());
  const USDC = new Asset("USDC", kaabo.net.usdcIssuer), from = kaabo.demoSender;
  const a = await horizon(kaabo, "/accounts/" + from.publicKey());
  const t = new TransactionBuilder(new Account(a.account_id, a.sequence), { fee: "10000", networkPassphrase: kaabo.net.passphrase }).setTimeout(120)
    .addOperation(Op.changeTrust({ asset: USDC }))
    .addOperation(Op.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: "5000", destination: from.publicKey(), destAsset: USDC, destAmount: String(2 * count), path: [] }));
  for (const p of people) t.addOperation(Op.createClaimableBalance({ asset: USDC, amount: "2", claimants: [new Claimant(p.publicKey())] }));
  const tx = t.build();
  tx.sign(from);
  const res = await fetch(kaabo.net.horizon + "/transactions", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ tx: tx.toXDR() }) });
  assert.ok(res.ok, "setup");
  const submit = (kp, built) => {
    const signed = TransactionBuilder.fromXDR(built.xdr, kaabo.net.passphrase);
    signed.sign(kp);
    return api("submit", { address: kp.publicKey(), signed: signed.toXDR() });
  };
  return { kaabo, api, people, submit };
}

let crowd, alone;
before(async () => { [crowd, alone] = await Promise.all([open(PEOPLE), open(2, { channels: [] })]); });
after(() => running.forEach((s) => s.close()));

test(`${PEOPLE} people open a review, then all sign at once: every claim lands with one signature each`, async () => {
  const { kaabo, api, people, submit } = crowd;
  const built = await Promise.all(people.map((p) => api("activate", { address: p.publicKey() })));
  assert.equal(new Set(built.map((b) => b.summary.feePaidBy)).size, PEOPLE, "a channel each");
  const t = Date.now();
  const done = await Promise.all(people.map((p, i) => submit(p, built[i])));
  console.log(`${done.length} claims in ${((Date.now() - t) / 1000).toFixed(1)} s`, done.map((d) => d.hash).join(" "));
  for (const p of people) {
    const a = await horizon(kaabo, "/accounts/" + p.publicKey());
    assert.equal(a.sponsor, undefined);
    assert.equal(a.balances.find((b) => b.asset_type === "native").balance, "1.6000000");
  }
  assert.equal((await horizon(kaabo, "/accounts/" + kaabo.sponsor.publicKey())).num_sponsoring, 0, "nothing left tied up");
});

test("they then pay each other at once: direct payments through channels carry no spare signature", async () => {
  const { api, people, submit } = crowd;
  const [a, b, c, d] = people.map((p) => p.publicKey());
  const built = await Promise.all([api("send", { address: a, to: b, amount: "0.5" }), api("send", { address: c, to: d, amount: "0.5" })]);
  assert.deepEqual(built.map((x) => x.summary.operations), [["payment"], ["payment"]]);
  const done = await Promise.all([submit(people[0], built[0]), submit(people[2], built[1])]);
  assert.ok(done.every((x) => /^[0-9a-f]{64}$/.test(x.hash)));
});

test("without channels the sponsor is the source: of two overlapping claims the second is refused at once and a new review works", async () => {
  const { kaabo, api, people: [a, b], submit } = alone;
  const [forA, forB] = [await api("activate", { address: a.publicKey() }), await api("activate", { address: b.publicKey() })];
  assert.equal(forA.summary.feePaidBy, kaabo.sponsor.publicKey());
  const results = await Promise.allSettled([submit(a, forA), submit(b, forB)]);
  assert.equal(results[0].status, "fulfilled");
  assert.match(String(results[1].reason), /stale-transaction/);
  await submit(b, await api("activate", { address: b.publicKey() }));
});
