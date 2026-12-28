import { test } from "node:test";
import assert from "node:assert/strict";
import { Account, Keypair } from "@stellar/stellar-sdk";
import { NETWORKS } from "../src/config.js";
import { canClaim, claimDeadline } from "../src/predicate.js";
import { classify, fetchClaimableBalances, recipientOf } from "../src/inbox.js";
import { buildActivate, buildPark, independencePlan, independenceXlm, recipientState, spareXlm } from "../src/build.js";
import { hopAsset, pickPath, swapCap } from "../src/quote.js";
import { checkRecipientSignature } from "../src/verify.js";
import { rateLimiter } from "../src/server.js";

const net = NETWORKS.testnet;
const now = 1_800_000_000;
const R = Keypair.random(), sponsor = Keypair.random(), other = Keypair.random();
const ops = (tx) => tx.operations.map((o) => `${o.type}${o.source ? "@" + (o.source === R.publicKey() ? "R" : "?") : ""}`);
const sponsorAccount = () => new Account(sponsor.publicKey(), "100");

test("predicates: split expiry gives the recipient before T and the sender at or after T, never both", () => {
  const T = now + 60;
  const recipient = { abs_before: new Date(T * 1000).toISOString(), abs_before_epoch: String(T) };
  const sender = { not: recipient };
  for (const t of [now, T - 1, T, T + 1]) assert.notEqual(canClaim(recipient, t), canClaim(sender, t));
  assert.equal(canClaim(recipient, T - 1), true);
  assert.equal(canClaim(recipient, T), false);
  assert.equal(claimDeadline(recipient), T);
  assert.equal(claimDeadline(sender), null);
});

test("predicates: unconditional, and/or, unknown shapes", () => {
  assert.equal(canClaim({ unconditional: true }, now), true);
  assert.equal(canClaim({ and: [{ unconditional: true }, { abs_before_epoch: String(now - 1) }] }, now), false);
  assert.equal(canClaim({ or: [{ abs_before_epoch: String(now - 1) }, { abs_before_epoch: String(now + 1) }] }, now), true);
  assert.equal(canClaim({ rel_before: "60" }, now), false, "unknown shape is refused, not guessed");
  assert.equal(canClaim(undefined, now), false);
});

test("inbox: refuses lookalike USDC, other assets, expired, too small and foreign balances", () => {
  const live = { abs_before_epoch: String(now + 3600) };
  const rec = (id, asset, amount, predicate, dest = R.publicKey()) => ({
    id, asset, amount, sponsor: other.publicKey(), last_modified_time: "x", claimants: [{ destination: dest, predicate }],
  });
  const out = classify([
    rec("ok", `USDC:${net.usdcIssuer}`, "5.0000000", live),
    rec("fake", `USDC:${other.publicKey()}`, "5.0000000", live),
    rec("xlm", "native", "5.0000000", live),
    rec("late", `USDC:${net.usdcIssuer}`, "5.0000000", { abs_before_epoch: String(now - 1) }),
    rec("tiny", `USDC:${net.usdcIssuer}`, "0.1000000", live),
    rec("theirs", `USDC:${net.usdcIssuer}`, "5.0000000", live, other.publicKey()),
  ], R.publicKey(), net, now);
  assert.deepEqual(Object.fromEntries(out.map((b) => [b.id, b.refusal])), {
    ok: null, fake: "lookalike-usdc", xlm: "unsupported-asset", late: "not-claimable-now", tiny: "below-minimum", theirs: "not-for-this-address",
  });
  assert.equal(out[0].claimUntil, now + 3600);
});

test("independence needs exactly the reserves we hand over, plus the fee buffer", () => {
  assert.equal(independenceXlm({ exists: false }), 1.6);
  assert.equal(independenceXlm({ exists: true, accountSponsoredByUs: true, hasTrustline: true, trustlineSponsoredByUs: true }), 1.6);
  assert.equal(independenceXlm({ exists: true, accountSponsoredByUs: false, hasTrustline: false }), 0.6);
  assert.equal(independenceXlm({ exists: true, accountSponsoredByUs: false, hasTrustline: true, trustlineSponsoredByUs: false }), 0);
});

