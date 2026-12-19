import { test } from "node:test";
import assert from "node:assert/strict";
import { Account, Keypair } from "@stellar/stellar-sdk";
import { NETWORKS } from "../src/config.js";
import { buildSend, buildSenderReclaim, classifyOutbox, recipientRoute, senderUsdc } from "../src/send.js";
import { classify } from "../src/inbox.js";

const net = NETWORKS.testnet;
const S = Keypair.random().publicKey(), R = Keypair.random().publicKey(), K = Keypair.random().publicKey();
const line = (extra = {}) => ({ asset_code: "USDC", asset_issuer: net.usdcIssuer, balance: "2.0000000", limit: "922337203685.4775807", is_authorized: true, ...extra });
const acct = (balances, data = {}) => ({ balances: [{ asset_type: "native", balance: "5" }, ...balances], data });
const now = 1_800_000_000;

test("route: no account or no trustline parks; a ready wallet gets a direct payment", () => {
  assert.equal(recipientRoute(null, net).route, "park");
  assert.deepEqual(recipientRoute(acct([]), net), { route: "park", reason: "no-trustline" });
  assert.equal(recipientRoute(acct([line({ asset_issuer: K })]), net).route, "park", "a lookalike trustline is not a USDC trustline");
  const ready = recipientRoute(acct([line()]), net);
  assert.equal(ready.route, "direct");
  assert.ok(ready.room > 1e9);
});

test("route: refuses memo-required exchange addresses and frozen trustlines", () => {
  assert.deepEqual(recipientRoute(acct([line()], { "config.memo_required": "MQ==" }), net), { route: "refuse", reason: "memo-required" });
  assert.deepEqual(recipientRoute(acct([line({ is_authorized: false })]), net), { route: "refuse", reason: "recipient-not-authorized" });
});

test("sender balance ignores lookalikes and USDC already promised to open offers", () => {
  assert.equal(senderUsdc(acct([line({ balance: "3.0000000", selling_liabilities: "1.0000000" })]), net), 2);
  assert.equal(senderUsdc(acct([line({ asset_issuer: K })]), net), 0);
  assert.equal(senderUsdc(null, net), 0);
});

test("direct send: one payment signed by the sender, fee from the sponsor", () => {
  const tx = buildSend({ net, sponsorAccount: new Account(K, "1"), sender: S, recipient: R, amount: 2.5, route: "direct" });
  assert.equal(tx.source, K);
  assert.equal(tx.operations.length, 1);
  const [op] = tx.operations;
  assert.deepEqual([op.type, op.source, op.destination, op.amount, op.asset.getIssuer()], ["payment", S, R, "2.5000000", net.usdcIssuer]);
});

test("parked send: sponsor carries the reserve, recipient before T, sender from T", () => {
  const T = now + 600;
  const tx = buildSend({ net, sponsorAccount: new Account(K, "1"), sender: S, recipient: R, amount: 1, route: "park", expiresAt: T });
  assert.deepEqual(tx.operations.map((o) => [o.type, o.source ?? "sponsor"]), [
    ["beginSponsoringFutureReserves", "sponsor"], ["createClaimableBalance", S], ["endSponsoringFutureReserves", S],
  ]);
  assert.equal(tx.operations[0].sponsoredId, S);
  const [toR, back] = tx.operations[1].claimants;
  assert.equal(toR.destination, R);
  assert.equal(String(toR.predicate.absBefore), String(T));
  assert.equal(back.destination, S);
  assert.equal(String(back.predicate.notPredicate.absBefore), String(T));
});

test("unknown route is refused", () => {
  assert.throws(() => buildSend({ net, sponsorAccount: new Account(K, "1"), sender: S, recipient: R, amount: 1, route: "refuse" }), /bad-route/);
});

test("sender reclaim: the sender claims its own expired balance, sponsor pays the fee", () => {
  const tx = buildSenderReclaim({ net, sponsorAccount: new Account(K, "1"), sender: S, balanceId: "00000000" + "a".repeat(64) });
  assert.deepEqual(tx.operations.map((o) => [o.type, o.source]), [["claimClaimableBalance", S]]);
});

// Horizon's shape for a split-expiry payment from S to R, sponsored by K.
const parked = (id, T, extra = {}) => ({
  id, asset: `USDC:${net.usdcIssuer}`, amount: "1.0000000", sponsor: K, last_modified_time: "t",
  claimants: [
    { destination: R, predicate: { abs_before_epoch: String(T) } },
    { destination: S, predicate: { not: { abs_before_epoch: String(T) } } },
  ], ...extra,
});

test("outbox: waiting before T, reclaimable from T; ignores payments sent to this address and lookalikes", () => {
  const out = classifyOutbox([
    parked("w", now + 60), parked("r", now - 1),
    parked("fake", now - 1, { asset: `USDC:${K}` }),
    { ...parked("in", now + 60), claimants: [{ destination: S, predicate: { abs_before_epoch: String(now + 60) } }, { destination: R, predicate: { not: { abs_before_epoch: String(now + 60) } } }] },
  ], S, net, now);
  assert.deepEqual(out.map((p) => [p.id, p.status, p.to]), [["w", "waiting", R], ["r", "reclaimable", R]]);
  assert.equal(out[0].claimUntil, now + 60);
});

test("inbox names the real sender even when Kaabo carries the reserve", () => {
  const [b] = classify([parked("x", now + 60)], R, net, now);
  assert.equal(b.sender, S);
  assert.equal(b.refusal, null);
});
