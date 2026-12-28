import http from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { Account, Asset, Claimant, Keypair, Operation as Op, StrKey, TransactionBuilder } from "@stellar/stellar-sdk";
import { NETWORKS, BASE_RESERVE, MAX_CLAIMS_PER_TX, MAX_EXPIRY_SECONDS } from "./config.js";
import { buildSend, buildSenderReclaim, classifyOutbox, recipientRoute, senderUsdc } from "./send.js";
import { classify, fetchClaimableBalances } from "./inbox.js";
import { buildActivate, buildPark, buildReclaim, independencePlan, independenceXlm, recipientState, selfFundsTrustline, spareXlm, usdc } from "./build.js";
import { pickPath, quoteIndependence } from "./quote.js";
import { checkRecipientSignature, countersign } from "./verify.js";
import { channelPool } from "./channels.js";

const PENDING_TTL = 280; // seconds; the built transaction itself expires after 300
const CHANNEL_TTL = 330; // longer than any built transaction lives, so a late landing can't collide with the next review
const CHANNEL_SUSPEND = 60; // seconds to skip a channel account that is missing or low on XLM
const MIN_CHANNEL_XLM = 0.05; // 5x the max 10-op fee ceiling, so leased channels don't fail on submission
const MAX_PENDING = 500;
const TESTNET_CHANNELS = 10;
const DEMO_ROTATE_XLM = 200;
const BALANCE_ID = /^[0-9a-f]{72}$/i;

// Simple sliding-window per-IP rate limiter for public hosting.
export function rateLimiter({ windowMs = 60_000, max = 120 } = {}) {
  const hits = new Map();
  return {
    allow(key, now = Date.now()) {
      const cutoff = now - windowMs;
      const list = (hits.get(key) ?? []).filter((t) => t > cutoff);
      if (list.length >= max) {
        hits.set(key, list);
        return false;
      }
      list.push(now);
      hits.set(key, list);
      if (hits.size > 2000) {
        for (const [k, v] of hits) if (!v.length || v.at(-1) <= cutoff) hits.delete(k);
      }
      return true;
    },
  };
}

async function horizonGet(net, path) {
  const res = await fetch(net.horizon + path, { signal: AbortSignal.timeout(10_000) }).catch(() => { throw Error("horizon-unavailable"); });
  if (res.status === 404) return null;
  if (!res.ok) throw Error("horizon-unavailable");
  return res.json();
}

async function horizonSubmit(net, tx) {
  const res = await fetch(net.horizon + "/transactions", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ tx: tx.toXDR() }), signal: AbortSignal.timeout(30_000),
  }).catch(() => { throw Error("horizon-unavailable"); });
  const body = await res.json();
  if (res.ok) return body.hash;
  const codes = body?.extras?.result_codes ?? {};
  const all = [codes.transaction, ...(codes.operations ?? [])].join(" ");
  // Map ledger refusals to words the UI can show. Nothing partial ever lands: the transaction is atomic.
  if (/op_does_not_exist/.test(all)) throw Error("already-claimed");
  if (/op_over_source_max|op_too_few_offers/.test(all)) throw Error("swap-above-cap");
  if (/op_cannot_claim/.test(all)) throw Error("not-claimable-now");
  if (/tx_bad_seq|tx_too_late/.test(all)) throw Error("stale-transaction");
  if (/op_underfunded/.test(all)) throw Error("sender-insufficient-usdc");
  if (/op_no_trust|op_no_destination|op_not_authorized/.test(all)) throw Error("recipient-changed");
  if (/insufficient|low_reserve|underfunded/.test(all)) throw Error("sponsor-unfunded");
  throw Error("ledger-refused " + all);
}

const loadAccount = async (net, id) => {
  const a = await horizonGet(net, "/accounts/" + id);
  return a && new Account(a.account_id, a.sequence);
};


async function friendbot(net, kp) {
  await fetch(`${net.friendbot}?addr=${kp.publicKey()}`, { signal: AbortSignal.timeout(30_000) });
}

