// Imported by path: the package index pulls in Stellar Wallets Kit, which this probe does not need.
import { MetaMaskStellarAdapter } from "../node_modules/@metamask/connect-stellar/dist/adapter.mjs";

const adapter = new MetaMaskStellarAdapter();
const $ = (id) => document.getElementById(id);
const log = (m) => { $("log").textContent += `${new Date().toISOString().slice(11, 19)}  ${m}\n`; };
let address = "";

async function api(path, body) {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw Error(j.error || r.statusText);
  return j;
}

$("connect").onclick = async () => {
  const res = await adapter.requestAccess();
  if (res.error) return log("connect refused: " + JSON.stringify(res.error));
  address = res.address;
  $("addr").textContent = address;
  log("connected " + address);
  const s = await api("/status", { address });
  log("recipient on ledger: " + s.exists);
};

$("send").onclick = async () => {
  try { const j = await api("/send", { address }); log("1 USDC parked in claimable balance " + j.balanceId + " tx " + j.hash); }
  catch (e) { log("send failed: " + e.message); }
};

const signAndSubmit = (route, label) => async (ev) => {
  const btn = ev.currentTarget;
  if (btn.disabled) return;
  btn.disabled = true; // one prompt per click: a double click queued a duplicate prompt on Dec 19
  try {
    const { xdr, networkPassphrase } = await api(route, { address });
    log("asking MetaMask to sign: " + label);
    // MetaMask's MV3 worker sleeps when idle and drops the page's port; reconnect and retry once.
    const sign = async () => { await adapter.requestAccess(); return adapter.signTransaction(xdr, { networkPassphrase, address }); };
    let res = await sign();
    if (res.error && /port/i.test(res.error.message || "")) { log("port dropped, reconnecting"); res = await sign(); }
    if (res.error || !res.signedTxXdr) return log("MetaMask did not sign: " + JSON.stringify(res.error || res));
    log("MetaMask signed");
    const j = await api("/submit", { address, signed: res.signedTxXdr });
    log("ledger result " + j.status + " tx " + j.hash);
  } catch (e) { log(label + " failed: " + e.message); }
  finally { btn.disabled = false; }
};
$("claim").onclick = signAndSubmit("/prepare", "one-transaction claim");
$("upgrade").onclick = signAndSubmit("/upgrade", "make my wallet independent");