test("recipientState reads sponsorship from Horizon account JSON", () => {
  const acct = { sponsor: sponsor.publicKey(), balances: [{ asset_code: "USDC", asset_issuer: net.usdcIssuer, balance: "1.0000000", sponsor: sponsor.publicKey() }, { asset_type: "native", balance: "0" }] };
  assert.deepEqual(recipientState(acct, sponsor.publicKey(), net), { exists: true, accountSponsoredByUs: true, hasTrustline: true, trustlineSponsoredByUs: true, usdc: 1, spareXlm: 0 });
  assert.deepEqual(recipientState(null, sponsor.publicKey(), net), { exists: false });
});

test("new wallet: one transaction creates, trusts, claims, swaps and hands back both reserves", () => {
  const tx = buildActivate({ net, sponsorAccount: sponsorAccount(), recipient: R.publicKey(), state: { exists: false }, balanceIds: ["00000000" + "a".repeat(64)], independent: true, swapMax: 0.2 });
  assert.equal(tx.source, sponsor.publicKey());
  assert.deepEqual(ops(tx), [
    "beginSponsoringFutureReserves", "createAccount", "changeTrust@R", "claimClaimableBalance@R", "endSponsoringFutureReserves@R",
    "pathPaymentStrictReceive@R", "revokeAccountSponsorship", "revokeTrustlineSponsorship",
  ]);
  const swap = tx.operations[5];
  assert.equal(swap.destAmount, "1.6000000");
  assert.equal(swap.sendMax, "0.2000000");
});

test("new wallet without independence stays sponsored and never swaps", () => {
  const tx = buildActivate({ net, sponsorAccount: sponsorAccount(), recipient: R.publicKey(), state: { exists: false }, balanceIds: ["00000000" + "b".repeat(64)], independent: false });
  assert.deepEqual(ops(tx), ["beginSponsoringFutureReserves", "createAccount", "changeTrust@R", "claimClaimableBalance@R", "endSponsoringFutureReserves@R"]);
});

test("existing self-funded wallet with a trustline: claim only, sponsor just pays the fee", () => {
  const state = { exists: true, accountSponsoredByUs: false, hasTrustline: true, trustlineSponsoredByUs: false };
  const tx = buildActivate({ net, sponsorAccount: sponsorAccount(), recipient: R.publicKey(), state, balanceIds: ["00000000" + "c".repeat(64)], independent: true });
  assert.deepEqual(ops(tx), ["claimClaimableBalance@R"]);
});

test("a wallet we sponsored earlier can upgrade with no new balance", () => {
  const state = { exists: true, accountSponsoredByUs: true, hasTrustline: true, trustlineSponsoredByUs: true };
  const tx = buildActivate({ net, sponsorAccount: sponsorAccount(), recipient: R.publicKey(), state, balanceIds: [], independent: true, swapMax: 0.25 });
  assert.deepEqual(ops(tx), ["pathPaymentStrictReceive@R", "revokeAccountSponsorship", "revokeTrustlineSponsorship"]);
});

test("refusals: nothing to do, too many balances, independence without a quote", () => {
  const done = { exists: true, accountSponsoredByUs: false, hasTrustline: true, trustlineSponsoredByUs: false };
  assert.throws(() => buildActivate({ net, sponsorAccount: sponsorAccount(), recipient: R.publicKey(), state: done, balanceIds: [], independent: true }), /nothing-to-do/);
  assert.throws(() => buildActivate({ net, sponsorAccount: sponsorAccount(), recipient: R.publicKey(), state: { exists: false }, balanceIds: Array(11).fill("00000000" + "d".repeat(64)), independent: false }), /too-many-balances/);
  assert.throws(() => buildActivate({ net, sponsorAccount: sponsorAccount(), recipient: R.publicKey(), state: { exists: false }, balanceIds: ["00000000" + "e".repeat(64)], independent: true }), /swap-quote-missing/);
});

