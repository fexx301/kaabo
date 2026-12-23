import { Claimant, Operation as Op, TransactionBuilder } from "@stellar/stellar-sdk";
import { canClaim, claimDeadline } from "./predicate.js";
import { payer, usdc } from "./build.js";

const TX_TIMEOUT = 300;
const FEE = "10000";

// How a payment to this address should travel, from its Horizon account record (null if it doesn't exist).
export function recipientRoute(account, net) {
  if (!account) return { route: "park", reason: "no-account" };
  // SEP-29: exchanges flag deposit addresses that need a memo. A payment without one can be lost.
  if (account.data?.["config.memo_required"] === "MQ==") return { route: "refuse", reason: "memo-required" };
  const line = account.balances.find((b) => b.asset_code === "USDC" && b.asset_issuer === net.usdcIssuer);
  if (!line) return { route: "park", reason: "no-trustline" };
  if (line.is_authorized === false) return { route: "refuse", reason: "recipient-not-authorized" };
  return { route: "direct", reason: "ready", room: Number(line.limit) - Number(line.balance) };
}

// What the sender can spend, from its Horizon account record.
export function senderUsdc(account, net) {
  const line = account?.balances.find((b) => b.asset_code === "USDC" && b.asset_issuer === net.usdcIssuer);
  return line ? Number(line.balance) - Number(line.selling_liabilities ?? 0) : 0;
}

/**
 * Sponsor (or a channel) is the source and pays the fee; the sender signs its own operations.
 *  direct: one USDC payment.
 *  park:   a claimable balance whose reserve the sponsor carries (released when it is claimed or reclaimed),
 *          so a sender holding only USDC can still pay an address that isn't ready.
 *          Recipient may claim before T; the sender may reclaim from T on. The windows never overlap.
 */
export function buildSend({ net, sponsorAccount, channelAccount, sender, recipient, amount, route, expiresAt }) {
  const { source, asSponsor } = payer(sponsorAccount, channelAccount);
  const t = new TransactionBuilder(source, { fee: FEE, networkPassphrase: net.passphrase }).setTimeout(TX_TIMEOUT);
  const value = Number(amount).toFixed(7);
  if (route === "direct") {
    t.addOperation(Op.payment({ source: sender, destination: recipient, asset: usdc(net), amount: value }));
  } else if (route === "park") {
    const until = String(Math.floor(expiresAt));
    t.addOperation(Op.beginSponsoringFutureReserves({ sponsoredId: sender, ...asSponsor }))
      .addOperation(Op.createClaimableBalance({
        source: sender, asset: usdc(net), amount: value, claimants: [
          new Claimant(recipient, Claimant.predicateBeforeAbsoluteTime(until)),
          new Claimant(sender, Claimant.predicateNot(Claimant.predicateBeforeAbsoluteTime(until))),
        ],
      }))
      .addOperation(Op.endSponsoringFutureReserves({ source: sender }));
  } else throw Error("bad-route");
  return t.build();
}

// The sender takes back an expired payment; the sponsor pays the fee.
export function buildSenderReclaim({ net, sponsorAccount, channelAccount, sender, balanceId }) {
  return new TransactionBuilder(payer(sponsorAccount, channelAccount).source, { fee: FEE, networkPassphrase: net.passphrase })
    .setTimeout(TX_TIMEOUT)
    .addOperation(Op.claimClaimableBalance({ source: sender, balanceId }))
    .build();
}

// Payments this address parked for someone else and can still see on the ledger. Pure.
export function classifyOutbox(records, address, net, now) {
  return records.flatMap((r) => {
    if (r.asset !== `USDC:${net.usdcIssuer}` || r.claimants.length !== 2) return [];
    const back = r.claimants.find((c) => c.destination === address);
    const to = r.claimants.find((c) => c.destination !== address);
    if (!back || !to || !back.predicate.not) return []; // only the sender side of a split-expiry payment
    const reclaimable = canClaim(back.predicate, now);
    return [{
      id: r.id, amount: r.amount, to: to.destination, createdAt: r.last_modified_time,
      claimUntil: claimDeadline(to.predicate), status: reclaimable ? "reclaimable" : "waiting",
    }];
  });
}
