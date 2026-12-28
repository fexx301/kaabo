import { test } from "node:test";
import assert from "node:assert/strict";
import { Account, Keypair } from "@stellar/stellar-sdk";
import { NETWORKS } from "../src/config.js";
import { channelPool } from "../src/channels.js";
import { buildActivate } from "../src/build.js";
import { buildSend, buildSenderReclaim } from "../src/send.js";
import { countersign } from "../src/verify.js";
import { inspect, inspectPayment } from "../ui/wallet.js";

const net = NETWORKS.testnet;
const [sponsor, channel, R, S] = Array.from({ length: 4 }, () => Keypair.random());
const id = "0".repeat(72);
const sponsorAccount = () => new Account(sponsor.publicKey(), "100");
const channelAccount = () => new Account(channel.publicKey(), "7");
const activation = (extra = {}) => buildActivate({ net, sponsorAccount: sponsorAccount(), recipient: R.publicKey(), state: { exists: false }, balanceIds: [id], independent: true, swapMax: 0.2, ...extra });

test("pool: one channel per open review, the same one for the same holder, null when full, free after release or expiry", () => {
  const [a, b] = [Keypair.random(), Keypair.random()];
  const pool = channelPool([a, b]);
  assert.equal(pool.lease("ada", 100, 0), a);
  assert.equal(pool.lease("ben", 100, 0), b);
  assert.equal(pool.lease("ada", 120, 1), a, "a second review by the same person can't take a second channel");
  assert.equal(pool.lease("chi", 100, 1), null);
  pool.release("ben");
  assert.equal(pool.lease("chi", 100, 2), b);
  assert.equal(pool.lease("dee", 200, 119), b, "chi's lease expired");
  assert.equal(pool.lease("eve", 200, 119), null, "ada's was extended to 120");
  assert.equal(channelPool([]).lease("ada", 100, 0), null);
});

test("pool: a suspended channel is skipped until its cooldown expires", () => {
  const [a, b] = [Keypair.random(), Keypair.random()];
  const pool = channelPool([a, b]);
  assert.equal(pool.lease("ada", 100, 0), a);
  pool.suspend(a, 60);
  assert.equal(pool.lease("ada", 100, 10), b, "dry channel skipped in favour of healthy one");
  assert.equal(pool.lease("ben", 100, 59), null, "still suspended before cooldown");
  assert.equal(pool.lease("ben", 100, 60), a, "available again once cooldown ends");
});

test("a channel only lends its sequence number: same operations, and the sponsor still does the sponsoring", () => {
  const plain = activation(), via = activation({ channelAccount: channelAccount() });
  assert.deepEqual(via.operations.map((o) => o.type), plain.operations.map((o) => o.type));
  assert.equal(via.source, channel.publicKey());
  assert.equal(via.sequence, "8");
  const by = (type) => via.operations.find((o) => o.type === type).source;
  for (const type of ["beginSponsoringFutureReserves", "createAccount", "revokeAccountSponsorship", "revokeTrustlineSponsorship"]) assert.equal(by(type), sponsor.publicKey(), type);
  for (const type of ["changeTrust", "claimClaimableBalance", "endSponsoringFutureReserves", "pathPaymentStrictReceive"]) assert.equal(by(type), R.publicKey(), type);
  assert.ok(via.operations.every((o) => o.source), "nothing falls through to the channel");
});

test("countersign: only the keys a transaction uses, because the ledger refuses spare signatures", () => {
  const signers = (tx) => [sponsor, channel].filter((k) => countersign(tx, [sponsor, channel]).signatures.some((s) => k.verify(tx.hash(), s.signature.value))).map((k) => (k === sponsor ? "sponsor" : "channel"));
  const direct = { net, sponsorAccount: sponsorAccount(), sender: S.publicKey(), recipient: R.publicKey(), amount: "1", route: "direct" };
  assert.deepEqual(signers(activation()), ["sponsor"]);
  assert.deepEqual(signers(activation({ channelAccount: channelAccount() })), ["sponsor", "channel"]);
  assert.deepEqual(signers(buildSend(direct)), ["sponsor"]);
  assert.deepEqual(signers(buildSend({ ...direct, channelAccount: channelAccount() })), ["channel"]);
  assert.deepEqual(signers(buildSenderReclaim({ net, sponsorAccount: sponsorAccount(), channelAccount: channelAccount(), sender: S.publicKey(), balanceId: id })), ["channel"]);
});