test("park: recipient before T, sender at or after T", () => {
  const sender = new Account(other.publicKey(), "7");
  const tx = buildPark({ net, senderAccount: sender, recipient: R.publicKey(), amount: "5", expiresAt: now + 600 });
  const [toR, toSender] = tx.operations[0].claimants;
  assert.equal(toR.destination, R.publicKey());
  // SDK 17.5 decodes predicates as plain objects: { type, absBefore } and { type, notPredicate }.
  assert.equal(toR.predicate.constructor.name, "ClaimPredicateBeforeAbsoluteTime");
  assert.equal(String(toR.predicate.absBefore), String(now + 600));
  assert.equal(toSender.destination, other.publicKey());
  assert.equal(toSender.predicate.constructor.name, "ClaimPredicateNot");
  assert.equal(String(toSender.predicate.notPredicate.absBefore), String(now + 600));
});

test("verify: countersign only the exact transaction, signed by the recipient", () => {
  const build = () => buildActivate({ net, sponsorAccount: sponsorAccount(), recipient: R.publicKey(), state: { exists: false }, balanceIds: ["00000000" + "f".repeat(64)], independent: false });
  const tx = build();
  const expectedHash = tx.hash().toString("hex");
  const args = (t) => ({ signedXdr: t.toXDR(), expectedHash, recipient: R.publicKey(), passphrase: net.passphrase });

  const foreign = build(); foreign.sign(other);
  assert.throws(() => checkRecipientSignature(args(foreign)), /missing-recipient-signature/);

  const changed = buildActivate({ net, sponsorAccount: new Account(sponsor.publicKey(), "101"), recipient: R.publicKey(), state: { exists: false }, balanceIds: ["00000000" + "f".repeat(64)], independent: false });
  changed.sign(R);
  assert.throws(() => checkRecipientSignature(args(changed)), /transaction-changed/);

  assert.throws(() => checkRecipientSignature({ ...args(tx), signedXdr: "not xdr" }), /unreadable-transaction/);

  tx.sign(R);
  assert.equal(checkRecipientSignature(args(tx)).hash().toString("hex"), expectedHash);
});

test("spare XLM: counts reserves, sponsorships and offers before calling XLM spendable", () => {
  const acct = (balance, extra = {}) => ({ balances: [{ asset_type: "native", balance, selling_liabilities: "0.2" }], subentry_count: 1, num_sponsoring: 0, num_sponsored: 0, ...extra });
  assert.equal(spareXlm(acct("5")), 3.3); // 5 - 0.2 offers - (2 + 1) × 0.5
  assert.equal(spareXlm(acct("1")), 0);
  assert.equal(spareXlm(acct("5", { num_sponsored: 3 })), 4.8);
});

test("a funded wallet adds its own trustline: nothing sponsored, nothing swapped", () => {
  const state = { exists: true, accountSponsoredByUs: false, hasTrustline: false, spareXlm: 4 };
  assert.deepEqual(independencePlan(state), { take: 0, buy: 0 });
  const tx = buildActivate({ net, sponsorAccount: sponsorAccount(), recipient: R.publicKey(), state, balanceIds: ["00000000" + "1".repeat(64)], independent: true });
  assert.deepEqual(ops(tx), ["changeTrust@R", "claimClaimableBalance@R"]);
});

test("spare XLM shrinks the swap; a sponsored wallet with enough XLM hands back reserves without swapping", () => {
  assert.deepEqual(independencePlan({ exists: true, accountSponsoredByUs: false, hasTrustline: false, spareXlm: 0.3 }), { take: 0.5, buy: 0.3 });
  const rich = { exists: true, accountSponsoredByUs: true, hasTrustline: true, trustlineSponsoredByUs: true, spareXlm: 2 };
  assert.deepEqual(independencePlan(rich), { take: 1.5, buy: 0 });
  const tx = buildActivate({ net, sponsorAccount: sponsorAccount(), recipient: R.publicKey(), state: rich, balanceIds: [], independent: true });
  assert.deepEqual(ops(tx), ["revokeAccountSponsorship", "revokeTrustlineSponsorship"]);
});

test("the same balance can't be listed twice", () => {
  const id = "00000000" + "2".repeat(64);
  assert.throws(() => buildActivate({ net, sponsorAccount: sponsorAccount(), recipient: R.publicKey(), state: { exists: false }, balanceIds: [id, id], independent: false }), /duplicate-balance/);
});

test("the swap cap scales with the XLM bought, so a smaller purchase allows less slippage", () => {
  const main = NETWORKS.mainnet;
  assert.equal(swapCap(main, 1.6), 0.32);
  assert.equal(swapCap(main, 0.6), 0.12);
  assert.equal(main.requireIndependence, true);
  assert.equal(net.requireIndependence, false);
});

