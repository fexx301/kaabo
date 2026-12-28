import { buildSend, buildSenderReclaim } from "../src/send.js";
import {
  Keypair,
  Networks,
  TransactionBuilder,
  StrKey,
  Account,
} from "@stellar/stellar-sdk/base";
import { buildActivate, independencePlan } from "../src/build.js";
import { swapCap } from "../src/quote.js";
import { NETWORKS } from "../src/config.js";

export function checkNetwork(config) {
  const net = NETWORKS[config.network];
  if (
    !net ||
    net.passphrase !== config.passphrase ||
    net.usdcIssuer !== config.usdcIssuer ||
    !StrKey.isValidEd25519PublicKey(config.sponsor) ||
    !(config.channels ?? []).every((id) => StrKey.isValidEd25519PublicKey(id)) ||
    config.demo !== (net.name === "testnet")
  )
    throw Error("wrong-network");
  return net;
}
// The accounts to rebuild a transaction from: its source must be Kaabo's sponsor or one of its channels, never the wallet.
function sources(config, tx, address) {
  const before = new Account(tx.source, (BigInt(tx.sequence) - 1n).toString());
  if (tx.source === config.sponsor) return { sponsorAccount: before };
  if (!config.channels?.includes(tx.source) || tx.source === address)
    throw Error("transaction-changed");
  return {
    sponsorAccount: new Account(config.sponsor, "0"),
    channelAccount: before,
  };
}
function response(r) {
  if (r?.error) throw Error(r.error.message || String(r.error));
  return r;
}

// `source` is an adapter or a function that makes one. A function lets a dropped MetaMask port be replaced:
// an adapter that remembers its address skips reconnecting in requestAccess(), so retrying on it reuses the dead port.
export async function extension(source, kind, net) {
  const fresh = typeof source === "function" ? source : () => source;
  let adapter = fresh();
  const access = async () => {
    if (kind === "varial") {
      if (!response(await adapter.isConnected()).isConnected)
        throw Error("varial-needed");
      const n = response(await adapter.getNetwork());
      if (n.networkPassphrase !== net.passphrase) throw Error("wallet-network");
    }
    return response(await adapter.requestAccess()).address;
  };
  const address = await access();
  if (!StrKey.isValidEd25519PublicKey(address)) throw Error("bad-address");
  return {
    kind,
    address,
    async sign(xdr) {
      // Never assume a sleeping extension still has the same session or account.
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          if ((await access()) !== address) throw Error("account-changed");
          const result = response(
            await adapter.signTransaction(xdr, {
              networkPassphrase: net.passphrase,
              address,
            }),
          );
          if (!result.signedTxXdr) throw Error("signature-declined");
          return result.signedTxXdr;
        } catch (e) {
          if (
            attempt ||
            kind !== "metamask" ||
            !/port.*(disconnect|clos|not connected)|disconnected port/i.test(
              e.message,
            )
          )
            throw e;
          adapter = fresh();
        }
      }
    },
    // Revoke the site permission, so the next connect asks which account to use.
    disconnect: () => adapter.disconnect?.({ revokeSession: true }),
  };
}

export async function connect(kind, config) {
  const net = checkNetwork(config);
  if (kind === "demo" && config.demo && net.passphrase === Networks.TESTNET) {
    const key = Keypair.random();
    return {
      kind,
      address: key.publicKey(),
      async sign(xdr) {
        const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
        tx.sign(key);
        return tx.toXDR();
      },
    };
  }
  if (kind === "metamask" && net.name === "mainnet") {
    const { MetaMaskStellarAdapter } =
      await import("../node_modules/@metamask/connect-stellar/dist/adapter.mjs");
    return extension(() => new MetaMaskStellarAdapter(), kind, net);
  }
  if (kind === "varial") {
    const sdk = await import("@stellar/varial-sdk");
    return extension(sdk.default, kind, net);
  }
  throw Error("wrong-network");
}
export const hex = (bytes) =>
  Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join("");
