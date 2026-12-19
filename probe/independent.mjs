// Kaabo testnet probe: (1) an unrelated sender parks USDC with mutually exclusive expiry predicates;
// (2) Kaabo discovers it from the ledger by claimant alone (no local state);
// (3) one transaction: sponsored create + trustline + claim + swap USDC->1.6 XLM + sponsor revokes both sponsorships;
// (4) recipient then pays on its own, fee from its own XLM.
import * as S from "@stellar/stellar-sdk";
import assert from "node:assert/strict";
const { Keypair, Asset, Operation: Op, TransactionBuilder, Networks, Claimant, Horizon } = S;
const h = new Horizon.Server("https://horizon-testnet.stellar.org");
const NET = Networks.TESTNET;
const USDC = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
const fund = (k) => fetch("https://friendbot.stellar.org?addr=" + k.publicKey());
const outsider = Keypair.random(), sponsor = Keypair.random(), R = Keypair.random(), friend = Keypair.random();
await Promise.all([fund(outsider), fund(sponsor), fund(friend)]);
const tb = async (k, fee = "10000") => new TransactionBuilder(await h.loadAccount(k.publicKey()), { fee, networkPassphrase: NET }).setTimeout(120);
const send = async (tx, ...ks) => { tx.sign(...ks); try { return await h.submitTransaction(tx); } catch (e) { throw Error(JSON.stringify(e?.response?.data?.extras?.result_codes)); } };
const out = {};

// 1. Outsider (not Kaabo) buys 5 USDC and parks it for R: R before expiry, outsider at/after expiry. Never both.
const expiry = String(Math.floor(Date.now() / 1000) + 7 * 86400);
let tx = (await tb(outsider))
  .addOperation(Op.changeTrust({ asset: USDC }))
  .addOperation(Op.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: "5000", destination: outsider.publicKey(), destAsset: USDC, destAmount: "5", path: [] }))
  .addOperation(Op.createClaimableBalance({ asset: USDC, amount: "5", claimants: [
    new Claimant(R.publicKey(), Claimant.predicateBeforeAbsoluteTime(expiry)),
    new Claimant(outsider.publicKey(), Claimant.predicateNot(Claimant.predicateBeforeAbsoluteTime(expiry)))] }))
  .build();
out.park = (await send(tx, outsider)).hash;

// 2. Discovery from the ledger only.
const found = (await h.claimableBalances().claimant(R.publicKey()).asset(USDC).call()).records;
assert.equal(found.length, 1);
const cb = found[0];
const mine = cb.claimants.find((c) => c.destination === R.publicKey());
const before = mine.predicate.abs_before_epoch ?? (mine.predicate.abs_before && Date.parse(mine.predicate.abs_before) / 1000);
assert.ok(Number(before) > Date.now() / 1000, "claimable now");
out.discovered = { id: cb.id, amount: cb.amount, sponsor: cb.sponsor, recipientBefore: mine.predicate };

// 3. One transaction, sponsor as source; R signs (MetaMask in the real flow).
const sponsorBefore = (await h.loadAccount(sponsor.publicKey())).num_sponsoring;
tx = (await tb(sponsor))
  .addOperation(Op.beginSponsoringFutureReserves({ sponsoredId: R.publicKey() }))
  .addOperation(Op.createAccount({ destination: R.publicKey(), startingBalance: "0" }))
  .addOperation(Op.changeTrust({ asset: USDC, source: R.publicKey() }))
  .addOperation(Op.claimClaimableBalance({ balanceId: cb.id, source: R.publicKey() }))
  .addOperation(Op.endSponsoringFutureReserves({ source: R.publicKey() }))
  // Recipient converts a capped slice of USDC into 1.6 XLM: 1.5 reserve (account + trustline) + 0.1 for future fees.
  .addOperation(Op.pathPaymentStrictReceive({ source: R.publicKey(), sendAsset: USDC, sendMax: "1", destination: R.publicKey(), destAsset: Asset.native(), destAmount: "1.6", path: [] }))
  .addOperation(Op.revokeAccountSponsorship({ account: R.publicKey() }))
  .addOperation(Op.revokeTrustlineSponsorship({ account: R.publicKey(), asset: USDC }))
  .build();
out.activate = (await send(tx, sponsor, R)).hash;
const r = await h.loadAccount(R.publicKey());
out.afterActivate = { accountSponsor: r.sponsor ?? null, balances: r.balances.map((b) => `${b.asset_code || "XLM"} ${b.balance} sponsor=${b.sponsor ?? "-"}`), sponsorNumSponsoring: { before: sponsorBefore, after: (await h.loadAccount(sponsor.publicKey())).num_sponsoring } };
assert.equal(r.sponsor ?? null, null);
assert.ok(r.balances.every((b) => !b.sponsor));

// 4. Recipient pays a friend 1 USDC on its own (friend gets a trustline first); fee comes from R's own XLM.
await send((await tb(friend)).addOperation(Op.changeTrust({ asset: USDC })).build(), friend);
tx = (await tb(R, "100")).addOperation(Op.payment({ destination: friend.publicKey(), asset: USDC, amount: "1" })).build();
out.independentPayment = (await send(tx, R)).hash;
const r2 = await h.loadAccount(R.publicKey());
out.final = r2.balances.map((b) => `${b.asset_code || "XLM"} ${b.balance}`);
console.log(JSON.stringify(out, null, 2), "\nINDEPENDENT WALLET PROBE PASS");