test("audit: the recipient is the claimant who didn't create the payment, whatever the order", () => {
  const c = (...ids) => ({ claimants: ids.map((destination) => ({ destination })) });
  assert.equal(recipientOf(c("R", "S"), "S"), "R");
  assert.equal(recipientOf(c("S", "R"), "S"), "R");
  assert.equal(recipientOf(c("R"), "S"), "R");
  assert.equal(recipientOf(c("S"), "S"), "S", "parked for yourself");
});

test("inbox: already-active wallets can claim small Circle USDC balances when minClaimUsdc is 0", () => {
  const live = { abs_before_epoch: String(now + 3600) };
  const rec = (id, asset, amount) => ({
    id, asset, amount, sponsor: other.publicKey(), last_modified_time: "x", claimants: [{ destination: R.publicKey(), predicate: live }],
  });
  const out = classify([
    rec("small", `USDC:${net.usdcIssuer}`, "0.1000000"),
    rec("fake", `USDC:${other.publicKey()}`, "0.1000000"),
  ], R.publicKey(), net, now, { minClaimUsdc: 0 });
  assert.deepEqual(Object.fromEntries(out.map((b) => [b.id, b.refusal])), { small: null, fake: "lookalike-usdc" });
});

test("rateLimiter: caps requests inside the sliding window and recovers after it passes", () => {
  const lim = rateLimiter({ windowMs: 1000, max: 2 });
  assert.equal(lim.allow("1.2.3.4", 0), true);
  assert.equal(lim.allow("1.2.3.4", 100), true);
  assert.equal(lim.allow("1.2.3.4", 200), false);
  assert.equal(lim.allow("5.6.7.8", 200), true);
  assert.equal(lim.allow("1.2.3.4", 1001), true);
});

test("inbox fetch: when 200 records fill the first page, Circle USDC is also queried directly and merged without duplicates", async () => {
  const realFetch = globalThis.fetch;
  const calls = [];
  const spam = Array.from({ length: 200 }, (_, i) => ({ id: "spam-" + i }));
  const hiddenUsdc = { id: "real-usdc-201" };
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    const records = String(url).includes("asset=USDC:") ? [spam[0], hiddenUsdc] : spam;
    return { ok: true, json: async () => ({ _embedded: { records } }) };
  };
  try {
    const out = await fetchClaimableBalances(net, R.publicKey());
    assert.equal(calls.length, 2);
    assert.match(calls[1], new RegExp(`asset=USDC:${net.usdcIssuer}`));
    assert.equal(out.length, 201);
    assert.equal(out.at(-1).id, "real-usdc-201");
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("quote path selection: prefers direct when competitive, falls back to cheapest multi-hop DEX path", () => {
  const hop = { asset_type: "credit_alphanum4", asset_code: "mZAR", asset_issuer: other.publicKey() };
  assert.equal(pickPath([]), null);
  assert.deepEqual(
    pickPath([{ source_amount: "0.20", path: [hop] }, { source_amount: "0.203", path: [] }]).path,
    [],
    "direct within 2% wins",
  );
  assert.deepEqual(
    pickPath([{ source_amount: "0.16", path: [hop] }, { source_amount: "1.60", path: [] }]).path,
    [hop],
    "much cheaper multi-hop wins",
  );
  assert.deepEqual(hopAsset(hop), { code: "mZAR", issuer: other.publicKey() });
  assert.equal(hopAsset({ asset_type: "native" }), "native");
});

test("buildActivate encodes multi-hop swapPath on pathPaymentStrictReceive", () => {
  const swapPath = [{ code: "mZAR", issuer: other.publicKey() }];
  const tx = buildActivate({
    net, sponsorAccount: sponsorAccount(), recipient: R.publicKey(), state: { exists: false },
    balanceIds: ["00000000" + "9".repeat(64)], independent: true, swapMax: 0.2, swapPath,
  });
  const swap = tx.operations[5];
  assert.equal(swap.path.length, 1);
  assert.equal(swap.path[0].getCode(), "mZAR");
  assert.equal(swap.path[0].getIssuer(), other.publicKey());
});