export function loadSponsor(net) {
  if (process.env.KAABO_SPONSOR_SECRET) return Keypair.fromSecret(process.env.KAABO_SPONSOR_SECRET);
  if (net.name === "mainnet") {
    const file = join(os.homedir(), ".kaabo", "sponsor.json");
    if (!existsSync(file)) throw Error("Mainnet needs a funded sponsor: ~/.kaabo/sponsor.json or KAABO_SPONSOR_SECRET");
    return Keypair.fromSecret(JSON.parse(readFileSync(file, "utf8")).secret);
  }
  return Keypair.random(); // testnet: throwaway, funded by friendbot at start
}

// Optional helper accounts that let several people sign at once. Testnet makes throwaway ones at start;
// elsewhere they are named in KAABO_CHANNEL_SECRETS (comma separated), and without them the sponsor is the source.
export function loadChannels(net) {
  const secrets = process.env.KAABO_CHANNEL_SECRETS;
  if (secrets) return secrets.split(",").map((s) => Keypair.fromSecret(s.trim()));
  return net.friendbot ? Array.from({ length: TESTNET_CHANNELS }, () => Keypair.random()) : [];
}

async function openChannels(net, sponsor, keypairs) {
  const t = new TransactionBuilder(await loadAccount(net, sponsor.publicKey()), { fee: "10000", networkPassphrase: net.passphrase }).setTimeout(120);
  for (const kp of keypairs) t.addOperation(Op.createAccount({ destination: kp.publicKey(), startingBalance: "5" }));
  const tx = t.build();
  tx.sign(sponsor);
  await horizonSubmit(net, tx);
}