// Rebuild the intended activation from local selections and the inbox snapshot.
// Only the source account's current sequence, approved swap terms and expiry come from the quote.
export function inspect(config, address, inbox, ids, independent, plan) {
  const net = checkNetwork(config);
  const { summary: s, xdr } = plan;
  const tx = TransactionBuilder.fromXDR(xdr, net.passphrase);
  const expiry = Number(tx.timeBounds?.maxTime);
  const claims = ids.map((id) =>
    inbox.balances.find(
      (b) => b.id === id && !b.refusal && b.asset === "USDC:" + net.usdcIssuer,
    ),
  );
  const { take, buy: need } = independent
    ? independencePlan(inbox.state)
    : { take: 0, buy: 0 };
  const mismatch = () => {
    throw Error("transaction-changed");
  };
  if (
    plan.networkPassphrase !== net.passphrase ||
    s.feePaidBy !== tx.source ||
    !expiry ||
    expiry > Date.now() / 1000 + 330 ||
    tx.signatures.length
  )
    mismatch();
  if (
    claims.some((b) => !b) ||
    new Set(ids).size !== ids.length ||
    s.claims !== ids.length ||
    s.claimUsdc !== +claims.reduce((a, b) => a + Number(b.amount), 0).toFixed(7)
  )
    mismatch();
  if (
    s.createsAccount !== !inbox.state.exists ||
    s.addsTrustline !== !inbox.state.hasTrustline ||
    s.independent !== take > 0 ||
    !!s.swap !== !!need
  )
    mismatch();
  const swapPath = s.swap?.path ?? [];
  const validHop = (h) =>
    h === "native" ||
    (h &&
      typeof h === "object" &&
      typeof h.code === "string" &&
      /^[A-Za-z0-9]{1,12}$/.test(h.code) &&
      StrKey.isValidEd25519PublicKey(h.issuer));
  if (
    need &&
    (s.swap.xlm !== need ||
      !Array.isArray(swapPath) ||
      swapPath.length > 5 ||
      !swapPath.every(validHop) ||
      !(
        s.swap.cost > 0 &&
        s.swap.cost <= s.swap.swapMax &&
        s.swap.swapMax <= swapCap(net, need)
      ))
  )
    mismatch();
  const expected = buildActivate({
    net,
    ...sources(config, tx, address),
    recipient: address,
    state: inbox.state,
    balanceIds: ids,
    independent,
    swapMax: s.swap?.swapMax,
    swapPath,
  });
  const rebuilt = TransactionBuilder.cloneFrom(expected, {
    timebounds: { minTime: 0, maxTime: expiry },
  }).build();
  if (
    rebuilt.toXDR() !== xdr ||
    JSON.stringify(tx.operations.map((op) => op.type)) !==
      JSON.stringify(s.operations)
  )
    mismatch();
  return {
    ...plan,
    expiry: Math.min(expiry - 20, Math.floor(Date.now() / 1000) + 275),
    hash: hex(tx.hash()),
    fee: Number(tx.fee) / 1e7,
  };
}

export function checkSignature(signed, plan, address) {
  let tx;
  try {
    tx = TransactionBuilder.fromXDR(signed, plan.networkPassphrase);
  } catch {
    throw Error("unreadable-transaction");
  }
  if (hex(tx.hash()) !== plan.hash) throw Error("transaction-changed");
  const key = Keypair.fromPublicKey(address);
  if (!tx.signatures.some((sig) => key.verify(tx.hash(), sig.signature.value)))
    throw Error("missing-recipient-signature");
}

// Compare the exact XDR, including both expiry predicates, with the sender's form.
// Reclaim uses the ledger balance ID from the outbox, never a destination from the form.
export function inspectPayment(config, address, intent, plan) {
  const net = checkNetwork(config);
  const mismatch = () => {
    throw Error("transaction-changed");
  };
  const { xdr, summary: s } = plan;
  const tx = TransactionBuilder.fromXDR(xdr, net.passphrase);
  const until = Number(tx.timeBounds?.maxTime);
  const now = Math.floor(Date.now() / 1000);
  if (
    plan.networkPassphrase !== net.passphrase ||
    !until ||
    until > now + 330 ||
    tx.signatures.length ||
    s.to !== intent.to ||
    s.amount !== intent.amount
  )
    mismatch();
  const args = {
    net,
    ...sources(config, tx, address),
    sender: address,
  };
  let expected;
  if (intent.kind === "reclaim") {
    if (
      intent.status !== "reclaimable" ||
      s.route ||
      (s.feePaidBy !== undefined && s.feePaidBy !== tx.source)
    )
      mismatch();
    expected = buildSenderReclaim({ ...args, balanceId: intent.id });
  } else {
    if (
      !["direct", "park"].includes(intent.route) ||
      s.route !== intent.route ||
      s.reason !== intent.reason
    )
      throw Error("recipient-changed");
    if (s.feePaidBy !== tx.source) mismatch();
    if (s.route === "park") {
      if (
        s.reserveCarriedBy !== config.sponsor ||
        !Number.isSafeInteger(s.expiresAt) ||
        s.expiresAt <= now ||
        Math.abs(s.expiresAt - (until - 300 + intent.seconds)) > 2
      )
        mismatch();
    } else if (s.expiresAt !== null || s.reserveCarriedBy !== null) mismatch();
    expected = buildSend({
      ...args,
      recipient: intent.to,
      route: intent.route,
      amount: intent.amount,
      expiresAt: s.expiresAt,
    });
  }
  const rebuilt = TransactionBuilder.cloneFrom(expected, {
    timebounds: { minTime: 0, maxTime: until },
  }).build();
  if (
    rebuilt.toXDR() !== xdr ||
    JSON.stringify(tx.operations.map((o) => o.type)) !==
      JSON.stringify(s.operations)
  )
    mismatch();
  return {
    ...plan,
    summary: { ...s, kind: intent.kind, balanceId: intent.id },
    expiry: Math.min(until - 20, now + 275, s.expiresAt ?? Infinity),
    fee: Number(tx.fee) / 1e7,
    hash: hex(tx.hash()),
  };
}
