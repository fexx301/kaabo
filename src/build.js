import { Asset, Claimant, Operation as Op, TransactionBuilder } from "@stellar/stellar-sdk";
import { BASE_RESERVE, FEE_BUFFER_XLM, MAX_CLAIMS_PER_TX } from "./config.js";

const TX_TIMEOUT = 300;
const FEE = "10000"; // per operation, stroops: a ceiling; the ledger charges the going rate
// A channel is a helper account of ours that only lends its sequence number (and pays the fee), so two people
// signing at once don't queue behind the sponsor. Without one, the sponsor is the source, as on mainnet.
export const payer = (sponsorAccount, channelAccount) => channelAccount
  ? { source: channelAccount, asSponsor: { source: sponsorAccount.accountId() } }
  : { source: sponsorAccount, asSponsor: {} };
export const usdc = (net) => new Asset("USDC", net.usdcIssuer);
const toAsset = (h) => (h === "native" ? Asset.native() : new Asset(h.code, h.issuer));
const xlm = (n) => n.toFixed(7);

// What the ledger says about the recipient, reduced to what the builder needs.
export function recipientState(account, sponsor, net) {
  if (!account) return { exists: false };
  const line = account.balances.find((b) => b.asset_code === "USDC" && b.asset_issuer === net.usdcIssuer);
  return {
    exists: true,
    accountSponsoredByUs: account.sponsor === sponsor,
    hasTrustline: !!line,
    trustlineSponsoredByUs: !!line && line.sponsor === sponsor,
    usdc: line ? Number(line.balance) : 0,
    spareXlm: spareXlm(account),
  };
}

// XLM the account could spend now without dropping below its minimum balance.
export function spareXlm(account) {
  const native = account.balances.find((b) => b.asset_type === "native");
  const entries = 2 + (account.subentry_count ?? 0) + (account.num_sponsoring ?? 0) - (account.num_sponsored ?? 0);
  return Math.max(0, +(Number(native?.balance ?? 0) - Number(native?.selling_liabilities ?? 0) - entries * BASE_RESERVE).toFixed(7));
}

// A self-funded wallet with enough spare XLM adds its own trustline; nothing is sponsored or swapped for it.
export const selfFundsTrustline = (s) => s.exists && !s.hasTrustline && !s.accountSponsoredByUs && (s.spareXlm ?? 0) >= BASE_RESERVE;

// Becoming independent: `take` is the reserve XLM the wallet takes over from us; `buy` is the XLM it must
// buy for that plus a little for fees, after counting XLM it already has to spare.
export function independencePlan(state) {
  const account = !state.exists || state.accountSponsoredByUs ? 2 * BASE_RESERVE : 0;
  const line = state.hasTrustline ? (state.trustlineSponsoredByUs ? BASE_RESERVE : 0) : selfFundsTrustline(state) ? 0 : BASE_RESERVE;
  const take = account + line;
  if (!take) return { take: 0, buy: 0 };
  const buy = +(take + FEE_BUFFER_XLM - (state.spareXlm ?? 0)).toFixed(7);
  return { take, buy: buy > 0 ? buy : 0 };
}
export const independenceXlm = (state) => independencePlan(state).buy;

/**
 * One transaction, sponsor (or a channel) as source and fee payer, recipient as co-signer:
 *   [sponsored create] [sponsored trustline] claim… [swap ≤ swapMax USDC → own XLM, revoke our sponsorships]
 * Stellar applies it all or nothing.
 */
export function buildActivate({ net, sponsorAccount, channelAccount, recipient, state, balanceIds, independent, swapMax, swapPath = [] }) {
  if (balanceIds.length > MAX_CLAIMS_PER_TX) throw Error("too-many-balances");
  const { take, buy } = independent ? independencePlan(state) : { take: 0, buy: 0 };
  if (!balanceIds.length && !take) throw Error("nothing-to-do");
  if (new Set(balanceIds).size !== balanceIds.length) throw Error("duplicate-balance");
  const USDC = usdc(net);
  const { source, asSponsor } = payer(sponsorAccount, channelAccount);
  const t = new TransactionBuilder(source, { fee: FEE, networkPassphrase: net.passphrase }).setTimeout(TX_TIMEOUT);
  const ownLine = selfFundsTrustline(state);
  const sponsorNew = !state.exists || (!state.hasTrustline && !ownLine);
  if (sponsorNew) t.addOperation(Op.beginSponsoringFutureReserves({ sponsoredId: recipient, ...asSponsor }));
  if (!state.exists) t.addOperation(Op.createAccount({ destination: recipient, startingBalance: "0", ...asSponsor }));
  if (!state.hasTrustline) t.addOperation(Op.changeTrust({ asset: USDC, source: recipient }));
  for (const balanceId of balanceIds) t.addOperation(Op.claimClaimableBalance({ balanceId, source: recipient }));
  if (sponsorNew) t.addOperation(Op.endSponsoringFutureReserves({ source: recipient }));
  if (buy) {
    if (!(swapMax > 0)) throw Error("swap-quote-missing");
    t.addOperation(Op.pathPaymentStrictReceive({
      source: recipient, sendAsset: USDC, sendMax: xlm(swapMax), destination: recipient,
      destAsset: Asset.native(), destAmount: xlm(buy), path: swapPath.map(toAsset),
    }));
  }
  if (take) {
    if (!state.exists || state.accountSponsoredByUs) t.addOperation(Op.revokeAccountSponsorship({ account: recipient, ...asSponsor }));
    if ((!state.hasTrustline && !ownLine) || state.trustlineSponsoredByUs) t.addOperation(Op.revokeTrustlineSponsorship({ account: recipient, asset: USDC, ...asSponsor }));
  }
  return t.build();
}

// Sender parks USDC for a recipient. The two predicates split time exactly: recipient before T, sender at or after T.
export function buildPark({ net, senderAccount, recipient, amount, expiresAt }) {
  const until = String(Math.floor(expiresAt));
  return new TransactionBuilder(senderAccount, { fee: FEE, networkPassphrase: net.passphrase })
    .setTimeout(TX_TIMEOUT)
    .addOperation(Op.createClaimableBalance({
      asset: usdc(net), amount: String(amount), claimants: [
        new Claimant(recipient, Claimant.predicateBeforeAbsoluteTime(until)),
        new Claimant(senderAccount.accountId(), Claimant.predicateNot(Claimant.predicateBeforeAbsoluteTime(until))),
      ],
    }))
    .build();
}

// Sender takes back a balance nobody claimed in time.
export function buildReclaim({ net, senderAccount, balanceId }) {
  return new TransactionBuilder(senderAccount, { fee: FEE, networkPassphrase: net.passphrase })
    .setTimeout(TX_TIMEOUT)
    .addOperation(Op.claimClaimableBalance({ balanceId }))
    .build();
}