export async function createKaabo({ network = "testnet", sponsor, channels } = {}) {
  const net = NETWORKS[network];
  if (!net) throw Error("unknown network " + network);
  sponsor ??= loadSponsor(net);
  const pool = channelPool(channels ?? loadChannels(net));
  // Testnet only: an unrelated sender, so discovery never depends on Kaabo having created the payment.
  let demoSender = net.friendbot ? Keypair.random() : null;
  const demoKeys = new Map();
  const trackDemoKey = (kp) => {
    demoKeys.set(kp.publicKey(), kp);
    if (demoKeys.size > 20) demoKeys.delete(demoKeys.keys().next().value);
  };
  if (net.friendbot) {
    trackDemoKey(demoSender);
    await Promise.all([friendbot(net, sponsor), friendbot(net, demoSender)]);
    if (pool.keys.length && !process.env.KAABO_CHANNEL_SECRETS) await openChannels(net, sponsor, pool.keys);
  }
  const pending = new Map(); // address -> { hash, until }
  const remember = (address, hash) => {
    const t = Date.now() / 1000;
    for (const [k, v] of pending) if (v.until < t) pending.delete(k); // drop abandoned reviews
    pending.delete(address);
    if (pending.size >= MAX_PENDING) pending.delete(pending.keys().next().value);
    pending.set(address, { hash, until: t + PENDING_TTL });
  };
  // The source for one review: a free, funded channel, or the sponsor when none is available.
  const sources = async (holder, sponsorJson) => {
    const sponsorAccount = new Account(sponsorJson.account_id, sponsorJson.sequence);
    for (let tries = 0; tries < pool.keys.length; tries++) {
      const now = Date.now() / 1000;
      const kp = pool.lease(holder, now + CHANNEL_TTL, now);
      if (!kp) break;
      let json;
      try { json = await horizonGet(net, "/accounts/" + kp.publicKey()); }
      catch (e) { pool.release(holder); throw e; }
      if (json && spareXlm(json) >= MIN_CHANNEL_XLM) {
        return { sponsorAccount, channelAccount: new Account(json.account_id, json.sequence) };
      }
      pool.suspend(kp, now + CHANNEL_SUSPEND); // configured but unfunded or low on XLM
    }
    return { sponsorAccount };
  };
  // Sponsor-sourced transactions go one at a time: the second of two then fails at once as stale, instead of hanging.
  let line = Promise.resolve();
  const inLine = (fn) => { const run = line.then(fn); line = run.catch(() => {}); return run; };

  const routes = {
    async config() {
      return { network: net.name, passphrase: net.passphrase, sponsor: sponsor.publicKey(), channels: pool.keys.map((kp) => kp.publicKey()), usdcIssuer: net.usdcIssuer,
        minClaimUsdc: net.minClaimUsdc, maxUsdcPerXlm: net.maxUsdcPerXlm, requireIndependence: net.requireIndependence, minExpirySeconds: net.minExpirySeconds,
        maxExpirySeconds: MAX_EXPIRY_SECONDS, demo: !!demoSender };
    },

    async inbox({ address }) {
      const [records, account] = await Promise.all([fetchClaimableBalances(net, address), horizonGet(net, "/accounts/" + address)]);
      const state = recipientState(account, sponsor.publicKey(), net);
      const needsSetup = !state.exists || (!state.hasTrustline && !selfFundsTrustline(state)) || independencePlan(state).take > 0;
      const balances = classify(records, address, net, Date.now() / 1000, { minClaimUsdc: needsSetup ? net.minClaimUsdc : 0 });
      return { state, independenceXlm: independenceXlm(state), balances };
    },

    // shortcut: when every channel is taken (or none is set, as on mainnet) the sponsor's own sequence number is used,
    // and the second of two overlapping reviews is refused as stale-transaction. Add channels before hosting publicly.
    async activate({ address, balanceIds, independent = true }) {
      if (balanceIds !== undefined && !Array.isArray(balanceIds)) throw Error("bad-request");
      const { state, balances } = await routes.inbox({ address });
      const claimable = balances.filter((b) => !b.refusal);
      const ids = balanceIds ?? claimable.slice(0, MAX_CLAIMS_PER_TX).map((b) => b.id);
      for (const id of ids) {
        const b = balances.find((x) => x.id === id);
        if (!b) throw Error("balance-unavailable"); // claimed already, reclaimed, or never existed
        if (b.refusal) throw Error(b.refusal);
      }
      const claimUsdc = claimable.filter((b) => ids.includes(b.id)).reduce((s, b) => s + Number(b.amount), 0);
      const { take, buy } = independent ? independencePlan(state) : { take: 0, buy: 0 };
      // Option (a): where required, nobody leaves with reserves still lent by the sponsor.
      if (net.requireIndependence && !independent && independencePlan(state).take) throw Error("independence-required");
      let swap = null;
      if (buy) {
        swap = { xlm: buy, ...(await quoteIndependence(net, buy)) };
        if (swap.swapMax > claimUsdc + (state.usdc ?? 0)) throw Error("not-enough-usdc-for-independence");
      }
      const sponsorJson = await horizonGet(net, "/accounts/" + sponsor.publicKey());
      const lockXlm = (state.exists ? 0 : 2 * BASE_RESERVE) + (state.hasTrustline || selfFundsTrustline(state) ? 0 : BASE_RESERVE);
      if (!sponsorJson || spareXlm(sponsorJson) < lockXlm + 0.01) throw Error("sponsor-unfunded");
      const tx = buildActivate({
        net, ...await sources(address, sponsorJson), recipient: address,
        state, balanceIds: ids, independent, swapMax: swap?.swapMax, swapPath: swap?.path ?? [],
      });
      const hash = tx.hash().toString("hex");
      remember(address, hash);
      return {
        xdr: tx.toXDR(), networkPassphrase: net.passphrase, hash,
        summary: { claims: ids.length, claimUsdc: +claimUsdc.toFixed(7), createsAccount: !state.exists, addsTrustline: !state.hasTrustline,
          independent: take > 0, swap, feePaidBy: tx.source, operations: tx.operations.map((o) => o.type) },
      };
    },

    // How a payment to `address` would travel right now: direct, park, or refuse (with the reason).
    async route({ address }) {
      const { route, reason } = recipientRoute(await horizonGet(net, "/accounts/" + address), net);
      return { route, reason };
    },

    // The sender's half: one transaction for the sender's wallet to sign, routed by the recipient's readiness.
    async send({ address, to, amount, expiresIn = 7 * 86400 }) {
      if (to === address) throw Error("same-address");
      const value = Number(amount);
      if (!(value > 0 && value <= 1e9) || !/^\d+(\.\d{1,7})?$/.test(String(amount))) throw Error("bad-amount");
      const [senderJson, recipientJson, sponsorJson] = await Promise.all(
        [address, to, sponsor.publicKey()].map((id) => horizonGet(net, "/accounts/" + id)));
      if (!senderJson) throw Error("sender-not-found");
      // Only independent wallets send through Kaabo. Otherwise one USDC could hop between fresh sponsored
      // wallets, each hop leaving sponsor XLM locked.
      if (senderJson.sponsor === sponsor.publicKey() || senderJson.balances.some((b) => b.sponsor === sponsor.publicKey()))
        throw Error("sender-sponsored");
      if (!sponsorJson || spareXlm(sponsorJson) < 0.01) throw Error("sponsor-unfunded");
      const { route, reason, room } = recipientRoute(recipientJson, net);
      if (route === "refuse") throw Error(reason);
      if (senderUsdc(senderJson, net) < value) throw Error("sender-insufficient-usdc");
      let expiresAt = null;
      if (route === "direct" && room < value) throw Error("recipient-limit");
      if (route === "park") {
        if (value < net.minClaimUsdc) throw Error("below-minimum");
        if (!(expiresIn >= net.minExpirySeconds && expiresIn <= MAX_EXPIRY_SECONDS)) throw Error("bad-expiry");
        // Two claimants: the sponsor carries 2 base reserves until the payment is claimed or reclaimed.
        if (spareXlm(sponsorJson) < 2 * BASE_RESERVE + 0.01) throw Error("sponsor-unfunded");
        expiresAt = Math.floor(Date.now() / 1000 + expiresIn);
      }
      const tx = buildSend({ net, ...await sources(address, sponsorJson),
        sender: address, recipient: to, amount: value, route, expiresAt });
      const hash = tx.hash().toString("hex");
      remember(address, hash);
      return {
        xdr: tx.toXDR(), networkPassphrase: net.passphrase, hash,
        summary: { route, reason, to, amount: value.toFixed(7), expiresAt, feePaidBy: tx.source,
          reserveCarriedBy: route === "park" ? sponsor.publicKey() : null, operations: tx.operations.map((o) => o.type) },
      };
    },

    // Payments this address parked that nobody has claimed yet; "reclaimable" once they expire.
    async outbox({ address }) {
      const page = await horizonGet(net, `/claimable_balances?claimant=${address}&asset=USDC:${net.usdcIssuer}&limit=200&order=desc`);
      return { payments: classifyOutbox(page?._embedded.records ?? [], address, net, Date.now() / 1000) };
    },

    async reclaim({ address, balanceId }) {
      if (typeof balanceId !== "string" || !BALANCE_ID.test(balanceId)) throw Error("balance-unavailable");
      const p = (await routes.outbox({ address })).payments.find((x) => x.id === balanceId);
      if (!p) throw Error("balance-unavailable");
      if (p.status !== "reclaimable") throw Error("not-claimable-now");
      const sponsorJson = await horizonGet(net, "/accounts/" + sponsor.publicKey());
      if (!sponsorJson || spareXlm(sponsorJson) < 0.01) throw Error("sponsor-unfunded");
      const tx = buildSenderReclaim({ net, ...await sources(address, sponsorJson), sender: address, balanceId });
      const hash = tx.hash().toString("hex");
      remember(address, hash);
      return {
        xdr: tx.toXDR(), networkPassphrase: net.passphrase, hash,
        summary: { amount: p.amount, to: p.to, feePaidBy: tx.source, operations: ["claimClaimableBalance"] },
      };
    },

    // The wallet's signature is checked against the exact transaction built for it, then Kaabo countersigns.
    async submit({ address, signed }) {
      const p = pending.get(address);
      if (!p || p.until < Date.now() / 1000) throw Error("stale-transaction");
      const tx = checkRecipientSignature({ signedXdr: signed, expectedHash: p.hash, recipient: address, passphrase: net.passphrase });
      countersign(tx, [sponsor, ...pool.keys]);
      pending.delete(address);
      const send = () => horizonSubmit(net, tx);
      try {
        const hash = await (tx.source === sponsor.publicKey() ? inLine(send) : send());
        pool.release(address);
        return { hash };
      } catch (e) {
        // No answer means it may still land, so the channel stays taken until the transaction has expired.
        if (e.message !== "horizon-unavailable") pool.release(address);
        throw e;
      }
    },
  };

  if (demoSender) {
    // Serialize demoSender transactions so simultaneous visitors don't collide on its sequence number.
    let demoQueue = Promise.resolve();
    const inDemoLine = (fn) => { const run = demoQueue.then(fn); demoQueue = run.catch(() => {}); return run; };
    const ensureDemoSender = async () => {
      let acct = await horizonGet(net, "/accounts/" + demoSender.publicKey());
      if (!acct || spareXlm(acct) < DEMO_ROTATE_XLM) {
        demoSender = Keypair.random();
        trackDemoKey(demoSender);
        await friendbot(net, demoSender);
        acct = await horizonGet(net, "/accounts/" + demoSender.publicKey());
      }
      if (!acct) throw Error("horizon-unavailable");
      return acct;
    };
    const demoBuy = async (amount) => {
      // Testnet DEX: buy USDC with friendbot XLM. Trustline first if missing.
      const acct = await ensureDemoSender();
      const q = new URLSearchParams({
        source_assets: "native", destination_asset_type: "credit_alphanum4",
        destination_asset_code: "USDC", destination_asset_issuer: net.usdcIssuer,
        destination_amount: Number(amount).toFixed(7),
      });
      const paths = await horizonGet(net, "/paths/strict-receive?" + q).catch(() => null);
      const best = pickPath(paths?._embedded?.records);
      const path = (best?.path ?? []).map((h) => h.asset_type === "native" ? Asset.native() : new Asset(h.asset_code, h.asset_issuer));
      const t = new TransactionBuilder(new Account(acct.account_id, acct.sequence), { fee: "10000", networkPassphrase: net.passphrase }).setTimeout(120);
      if (!acct.balances.some((b) => b.asset_code === "USDC" && b.asset_issuer === net.usdcIssuer)) t.addOperation(Op.changeTrust({ asset: usdc(net) }));
      const tx = t.addOperation(Op.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: "5000", destination: demoSender.publicKey(), destAsset: usdc(net), destAmount: String(amount), path })).build();
      tx.sign(demoSender);
      await horizonSubmit(net, tx);
    };
    Object.assign(routes, {
      // A stranger parks USDC for the address. Kaabo then finds it on the ledger like any other payment.
      "demo/park": ({ address, amount = 5, expiresIn = 7 * 86400 }) => inDemoLine(async () => {
        if (!(amount > 0 && amount <= 20) || !(expiresIn >= 20 && expiresIn <= 30 * 86400)) throw Error("bad-demo-input");
        await demoBuy(amount);
        const tx = buildPark({ net, senderAccount: await loadAccount(net, demoSender.publicKey()), recipient: address, amount, expiresAt: Date.now() / 1000 + expiresIn });
        tx.sign(demoSender);
        return { hash: await horizonSubmit(net, tx), sender: demoSender.publicKey() };
      }),
      // A scam-shaped payment: an asset named USDC from the wrong issuer. The inbox must refuse it.
      "demo/lookalike": ({ address }) => inDemoLine(async () => {
        const acct = await ensureDemoSender();
        const fake = new Asset("USDC", demoSender.publicKey());
        const tx = new TransactionBuilder(new Account(acct.account_id, acct.sequence), { fee: "10000", networkPassphrase: net.passphrase })
          .setTimeout(120)
          .addOperation(Op.createClaimableBalance({ asset: fake, amount: "100", claimants: [new Claimant(address)] }))
          .build();
        tx.sign(demoSender);
        return { hash: await horizonSubmit(net, tx) };
      }),
      // The stranger takes back a payment nobody claimed before it expired.
      "demo/reclaim": ({ balanceId }) => inDemoLine(async () => {
        if (typeof balanceId !== "string" || !BALANCE_ID.test(balanceId)) throw Error("balance-unavailable");
        const bal = await horizonGet(net, "/claimable_balances/" + balanceId);
        if (!bal) throw Error("balance-unavailable");
        const owner = bal.claimants.map((c) => demoKeys.get(c.destination)).find(Boolean) ?? demoSender;
        const tx = buildReclaim({ net, senderAccount: await loadAccount(net, owner.publicKey()), balanceId });
        tx.sign(owner);
        return { hash: await horizonSubmit(net, tx) };
      }),
    });
  }
  return { net, sponsor, get demoSender() { return demoSender; }, channelCount: pool.keys.length, routes };
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".json": "application/json" };

