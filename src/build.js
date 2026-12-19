import { Asset, Claimant, Operation as Op, TransactionBuilder } from "@stellar/stellar-sdk";
import { BASE_RESERVE, FEE_BUFFER_XLM, MAX_CLAIMS_PER_TX } from "./config.js";

const TX_TIMEOUT = 300;
const FEE = "10000"; // per operation, stroops: a ceiling; the ledger charges the going rate
export const usdc = (net) => new Asset("USDC", net.usdcIssuer);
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
  };
}

// XLM the recipient must own after taking over the reserves we sponsor, plus a little for fees.
export function independenceXlm(state) {
  const account = !state.exists || state.accountSponsoredByUs ? 2 * BASE_RESERVE : 0;
  const line = !state.hasTrustline || state.trustlineSponsoredByUs ? BASE_RESERVE : 0;
  return account + line === 0 ? 0 : account + line + FEE_BUFFER_XLM;
}

/**
 * One transaction, sponsor as source and fee payer, recipient as co-signer:
 *   [sponsored create] [sponsored trustline] claim… [swap ≤ swapMax USDC → own XLM, revoke our sponsorships]
 * Stellar applies it all or nothing.
 */
export function buildActivate({ net, sponsorAccount, recipient, state, balanceIds, independent, swapMax }) {
  if (balanceIds.length > MAX_CLAIMS_PER_TX) throw Error("too-many-balances");
  const needXlm = independent ? independenceXlm(state) : 0;
  if (!balanceIds.length && !needXlm) throw Error("nothing-to-do");
  const USDC = usdc(net);
  const t = new TransactionBuilder(sponsorAccount, { fee: FEE, networkPassphrase: net.passphrase }).setTimeout(TX_TIMEOUT);
  const sponsorNew = !state.exists || !state.hasTrustline;
  if (sponsorNew) t.addOperation(Op.beginSponsoringFutureReserves({ sponsoredId: recipient }));
  if (!state.exists) t.addOperation(Op.createAccount({ destination: recipient, startingBalance: "0" }));
  if (!state.hasTrustline) t.addOperation(Op.changeTrust({ asset: USDC, source: recipient }));
  for (const balanceId of balanceIds) t.addOperation(Op.claimClaimableBalance({ balanceId, source: recipient }));
  if (sponsorNew) t.addOperation(Op.endSponsoringFutureReserves({ source: recipient }));
  if (needXlm) {
    if (!(swapMax > 0)) throw Error("swap-quote-missing");
    t.addOperation(Op.pathPaymentStrictReceive({
      source: recipient, sendAsset: USDC, sendMax: xlm(swapMax), destination: recipient,
      destAsset: Asset.native(), destAmount: xlm(needXlm), path: [],
    }));
    if (!state.exists || state.accountSponsoredByUs) t.addOperation(Op.revokeAccountSponsorship({ account: recipient }));
    if (!state.hasTrustline || state.trustlineSponsoredByUs) t.addOperation(Op.revokeTrustlineSponsorship({ account: recipient, asset: USDC }));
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