const config = { ...net, network: "testnet", sponsor: sponsor.publicKey(), channels: [channel.publicKey()], demo: true };
const plan = (tx, summary) => ({ xdr: tx.toXDR(), networkPassphrase: net.passphrase, summary: { ...summary, feePaidBy: tx.source, operations: tx.operations.map((o) => o.type) } });

test("browser: a claim through a listed channel passes; an unlisted source, or the wallet itself, is refused", () => {
  const inbox = { state: { exists: false }, balances: [{ id, asset: "USDC:" + net.usdcIssuer, amount: "5" }] };
  const summary = { claims: 1, claimUsdc: 5, createsAccount: true, addsTrustline: true, independent: true, swap: { cost: 0.19, swapMax: 0.2, xlm: 1.6 } };
  const check = (tx, cfg = config) => inspect(cfg, R.publicKey(), inbox, [id], true, plan(tx, summary));
  const tx = activation({ channelAccount: channelAccount() });
  assert.equal(check(tx).summary.feePaidBy, channel.publicKey());
  assert.throws(() => check(tx, { ...config, channels: [] }), /transaction-changed/);
  assert.throws(() => check(tx, { ...config, channels: undefined }), /transaction-changed/);
  const own = activation({ channelAccount: new Account(R.publicKey(), "7") });
  assert.throws(() => check(own, { ...config, channels: [R.publicKey()] }), /transaction-changed/, "the wallet must never be the fee payer");
  // The sponsor's operations reassigned to someone else: same types, different source.
  const swapped = buildActivate({ net, sponsorAccount: new Account(S.publicKey(), "1"), channelAccount: channelAccount(), recipient: R.publicKey(), state: { exists: false }, balanceIds: [id], independent: true, swapMax: 0.2 });
  assert.throws(() => check(swapped), /transaction-changed/);
  assert.throws(() => inspect(config, R.publicKey(), inbox, [id], true, { ...plan(tx, summary), summary: { ...plan(tx, summary).summary, feePaidBy: sponsor.publicKey() } }), /transaction-changed/);
});

test("browser: sends and take-backs through a channel are bound to the form too", () => {
  const intent = { kind: "send", to: R.publicKey(), amount: "1.0000000", seconds: 604800, route: "park", reason: "no-account" };
  const expiresAt = Math.floor(Date.now() / 1000) + intent.seconds;
  const args = { net, sponsorAccount: sponsorAccount(), channelAccount: channelAccount(), sender: S.publicKey() };
  const summary = { route: "park", reason: "no-account", to: intent.to, amount: intent.amount, expiresAt, reserveCarriedBy: sponsor.publicKey() };
  const send = (over = {}) => inspectPayment(config, S.publicKey(), intent, plan(buildSend({ ...args, recipient: intent.to, amount: "1", route: "park", expiresAt, ...over }), summary));
  assert.equal(send().summary.route, "park");
  assert.throws(() => { args.channelAccount = channelAccount(); send({ amount: "2" }); }, /transaction-changed/);
  args.channelAccount = channelAccount();
  const back = { kind: "reclaim", status: "reclaimable", id, to: intent.to, amount: intent.amount };
  const reclaimTx = buildSenderReclaim({ ...args, balanceId: id });
  assert.equal(inspectPayment(config, S.publicKey(), back, plan(reclaimTx, { to: back.to, amount: back.amount })).summary.kind, "reclaim");
  assert.throws(
    () => inspectPayment(config, S.publicKey(), back, { ...plan(reclaimTx, { to: back.to, amount: back.amount }), summary: { to: back.to, amount: back.amount, feePaidBy: sponsor.publicKey(), operations: ["claimClaimableBalance"] } }),
    /transaction-changed/,
  );
});