export function serve(kaabo, {
  port = 3190,
  host = "127.0.0.1",
  publicDir = fileURLToPath(new URL("../public/", import.meta.url)),
  trustProxy = process.env.KAABO_TRUST_PROXY === "1",
  rateLimit = process.env.KAABO_RATE_LIMIT !== "0",
} = {}) {
  const limits = rateLimit ? {
    all: rateLimiter({ windowMs: 60_000, max: 120 }),
    build: rateLimiter({ windowMs: 60_000, max: 30 }),
    demo: rateLimiter({ windowMs: 60_000, max: 15 }),
  } : null;
  const clientIp = (req) => {
    if (trustProxy) {
      const fwd = req.headers["x-forwarded-for"];
      const ip = (Array.isArray(fwd) ? fwd.at(-1) : fwd)?.split(",").at(-1)?.trim();
      if (ip) return ip;
    }
    return req.socket?.remoteAddress ?? "local";
  };
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    if ((req.method === "GET" || req.method === "HEAD") && url.pathname === "/healthz") {
      const body = JSON.stringify({ ok: true, network: kaabo.net.name, demo: !!kaabo.routes["demo/park"], channels: kaabo.channelCount ?? 0 });
      return res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" }).end(req.method === "HEAD" ? undefined : body);
    }
    if ((req.method === "GET" || req.method === "HEAD") && !url.pathname.startsWith("/api/")) {
      const file = normalize(join(publicDir, url.pathname === "/" || /^\/pay\/[^/]+$/.test(url.pathname) ? "index.html" : url.pathname));
      if (!file.startsWith(publicDir) || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end("not found");
      const ext = extname(file);
      return res.writeHead(200, {
        "content-type": TYPES[ext] ?? "application/octet-stream",
        "cache-control": ext === ".html" ? "no-cache" : "public, max-age=300",
        "x-content-type-options": "nosniff",
        "x-frame-options": "DENY",
        "referrer-policy": "no-referrer",
        "content-security-policy": "frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
      }).end(req.method === "HEAD" ? undefined : readFileSync(file));
    }
    const name = url.pathname.slice(5);
    const send = (code, body, extra = {}) => res.writeHead(code, { "content-type": "application/json", "x-content-type-options": "nosniff", ...extra }).end(JSON.stringify(body));
    if (req.method !== "POST") return send(405, { error: "post-only" });
    if (limits) {
      const ip = clientIp(req);
      const blocked = !limits.all.allow(ip)
        || (name.startsWith("demo/") && !limits.demo.allow(ip))
        || ((name === "activate" || name === "send" || name === "reclaim") && !limits.build.allow(ip));
      if (blocked) return send(429, { error: "rate-limited" }, { "retry-after": "60" });
    }
    try {
      const fn = kaabo.routes[name];
      if (!fn) return send(404, { error: "unknown-route" });
      let raw = "";
      for await (const chunk of req) { raw += chunk; if (raw.length > 20_000) throw Error("too-large"); }
      let input;
      try { input = raw ? JSON.parse(raw) : {}; } catch { throw Error("bad-request"); }
      if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("bad-request");
      if ("address" in input && !StrKey.isValidEd25519PublicKey(input.address)) throw Error("bad-address");
      if ("to" in input && !StrKey.isValidEd25519PublicKey(input.to)) throw Error("bad-address");
      if (name !== "config" && !("address" in input) && name !== "demo/reclaim") throw Error("bad-address");
      send(200, await fn(input));
    } catch (e) {
      const msg = String(e.message || e);
      // Known refusals are words; anything else is logged and reported generically.
      if (!/^[a-z-]+( .*)?$/.test(msg)) console.error(e);
      send(400, { error: /^[a-z-]+( .*)?$/.test(msg) ? msg : "request-failed" });
    }
  }).listen(port, host);
}

// fileURLToPath keeps this true for paths with spaces, non-ASCII characters and Windows drives.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const network = process.env.KAABO_NETWORK ?? "testnet";
  const kaabo = await createKaabo({ network });
  const port = Number(process.env.PORT ?? 3190);
  const host = process.env.HOST ?? "127.0.0.1";
  serve(kaabo, { port, host });
  console.log(`Kaabo on ${network}: http://${host}:${port}  sponsor ${kaabo.sponsor.publicKey()}`);
}
