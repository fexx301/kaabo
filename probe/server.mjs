// Kaabo mainnet probe. Local only. One sponsor key from ~/.kaabo, 1 USDC, one fresh recipient.
import http from "node:http";
import { readFileSync } from "node:fs";
import os from "node:os";
import * as S from "@stellar/stellar-sdk";
const { Keypair, Asset, Operation: Op, TransactionBuilder, Networks, Claimant, Horizon, StrKey } = S;

// TESTNET=1 runs the identical flow on testnet with a throwaway sponsor (dry run before spending mainnet XLM).
const T = process.env.TESTNET === "1";
const sponsor = T ? Keypair.random() : Keypair.fromSecret(JSON.parse(readFileSync(os.homedir() + "/.kaabo/sponsor.json", "utf8")).secret);
if (T) await fetch("https://friendbot.stellar.org?addr=" + sponsor.publicKey());
const horizon = new Horizon.Server(T ? "https://horizon-testnet.stellar.org" : "https://horizon.stellar.org");
const NET = T ? Networks.TESTNET : Networks.PUBLIC;
const USDC = new Asset("USDC", T ? "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" : "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN");
const state = { recipient: "", balanceId: "", built: "" };

const exists = (a) => horizon.loadAccount(a).then(() => true, (e) => (e?.response?.status === 404 ? false : Promise.reject(e)));
async function submit(tx) {
  try { const r = await horizon.submitTransaction(tx); return { hash: r.hash, status: r.successful ? "SUCCESS" : "FAILED" }; }
  catch (e) { throw Error("Horizon: " + JSON.stringify(e?.response?.data?.extras?.result_codes || e.message)); }
}
const builder = async () => new TransactionBuilder(await horizon.loadAccount(sponsor.publicKey()), { fee: "10000", networkPassphrase: NET }).setTimeout(300);

async function setup() {
  // Sponsor trustline + buy exactly 1 USDC (capped at 9 XLM), once.
  const acct = await horizon.loadAccount(sponsor.publicKey());
  const usdc = acct.balances.find((b) => b.asset_code === "USDC" && b.asset_issuer === USDC.issuer);
  if (usdc && Number(usdc.balance) >= 1) return;
  const t = (await builder());
  if (!usdc) t.addOperation(Op.changeTrust({ asset: USDC }));
  const tx = t.addOperation(Op.pathPaymentStrictReceive({ sendAsset: Asset.native(), sendMax: T ? "5000" : "9", destination: sponsor.publicKey(), destAsset: USDC, destAmount: "1", path: [] })).build();
  tx.sign(sponsor);
  console.log("setup", await submit(tx));
}

const routes = {
  async status({ address }) { return { exists: await exists(address) }; },
  async send({ address }) {
    if (state.balanceId) throw Error("Already sent in this run");
    if (await exists(address)) throw Error("Pick a fresh, unfunded MetaMask account for this test");
    if (!(await exists(sponsor.publicKey()))) throw Error("Sponsor " + sponsor.publicKey() + " has no XLM yet. Fund it with about 15 XLM, then retry");
    await setup();
    const tx = (await builder()).addOperation(Op.createClaimableBalance({
      asset: USDC, amount: "1",
      // Recipient any time; sponsor can reclaim after 7 days if nobody claims.
      claimants: [new Claimant(address, Claimant.predicateUnconditional()),
        new Claimant(sponsor.publicKey(), Claimant.predicateNot(Claimant.predicateBeforeRelativeTime("604800")))],
    })).build();
    tx.sign(sponsor);
    const res = await submit(tx);
    state.recipient = address;
    state.balanceId = tx.getClaimableBalanceId(0);
    return { ...res, balanceId: state.balanceId };
  },
  async prepare({ address }) {
    if (!state.balanceId) {
      // Survive a server restart: find the balance this sponsor parked for this recipient.
      const cb = await horizon.claimableBalances().claimant(address).sponsor(sponsor.publicKey()).call();
      const hit = cb.records.find((r) => r.asset === `USDC:${USDC.issuer}`);
      if (hit) Object.assign(state, { recipient: address, balanceId: hit.id });
    }
    if (!state.balanceId || address !== state.recipient) throw Error("Send first, to this address");
    const tx = (await builder())
      .addOperation(Op.beginSponsoringFutureReserves({ sponsoredId: address }))
      .addOperation(Op.createAccount({ destination: address, startingBalance: "0" }))
      .addOperation(Op.changeTrust({ asset: USDC, source: address }))
      .addOperation(Op.claimClaimableBalance({ balanceId: state.balanceId, source: address }))
      .addOperation(Op.endSponsoringFutureReserves({ source: address }))
      .build();
    state.built = tx.hash().toString("hex");
    return { xdr: tx.toXDR(), networkPassphrase: NET };
  },
  async upgrade({ address }) {
    // Recipient swaps a capped slice of its USDC for 1.6 XLM (1.5 reserve + 0.1 fees); sponsor hands back both reserves.
    const acct = await horizon.loadAccount(address);
    const usdc = acct.balances.find((b) => b.asset_code === "USDC" && b.asset_issuer === USDC.issuer);
    if (acct.sponsor !== sponsor.publicKey() || !usdc || usdc.sponsor !== sponsor.publicKey()) throw Error("Not a wallet this sponsor activated");
    const tx = (await builder())
      .addOperation(Op.pathPaymentStrictReceive({ source: address, sendAsset: USDC, sendMax: T ? "1" : "0.25", destination: address, destAsset: Asset.native(), destAmount: "1.6", path: [] }))
      .addOperation(Op.revokeAccountSponsorship({ account: address }))
      .addOperation(Op.revokeTrustlineSponsorship({ account: address, asset: USDC }))
      .build();
    state.built = tx.hash().toString("hex");
    return { xdr: tx.toXDR(), networkPassphrase: NET };
  },
  async submit({ address, signed }) {
    const tx = TransactionBuilder.fromXDR(signed, NET);
    // Only countersign the exact transaction we built, with a valid signature from the recipient.
    if (tx.hash().toString("hex") !== state.built) throw Error("Signed transaction differs from the one prepared");
    // SDK 17.5 exposes DecoratedSignature fields as properties (signature.value holds the bytes).
    const kp = Keypair.fromPublicKey(address);
    if (!tx.signatures.some((d) => kp.verify(tx.hash(), Buffer.from(d.signature.value)))) throw Error("No valid recipient signature");
    tx.sign(sponsor);
    return submit(tx);
  },
};

const page = readFileSync(new URL("./index.html", import.meta.url));
const js = readFileSync(new URL("./bundle.js", import.meta.url));
http.createServer(async (req, res) => {
  if (req.method === "GET") {
    res.writeHead(200, { "content-type": req.url === "/bundle.js" ? "text/javascript" : "text/html" });
    return res.end(req.url === "/bundle.js" ? js : page);
  }
  let body = ""; for await (const c of req) { body += c; if (body.length > 20000) return res.end(); }
  try {
    const input = JSON.parse(body);
    if (!StrKey.isValidEd25519PublicKey(input.address)) throw Error("Bad address");
    const fn = routes[req.url.slice(1)];
    if (!fn) throw Error("Unknown route");
    const out = await fn(input);
    console.log(req.url, JSON.stringify(out).slice(0, 300));
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(out));
  } catch (e) {
    console.log(req.url, "ERROR", e.message);
    res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ error: e.message }));
  }
}).listen(T ? 3189 : 3188, "127.0.0.1", () => console.log("sponsor", sponsor.publicKey(), "→ http://127.0.0.1:3188"));
