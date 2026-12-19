import {
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  Check,
  ChevronRight,
  Clock3,
  Copy,
  ExternalLink,
  FlaskConical,
  Inbox,
  Wallet,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  X,
  Plus,
  Mail,
  MailOpen,
  LogOut,
  Search,
  LoaderCircle,
  LockKeyhole,
  Send,
  createElement,
} from "lucide";
import { StrKey } from "@stellar/stellar-sdk/base";
import { connect, checkNetwork, inspect, checkSignature } from "./wallet.js";
import { wording } from "./refusals.js";
const root = document.querySelector("#app"),
  modal = document.querySelector("#modal"),
  status = document.querySelector("#status");
const icon = (name, size = 18) =>
  createElement(name, {
    width: String(size),
    height: String(size),
    "stroke-width": "1.8",
    "aria-hidden": "true",
  }).outerHTML;
const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const short = (a) => esc(a?.slice(0, 6)) + "…" + esc(a?.slice(-6));
const amount = (v) =>
  Number(v).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: v && Math.abs(v) < 0.01 ? 7 : 2,
  });
// Bounds round outward so "at least" and "at most" stay true after rounding.
const bound = (v, dir) => amount(Math[dir](Number(v) * 100) / 100);
const now = () => Math.floor(Date.now() / 1000);
const usd = (v) => amount(v) + " USDC";
const name = {
  demo: "Temporary wallet",
  varial: "Varial",
  metamask: "MetaMask",
  view: "Read only",
};
const txLink = (hash, label = "View transaction") =>
  '<a class="link" target="_blank" rel="noopener noreferrer" href="' +
  net.horizon +
  "/transactions/" +
  encodeURIComponent(hash) +
  '/operations">' +
  esc(label) +
  " " +
  icon(ArrowUpRight, 16) +
  "</a>";
const button = (id, content, cls = "primary", disabled = false) =>
  '<button type="button" class="' +
  cls +
  '" data-act="' +
  id +
  '" ' +
  (disabled ? "disabled" : "") +
  ">" +
  content +
  "</button>";
const deadline = (b) => b.claimUntil && b.claimUntil <= now();
const available = (b) => !b.refusal && !deadline(b);
let net,
  config,
  wallet,
  inbox,
  plan,
  receipt,
  lastDemo,
  error = "",
  busy = "",
  selected = new Set(),
  independent = true,
  dialog = "",
  timer;
const demoIds = new Set();
const auth = () => ({ address: wallet.address });
const temp = () => wallet?.kind === "demo";
const current = () =>
  inbox?.balances.filter((b) => selected.has(b.id) && available(b)) ?? [];
const total = () => current().reduce((s, b) => s + Number(b.amount), 0);
async function api(route, data = {}) {
  const r = await fetch("/api/" + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(70000),
  });
  const body = await r.json();
  if (!r.ok) throw Error(body.error || "request-failed");
  return body;
}
function toast(msg) {
  clearTimeout(timer);
  status.textContent = msg;
  timer = setTimeout(() => (status.textContent = ""), 3600);
}
async function read(reset = false) {
  const next = await api("inbox", auth());
  next.balances.sort((a, b) => available(b) - available(a)); // stable: newest first within each group
  inbox = next;
  if (reset)
    selected = new Set(
      next.balances
        .filter(available)
        .slice(0, 10)
        .map((b) => b.id),
    );
  else selected = new Set(current().map((b) => b.id));
}
function header() {
  return (
    '<header><div class="wrap nav"><div class="brand"><img src="/mark.svg" alt="">Kaabo</div><nav>' +
    button("help", "How it works", "plain") +
    button("proof", "On-chain proof", "plain proofLink") +
    '</nav><div class="network ' +
    (config?.demo ? "" : "live") +
    '"><i></i>Stellar ' +
    (config?.demo ? "Testnet" : "Mainnet") +
    "</div>" +
    (wallet
      ? button(
          "account",
          icon(Wallet) + short(wallet.address),
          "outline account",
        )
      : button("choose", "Connect wallet " + icon(Wallet), "outline connect")) +
    "</div></header>"
  );
}
function home() {
  return (
    '<main class="wrap home"><section><div class="kicker"><span></span> USDC on Stellar</div><h1>Your Stellar<br><em>inbox.</em></h1><p class="lead">Find USDC waiting for you, even when your wallet shows zero. Claim it with one signature.</p><div class="actions">' +
    (config.demo
      ? button("try", "Try with 5 test USDC " + icon(ArrowRight, 21)) +
        button("varial", icon(Wallet, 20) + " Connect Varial", "outline")
      : button("metamask", "Connect MetaMask " + icon(ArrowRight, 21)) +
        button("lookup", icon(Search) + " Look up address", "outline")) +
    '</div><div class="hint">' +
    icon(ShieldCheck, 18) +
    (config.demo
      ? "Free test funds · Wallet lasts until reload"
      : "No XLM needed to start · Kaabo pays the network fee") +
    '</div></section><div class="art"><img src="/post.jpg" alt="A green swallow bringing a sealed letter over the hills at sunrise"></div></main>'
  );
}
function footer() {
  return (
    '<footer class="wrap"><span>' +
    icon(Mail, 17) +
    " Kaabo <i>means welcome in Yoruba.</i></span>" +
    (wallet
      ? button("help", "How it works", "plain")
      : button("lookup", icon(Search, 16) + " Check an address", "plain")) +
    button("proof", "View ledger proof " + icon(ArrowUpRight, 15), "plain") +
    "</footer>"
  );
}
function modalBody() {
  const head = (title, body) =>
    '<div class="dialogHead"><h2 id="modal-title">' +
    title +
    "</h2>" +
    button("close", icon(X, 22), "plain") +
    "</div>" +
    body;
  if (dialog === "choose")
    return head(
      "Connect a wallet",
      "<p>" +
        (config.demo
          ? "This app is running on Stellar Testnet. MetaMask supports Stellar mainnet only."
          : "Connecting reads your Stellar inbox. It does not authorize a transaction.") +
        "</p>" +
        (config.demo && wallet?.kind !== "view"
          ? button(
              "demo",
              icon(FlaskConical) +
                " Temporary Testnet wallet " +
                icon(ChevronRight),
              "choice",
            ) +
            "<small>New disposable key in memory. Closing or reloading loses access. Free test assets only.</small>"
          : config.demo
            ? ""
            : button(
                "metamask",
                icon(Wallet) + " MetaMask " + icon(ChevronRight),
                "choice",
              )) +
        button(
          "varial",
          icon(Wallet) + " Varial (Freighter) " + icon(ChevronRight),
          "choice",
        ) +
        button("lookup", icon(Search) + " Look up an address", "plain"),
    );
  if (dialog === "lookup")
    return head(
      "Check an address",
      "<p>Read a public Stellar inbox on " +
        net.name +
        '. Only the owner can sign.</p><form id="lookup"><label>Stellar address<input name="address" spellcheck="false" autocomplete="off" maxlength="56" placeholder="G…" required></label><button class="primary">Search inbox ' +
        icon(ArrowRight) +
        "</button></form>",
    );
  if (dialog === "account")
    return head(
      name[wallet.kind],
      "<small>Stellar " +
        net.name +
        "</small><code>" +
        esc(wallet.address) +
        "</code>" +
        button("copy", icon(Copy) + " Copy address", "outline") +
        "<p>" +
        (temp()
          ? "Disconnecting, reloading or closing this tab permanently discards access to this test wallet."
          : "This disconnects your view in Kaabo.") +
        "</p>" +
        button("disconnect", icon(LogOut) + " Disconnect", "plain"),
    );
  if (dialog === "help")
    return head(
      "How it works",
      [
        [
          "Find a payment",
          "A sender sets aside USDC for your Stellar address. Kaabo checks the ledger for it, even if your wallet has no activity.",
        ],
        [
          "Review the details",
          "Only USDC from the configured Circle issuer is eligible. Choose which payments to claim and whether to fund your own reserves.",
        ],
        [
          "Sign once",
          "Kaabo pays the network fee and covers the starting reserves. If you choose independence, part of your USDC buys XLM for your reserves and future fees.",
        ],
      ]
        .map(
          ([title, body], i) =>
            '<div class="step"><b>0' +
            (i + 1) +
            "</b><div><strong>" +
            title +
            "</strong><p>" +
            body +
            "</p></div></div>",
        )
        .join("") + button("close", "Got it " + icon(Check), "primary"),
    );
  if (dialog === "proof")
    return head(
      "Mainnet receipts",
      "<p>Four public Stellar records from the original MetaMask trial. Activation and independence ran separately in that trial.</p>" +
        [
          [
            "USDC set aside",
            "1341f534697bc7e4ad81ca0ea2c983720de6b347809a69168c15e4675e33ee4d",
          ],
          [
            "Wallet activated · 1 USDC claimed",
            "1001b4e4f73879232682971cfb955cedb89208471bbd265ed9fb275d2f707522",
          ],
          [
            "Reserves funded · 1.6 XLM",
            "1a582140ba5cf7d4c05407e05888c667a2a550e27654054dae97b789405d9a6a",
          ],
          [
            "First payment without Kaabo",
            "ce17d086cac0bd68682b7bd0786103fa2aef8aab60bd48a3b421096a14423f7e",
          ],
        ]
          .map(
            ([title, hash]) =>
              '<a class="choice" target="_blank" rel="noopener" href="https://horizon.stellar.org/transactions/' +
              hash +
              '/operations">' +
              title +
              icon(ExternalLink) +
              "</a>",
          )
          .join(""),
    );
  if (dialog === "demo")
    return head(
      "Test sender",
      "<p>Send a claimable payment from a separate Testnet account to this inbox. These assets have no real value.</p>" +
        '<form id="send"><label>Amount in test USDC<input name="value" type="number" value="5" min="0.01" max="20" step="0.01" required></label><label>Claim window<select name="duration"><option value="604800">7 days</option><option value="30">30 seconds · test expiry</option></select></label><button class="primary">' +
        icon(Send) +
        " Send test payment</button></form>" +
        button(
          "fake",
          icon(AlertTriangle) + " Send a lookalike token",
          "plain",
        ),
    );
}
function open(id) {
  dialog = id;
  modal.innerHTML = modalBody();
  if (!modal.open) modal.showModal();
  modal.querySelector("input")?.focus();
}
function close() {
  dialog = "";
  modal.close();
}
function addressDetails(b) {
  return (
    "<details><summary>Payment details " +
    icon(ChevronRight, 14) +
    "</summary><small>Balance sponsor</small><code>" +
    esc(b.sender) +
    "</code><small>Asset</small><code>" +
    esc(b.asset) +
    "</code><small>Balance ID</small><code>" +
    esc(b.id) +
    "</code></details>"
  );
}
function payment(b, i) {
  const why = b.refusal || (deadline(b) ? "expired" : "");
  const unit = b.asset.split(":")[0];
  const title =
    why === "lookalike-usdc"
      ? "Lookalike USDC"
      : why === "unsupported-asset"
        ? "Unsupported asset"
        : why
          ? "Unavailable"
          : "Circle USDC";
  const date = b.claimUntil
    ? new Date(b.claimUntil * 1000).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";
  const canReclaim = config.demo && deadline(b) && demoIds.has(b.id);
  return (
    '<article class="payment ' +
    (why ? "refused" : "") +
    '"><div class="payline">' +
    (why
      ? '<div class="warnIcon">' + icon(AlertTriangle, 21) + "</div>"
      : '<label class="tick"><input type="checkbox" data-pay="' +
        i +
        '" aria-label="Claim ' +
        esc(b.amount) +
        " USDC from " +
        short(b.sender) +
        '" ' +
        (selected.has(b.id) ? "checked" : "") +
        "></label>") +
    '<div class="paytext"><strong>' +
    title +
    "</strong><small>" +
    (b.asset === "native"
      ? "Native XLM"
      : b.asset.split(":")[1] === config.usdcIssuer
        ? "Issued by Circle"
        : "Issued by " + short(b.asset.split(":")[1]) + ", not Circle") +
    " · from " +
    short(b.sender) +
    "</small></div><b>" +
    amount(b.amount) +
    " " +
    esc(unit) +
    "</b></div>" +
    (why
      ? '<p class="warning">' +
        esc(wording(why)) +
        (why === "below-minimum"
          ? " Minimum " + usd(config.minClaimUsdc) + "."
          : "") +
        "</p>"
      : "") +
    (date
      ? '<small class="time" data-until="' +
        b.claimUntil +
        '">' +
        icon(Clock3, 14) +
        (deadline(b) ? "Closed " : "Claim by ") +
        esc(date) +
        "</small>"
      : "") +
    (canReclaim
      ? button(
          "reclaim-" + i,
          "Reclaim as test sender " + icon(ArrowRight),
          "plain",
        )
      : "") +
    addressDetails(b) +
    "</article>"
  );
}
function dashboard() {
  const { balances, state, independenceXlm: need } = inbox;
  const upgrade =
    state.exists && state.hasTrustline && need > 0 && state.usdc > 0;
  const canReview = current().length > 0 || (upgrade && independent);
  return (
    '<main class="wrap workspace"><div class="workhead"><div><div class="kicker">' +
    name[wallet.kind] +
    '</div><h2>Payment inbox</h2></div><div class="actions">' +
    button("refresh", icon(RefreshCw) + " Refresh", "outline") +
    (config.demo && wallet.kind !== "view"
      ? button("sender", icon(Plus) + " Test sender", "primary")
      : "") +
    "</div></div>" +
    (lastDemo
      ? '<div class="notice">' +
        icon(MailOpen) +
        "<div>" +
        esc(lastDemo.label) +
        " " +
        txLink(lastDemo.hash, "Receipt") +
        "</div></div>"
      : "") +
    '<div class="columns"><section><div class="panel"><div class="panelhead"><h3>Waiting for you</h3><small>' +
    balances.filter(available).length +
    " eligible</small></div>" +
    (balances.length
      ? balances.map(payment).join("")
      : '<div class="empty">' +
        icon(Inbox, 40) +
        "<h3>No pending payments</h3><p>Share your Stellar address with a sender or refresh after a payment is set aside.</p>" +
        button("copy", icon(Copy) + " Copy address", "outline") +
        "</div>") +
    "</div>" +
    (balances.length >= 200 ? "<p>Showing the latest 200 records.</p>" : "") +
    (config.demo && wallet.kind !== "view"
      ? '<div class="demoLine">' +
        icon(FlaskConical) +
        "<span>Test the issuer check with a fake payment.</span>" +
        button("fake", "Send lookalike", "plain") +
        "</div>"
      : "") +
    '</section><section><div class="panel side"><small>Selected to claim</small><h2>' +
    usd(total()) +
    "</h2>" +
    (need > 0
      ? "<fieldset><legend>Wallet setup</legend>" +
        [
          [
            "own",
            "Fund my own reserves",
            "Use a capped amount of USDC to get " +
              amount(need) +
              " XLM for reserves and future fees.",
          ],
          [
            "sponsor",
            "Stay sponsored",
            "Keep the full payment in USDC. You may need XLM to send later.",
          ],
        ]
          .map(
            ([id, title, body]) =>
              '<label class="option"><input type="radio" name="setup" value="' +
              id +
              '" ' +
              (independent === (id === "own") ? "checked" : "") +
              "><span><strong>" +
              title +
              "</strong><small>" +
              body +
              "</small></span></label>",
          )
          .join("") +
        "</fieldset>"
      : "") +
    (wallet.kind === "view"
      ? button("choose", "Connect to claim " + icon(Wallet))
      : button(
          "review",
          (current().length ? "Review claim" : "Review wallet setup") +
            " " +
            icon(ArrowRight),
          "primary",
          !canReview,
        )) +
    '<small class="secure">' +
    icon(ShieldCheck, 16) +
    " Kaabo pays the network fee</small></div>" +
    '<div class="balance"><span>In your wallet</span><strong>' +
    usd(state.usdc || 0) +
    "</strong></div>" +
    (temp()
      ? "<small>Temporary Testnet wallet. Keep this tab open. Reloading discards your key.</small>"
      : "") +
    "</section></div></main>"
  );
}
const row = (label, value) =>
  '<div class="row"><span>' +
  label +
  "</span><strong>" +
  value +
  "</strong></div>";
const labels = {
  beginSponsoringFutureReserves: "Start reserve sponsorship",
  createAccount: "Create your Stellar account",
  changeTrust: "Activate Circle USDC",
  claimClaimableBalance: "Claim a payment",
  endSponsoringFutureReserves: "Finish reserve setup",
  pathPaymentStrictReceive: "Exchange USDC for XLM",
  revokeAccountSponsorship: "Take over the account reserve",
  revokeTrustlineSponsorship: "Take over the USDC reserve",
};
function review() {
  const s = plan.summary,
    swap = s.swap;
  const after = (inbox.state.usdc || 0) + s.claimUsdc;
  return (
    '<main class="wrap narrow">' +
    button("back", icon(ArrowLeft) + " Inbox", "plain") +
    '<h2>Review before signing</h2><section class="panel review">' +
    '<div class="panelhead"><span>' +
    name[wallet.kind] +
    "</span><code>" +
    short(wallet.address) +
    "</code></div>" +
    row("Wallet balance", usd(inbox.state.usdc || 0)) +
    row(
      s.claims + " payment" + (s.claims === 1 ? "" : "s"),
      "+" + usd(s.claimUsdc),
    ) +
    (swap
      ? row(
          "Swapped for XLM",
          "−" + usd(swap.cost) + " <small>(at most " + bound(swap.swapMax, "ceil") + ")</small>",
        ) +
        row("XLM received", "+" + amount(swap.xlm) + " XLM") +
        "<p>Your wallet will cover its own reserves and have 0.1 XLM more for fees. The exchange may use your existing balance.</p>"
      : "") +
    '<div class="result">' +
    row(
      swap ? "Estimated USDC balance" : "New USDC balance",
      usd(after - (swap?.cost || 0)),
    ) +
    (swap
      ? "<small>At least " +
        bound(after - swap.swapMax, "floor") + " USDC" +
        " after this exchange.</small>"
      : "") +
    "</div>" +
    '<div class="notice">' +
    icon(ShieldCheck, 22) +
    "<span><strong>Kaabo pays the network fee.</strong> Your wallet may show a maximum of " +
    amount(plan.fee) +
    " XLM. This is charged to the sponsor.</span></div>" +
    "<details><summary>" +
    s.operations.length +
    " operations · one transaction " +
    icon(ChevronRight) +
    "</summary><ol>" +
    s.operations
      .map((op) => "<li>" + esc(labels[op] || op) + "</li>")
      .join("") +
    "</ol><small>Recipient</small><code>" +
    esc(wallet.address) +
    "</code><small>Fee sponsor</small><code>" +
    esc(s.feePaidBy) +
    "</code><small>Transaction hash</small><code>" +
    plan.hash +
    "</code></details>" +
    button(
      "sign",
      icon(LockKeyhole) +
        (temp() ? "Sign with test wallet" : "Sign with " + name[wallet.kind]),
    ) +
    '<small class="secure" id="expiry"></small></section></main>'
  );
}
function done() {
  const { hash, summary: s, unknown, balance } = receipt;
  return (
    '<main class="wrap narrow"><section class="panel done"><div class="seal">' +
    icon(unknown ? Clock3 : Check, 38) +
    '</div><div class="kicker">' +
    net.name +
    " · " +
    short(wallet.address) +
    "</div><h2>" +
    (unknown
      ? "Confirmation pending"
      : s.claims
        ? "Payment claimed"
        : "Wallet ready") +
    "</h2>" +
    (unknown
      ? "<p>We lost contact during submission. Check this exact transaction before trying again. It may already have settled.</p>"
      : "<p>" +
        (s.claims ? usd(s.claimUsdc) + " claimed. " : "") +
        (s.swap
          ? "Your wallet now covers its reserves."
          : s.createsAccount || s.addsTrustline
            ? "Kaabo is covering your new reserves."
            : "The payment is in your wallet.") +
        "</p>" +
        (balance != null ? row("Wallet balance", usd(balance)) : "") +
        (s.swap ? row("XLM received", amount(s.swap.xlm) + " XLM") : "") +
        row("Network fee", "Paid by Kaabo")) +
    '<div class="receipt">' +
    txLink(hash, "Inspect on Stellar") +
    "</div>" +
    (unknown ? button("check", "Check confirmation " + icon(RefreshCw)) : "") +
    button(
      "again",
      "Back to inbox " + icon(ArrowRight),
      unknown ? "outline" : "primary",
    ) +
    "</section></main>"
  );
}
function tick() {
  const el = document.querySelector("#expiry");
  if (el && plan) {
    const remaining = plan.expiry - now();
    el.textContent =
      remaining > 0
        ? "Review valid for " +
          Math.floor(remaining / 60) +
          "m " +
          (remaining % 60) +
          "s"
        : "Review expired. Go back for a new quote.";
    if (remaining <= 0)
      document.querySelector('[data-act="sign"]').disabled = true;
  }
  if (
    !busy &&
    !dialog &&
    !plan &&
    !receipt &&
    inbox &&
    [...document.querySelectorAll("[data-until]")].some(
      (el) =>
        Number(el.dataset.until) <= now() && !el.textContent.includes("Closed"),
    )
  ) {
    selected = new Set(current().map((b) => b.id));
    render();
  }
}
function render() {
  document.title =
    (receipt ? "Receipt" : plan ? "Review" : wallet ? "Inbox" : "Kaabo") +
    " · " +
    (config?.demo ? "Stellar Testnet" : "Stellar");
  const alert = error
    ? '<div class="wrap error" role="alert">' +
      icon(AlertTriangle) +
      "<span>" +
      esc(error) +
      "</span>" +
      button("clear", icon(X), "plain") +
      "</div>"
    : "";
  if (!config) {
    root.innerHTML =
      alert +
      '<div class="loading">' +
      button("retry", "Retry connection") +
      "</div>";
    return;
  }
  root.innerHTML =
    header() +
    alert +
    (receipt ? done() : plan ? review() : inbox ? dashboard() : home()) +
    footer();
  tick();
  if (
    !wallet &&
    config.demo &&
    window.matchMedia("(max-width:740px)").matches
  ) {
    const h = root.querySelector(".connect");
    h.setAttribute("aria-label", "Connect wallet");
  }
  if (busy) {
    for (const btn of root.querySelectorAll("button,input"))
      btn.disabled = true;
    root.insertAdjacentHTML(
      "beforeend",
      '<div class="busy" role="status">' +
        icon(LoaderCircle, 24) +
        "<span>" +
        esc(busy) +
        "</span></div>",
    );
  }
}
function progress(label) {
  busy = label;
  render();
}
async function run(label, task, top = true) {
  if (busy) return;
  close();
  error = "";
  progress(label);
  try {
    await task();
  } catch (e) {
    error = wording(e);
  } finally {
    busy = "";
    render();
    if (top || error) window.scrollTo(0, 0);
  }
}
async function init() {
  const c = await api("config");
  net = checkNetwork(c);
  config = c;
}
async function start(kind, address) {
  const w = kind === "view" ? { kind, address } : await connect(kind, config);
  if (!StrKey.isValidEd25519PublicKey(w.address)) throw Error("bad-address");
  if (
    kind !== "view" &&
    wallet?.kind === "view" &&
    w.address !== wallet.address
  )
    throw Error("account-changed");
  wallet = w;
  inbox = null;
  receipt = null;
  plan = null;
  lastDemo = null;
  independent = true;
  demoIds.clear();
  progress("Checking your address on Stellar…");
  try {
    await read(true);
  } catch (e) {
    wallet = null;
    throw e;
  }
}
async function park(route, params, label) {
  const before = new Set(inbox.balances.map((b) => b.id));
  const result = await api("demo/" + route, { ...auth(), ...params });
  lastDemo = { label, hash: result.hash };
  progress("Finding it on the Stellar ledger…");
  await read(true);
  if (route === "park")
    for (const b of inbox.balances)
      if (!before.has(b.id) && b.sender === result.sender) demoIds.add(b.id);
}
async function prepare() {
  const ids = current().map((b) => b.id);
  const result = await api("activate", {
    ...auth(),
    balanceIds: ids,
    independent,
  });
  plan = inspect(config, wallet.address, inbox, ids, independent, result);
}
async function check() {
  const res = await fetch(net.horizon + "/transactions/" + receipt.hash, {
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) return;
  const tx = await res.json();
  if (tx.hash !== receipt.hash) return;
  if (tx.successful === false) {
    receipt = null;
    await read(true);
    throw Error("ledger-refused");
  }
  if (tx.successful === true) {
    receipt.unknown = false;
    await read(true);
    receipt.balance = inbox.state.usdc;
  }
}
async function sign() {
  if (plan.expiry <= now()) throw Error("stale-transaction");
  const signed = await wallet.sign(plan.xdr);
  checkSignature(signed, plan, wallet.address);
  if (plan.expiry <= now()) throw Error("stale-transaction");
  const { hash, summary } = plan;
  progress("Submitting to Stellar…");
  try {
    const result = await api("submit", { ...auth(), signed });
    if (result.hash !== hash) throw Error("request-failed");
  } catch (e) {
    plan = null;
    if (
      /^(already-claimed|not-claimable-now|sponsor-unfunded|missing-recipient-signature|transaction-changed|unreadable-transaction|swap-above-cap|stale-transaction|ledger-refused)\b/.test(
        e.message,
      )
    )
      throw e;
    receipt = { unknown: true, hash, summary };
    return;
  }
  receipt = { hash, summary };
  plan = null;
  try {
    await read(true);
    receipt.balance = inbox.state.usdc;
  } catch {
    inbox = null;
  }
}
document.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn || busy || btn.disabled) return;
  const action = btn.dataset.act;
  switch (action) {
    case "retry":
      return run("Opening Kaabo…", init);
    case "clear":
      error = "";
      return render();
    case "close":
      return close();
    case "choose":
    case "lookup":
    case "account":
    case "proof":
    case "help":
      return open(action);
    case "sender":
      return open("demo");
    case "copy":
      return navigator.clipboard.writeText(wallet.address).then(
        () => toast("Address copied"),
        () => toast("Select the address in your wallet details to copy it."),
      );
    case "disconnect":
      return run("Disconnecting…", async () => {
        const old = wallet;
        wallet = inbox = plan = receipt = lastDemo = null;
        selected.clear();
        demoIds.clear();
        await old.disconnect?.();
      });
    case "try":
      return run("Creating a temporary wallet…", async () => {
        await start("demo");
        progress("A stranger is buying 5 test USDC and setting it aside for you…");
        await park("park", { amount: 5 }, "5 test USDC sent to this address.");
      });
    case "demo":
    case "metamask":
    case "varial":
      return run("Connecting to " + name[action] + "…", () => start(action));
    case "refresh":
    case "again":
    case "back":
      return run("Reading your inbox…", async () => {
        await read(action === "again");
        plan = receipt = null;
        lastDemo = null;
      });
    case "fake":
      return run("Sending a lookalike token…", () =>
        park("lookalike", {}, "A test token from a different issuer was sent."),
      );
    case "review":
      return run("Checking payments and pricing…", prepare);
    case "sign":
      return run(
        temp()
          ? "Signing with the temporary key…"
          : "Confirm in " + name[wallet.kind] + "…",
        sign,
      );
    case "check":
      return run("Checking the transaction hash…", check);
  }
  if (action.startsWith("reclaim-")) {
    const b = inbox.balances[Number(action.split("-")[1])];
    if (demoIds.has(b.id) && deadline(b))
      return run("Reclaiming as the test sender…", () =>
        park(
          "reclaim",
          { balanceId: b.id },
          "The expired payment returned to the test sender.",
        ),
      );
  }
});
document.addEventListener("change", (e) => {
  if (busy) return;
  const input = e.target;
  if (input.dataset.pay !== undefined) {
    const b = inbox.balances[Number(input.dataset.pay)];
    if (!available(b)) return render();
    if (!input.checked) selected.delete(b.id);
    else if (selected.size >= 10) toast(wording("limit"));
    else selected.add(b.id);
  } else if (input.name === "setup") independent = input.value === "own";
  else return;
  render();
  root
    .querySelector(
      input.name === "setup"
        ? '[value="' + input.value + '"]'
        : '[data-pay="' + input.dataset.pay + '"]',
    )
    ?.focus({ preventScroll: true });
});
modal.addEventListener("submit", (e) => {
  e.preventDefault();
  const values = new FormData(e.target);
  if (e.target.id === "lookup")
    return run("Checking address…", () =>
      start("view", values.get("address").trim()),
    );
  const value = Number(values.get("value"));
  run("Sending test payment…", () =>
    park(
      "park",
      { amount: value, expiresIn: Number(values.get("duration")) },
      usd(value) + " sent by the test sender.",
    ),
  );
});
modal.addEventListener("close", () => {
  dialog = "";
});
modal.addEventListener("click", (e) => {
  if (e.target === modal) {
    const b = modal.getBoundingClientRect();
    if (
      e.clientX < b.left ||
      e.clientX > b.right ||
      e.clientY < b.top ||
      e.clientY > b.bottom
    )
      close();
  }
});
setInterval(tick, 1000);
init()
  .catch((e) => (error = wording(e)))
  .finally(render);
