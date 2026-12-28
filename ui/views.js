import {
  amount,
  bound,
  button,
  esc,
  icon,
  labels,
  name,
  row,
  short,
  txLink,
  usd,
} from "./html.js";
import { wording } from "./refusals.js";
import {
  sponsored,
  exact,
  available,
  current,
  deadline,
  demoIds,
  st,
  temp,
  total,
} from "./state.js";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  Clock3,
  Copy,
  ExternalLink,
  FlaskConical,
  Inbox,
  LockKeyhole,
  Link2,
  LogOut,
  Mail,
  MailOpen,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Wallet,
  X,
} from "lucide";
export function header() {
  return (
    '<header><div class="wrap nav"><div class="brand"><img src="/mark.svg" alt="">Kaabo</div><nav>' +
    button("help", "How it works", "plain") +
    button("proof", "On-chain proof", "plain proofLink") +
    '</nav><div class="network ' +
    (st.config?.demo ? "" : "live") +
    '"><i></i>Stellar ' +
    (st.config?.demo ? "Testnet" : "Mainnet") +
    "</div>" +
    (st.wallet
      ? button(
          "account",
          icon(Wallet) + short(st.wallet.address),
          "outline account",
        )
      : button("choose", "Connect wallet " + icon(Wallet), "outline connect")) +
    "</div></header>"
  );
}

export function home() {
  if (st.request) return requestLanding();
  return (
    '<main class="wrap home"><section><div class="kicker"><span></span> USDC on Stellar</div><h1>Your Stellar<br><em>inbox.</em></h1><p class="lead">Find USDC that MetaMask doesn’t show yet. Claim it with one signature, or send to a fresh Stellar address.</p><div class="actions">' +
    (st.config.demo
      ? button("try", "Try with 5 test USDC " + icon(ArrowRight, 21)) +
        button("varial", icon(Wallet, 20) + " Connect Varial", "outline")
      : button("metamask", "Connect MetaMask " + icon(ArrowRight, 21)) +
        button("connect-send", icon(Send) + " Send USDC", "outline")) +
    '</div><div class="hint">' +
    icon(ShieldCheck, 18) +
    (st.config.demo
      ? "Free test funds · Wallet lasts until reload"
      : "No XLM needed to start · Kaabo pays the network fee") +
    '</div></section><div class="art"><img src="/post.jpg" alt="A green swallow bringing a sealed letter over the hills at sunrise"></div></main>'
  );
}

export function footer() {
  return (
    '<footer class="wrap"><span>' +
    icon(Mail, 17) +
    " Kaabo <i>means welcome in Yoruba.</i></span>" +
    (st.wallet
      ? button("help", "How it works", "plain")
      : button("lookup", icon(Search, 16) + " Check an address", "plain")) +
    button("proof", "View ledger proof " + icon(ArrowUpRight, 15), "plain") +
    "</footer>"
  );
}

export function modalBody() {
  const head = (title, body) =>
    '<div class="dialogHead"><h2 id="modal-title">' +
    title +
    "</h2>" +
    button("close", icon(X, 22), "plain") +
    "</div>" +
    body;
  if (st.dialog === "connect-send" && !st.config.demo)
    return head(
      "Send USDC",
      "<p>Connect the wallet you want to pay from. You’ll review the amount and recipient before you sign.</p>" +
        button(
          "send-metamask",
          icon(Wallet) + " MetaMask " + icon(ChevronRight),
          "choice",
        ) +
        button(
          "send-varial",
          icon(Wallet) + " Varial (Freighter) " + icon(ChevronRight),
          "choice",
        ),
    );
  if (st.dialog === "request") {
    const isLocal =
      location.hostname === "127.0.0.1" || location.hostname === "localhost";
    const linkHint = isLocal
      ? "Local links work on this computer only. Keep temporary wallet tabs open."
      : temp()
        ? "Share this link with any sender. Keep this temporary wallet tab open to claim."
        : "Share this link with any sender. Opening it only fills in the form.";
    return head(
      "Request USDC",
      `<p>Share your public address and an optional amount. The sender will check the route and approve the payment.</p>
 <form id="request-form"><label>Amount in USDC (optional)<input inputmode="decimal" autocomplete="off" name="ask" placeholder="20"></label>
 <small>Recipient · ${st.net.name}</small><code>${esc(st.wallet.address)}</code>
 <small>${linkHint}</small>
 <button class="primary">Create link ${icon(Link2)}</button><div id="request-url" role="status"></div></form>`,
    );
  }
  if (st.dialog === "choose")
    return head(
      "Connect a wallet",
      "<p>" +
        (st.config.demo
          ? "This app is running on Stellar Testnet. MetaMask supports Stellar mainnet only."
          : "Connecting reads your Stellar inbox. It does not authorize a transaction.") +
        "</p>" +
        (st.config.demo && st.wallet?.kind !== "view"
          ? button(
              "demo",
              icon(FlaskConical) +
                " Temporary Testnet wallet " +
                icon(ChevronRight),
              "choice",
            ) +
            "<small>New disposable key in memory. Closing or reloading loses access. Free test assets only.</small>"
          : st.config.demo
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
  if (st.dialog === "lookup")
    return head(
      "Check an address",
      "<p>Read a public Stellar inbox on " +
        st.net.name +
        '. Only the owner can sign.</p><form id="lookup"><label>Stellar address<input name="address" spellcheck="false" autocomplete="off" maxlength="56" placeholder="G…" required></label><button class="primary">Search inbox ' +
        icon(ArrowRight) +
        "</button></form>",
    );
  if (st.dialog === "account")
    return head(
      name[st.wallet.kind],
      "<small>Stellar " +
        st.net.name +
        "</small><code>" +
        esc(st.wallet.address) +
        "</code>" +
        button("copy", icon(Copy) + " Copy address", "outline") +
        "<p>" +
        (temp()
          ? "Disconnecting, reloading or closing this tab permanently discards access to this test wallet."
          : "This disconnects your view in Kaabo.") +
        "</p>" +
        button("disconnect", icon(LogOut) + " Disconnect", "plain"),
    );
  if (st.dialog === "help")
    return head(
      "How it works",
      [
        [
          "Send by address",
          "Choose Send USDC from your inbox. Enter a Stellar address to see whether the money will arrive directly or wait for pickup. You can take back an expired payment from your outbox.",
        ],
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
  if (st.dialog === "proof")
    return head(
      "Mainnet receipts",
      "<p>Four public Stellar records from 20 December 2026, all signed in MetaMask. A brand-new MetaMask account with no XLM was paid, claimed with one signature, was paid again directly, then sent on its own.</p>" +
        [
          [
            "1 USDC parked for a new address",
            "e93caad7c7be275982acbc2e38ced22273460b825778bfcc7e01747ed9925ace",
          ],
          [
            "One signature · account, USDC, claim, own 1.6 XLM",
            "1a826a9062c61b35483e63961c3c46a6a5d0fd02c35a3cea290dd9e2e4f5f1ed",
          ],
          [
            "Next payment sent directly · 0.25 USDC",
            "aa6b10d375a9df339b0cd557b8fd01fdf464462e79a604c4353ee0d5407e1df3",
          ],
          [
            "First payment without Kaabo",
            "759c366295420e7f8c26452e0d7772f2bafedf21062c01d00780876d8fb7f066",
          ],
        ]
          .map(
            ([title, hash]) =>
              '<a class="choice" target="_blank" rel="noopener" href="https://stellar.expert/explorer/public/tx/' +
              hash +
              '">' +
              title +
              icon(ExternalLink) +
              "</a>",
          )
          .join(""),
    );
  if (st.dialog === "demo")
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

export function addressDetails(b) {
  return (
    "<details><summary>Payment details " +
    icon(ChevronRight, 14) +
    "</summary><small>Sender</small><code>" +
    esc(b.sender) +
    "</code><small>Asset</small><code>" +
    esc(b.asset) +
    "</code><small>Balance ID</small><code>" +
    esc(b.id) +
    "</code></details>"
  );
}

export function payment(b, i) {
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
  const canReclaim = st.config.demo && deadline(b) && demoIds.has(b.id);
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
        (st.selected.has(b.id) ? "checked" : "") +
        "></label>") +
    '<div class="paytext"><strong>' +
    title +
    "</strong><small>" +
    (b.asset === "native"
      ? "Native XLM"
      : b.asset.split(":")[1] === st.config.usdcIssuer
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
        esc(wording(why, st.config)) +
        (why === "below-minimum"
          ? " Minimum " + usd(st.config.minClaimUsdc) + "."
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

export function dashboard() {
  const { balances, state, independenceXlm: need } = st.inbox;
  const upgrade =
    state.exists && state.hasTrustline && need > 0 && state.usdc > 0;
  const canReview = current().length > 0 || (upgrade && st.independent);
  return (
    '<main class="wrap workspace"><div class="workhead"><div><div class="kicker">' +
    name[st.wallet.kind] +
    '</div><h2>Payment inbox</h2></div><div class="actions">' +
    button("refresh", icon(RefreshCw) + " Refresh", "outline") +
    (st.wallet.kind !== "view"
      ? button("request", icon(Link2) + " Request", "outline")
      : "") +
    (st.config.demo && st.wallet.kind !== "view"
      ? button("sender", icon(Plus) + " Test sender", "outline")
      : "") +
    (st.wallet.kind !== "view"
      ? button("send-page", icon(Send) + " Send USDC", "primary")
      : "") +
    "</div></div>" +
    (st.request
      ? '<div class="notice">' +
        icon(Link2) +
        "<div>Payment request for " +
        short(st.request.to) +
        ". Claim test funds, then choose Send USDC to review it.</div></div>"
      : "") +
    (st.lastDemo
      ? '<div class="notice">' +
        icon(MailOpen) +
        "<div>" +
        esc(st.lastDemo.label) +
        " " +
        txLink(st.lastDemo.hash, "Receipt") +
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
    (st.config.demo && st.wallet.kind !== "view"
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
          // On mainnet every wallet leaves independent, so there is no choice to show.
          .filter(([id]) => id === "own" || !st.config.requireIndependence)
          .map(
            ([id, title, body]) =>
              '<label class="option"><input type="radio" name="setup" value="' +
              id +
              '" ' +
              (st.independent === (id === "own") ? "checked" : "") +
              "><span><strong>" +
              title +
              "</strong><small>" +
              body +
              "</small></span></label>",
          )
          .join("") +
        "</fieldset>"
      : "") +
    (st.wallet.kind === "view"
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

export function review() {
  if (st.plan.summary.kind) return outgoingReview();
  const s = st.plan.summary,
    swap = s.swap;
  const after = (st.inbox.state.usdc || 0) + s.claimUsdc;
  return (
    '<main class="wrap narrow">' +
    button("back", icon(ArrowLeft) + " Inbox", "plain") +
    '<h2>Review before signing</h2><section class="panel review">' +
    '<div class="panelhead"><span>' +
    name[st.wallet.kind] +
    "</span><code>" +
    short(st.wallet.address) +
    "</code></div>" +
    row("Wallet balance", usd(st.inbox.state.usdc || 0)) +
    row(
      s.claims + " payment" + (s.claims === 1 ? "" : "s"),
      "+" + usd(s.claimUsdc),
    ) +
    (swap
      ? row(
          "Swapped for XLM",
          "−" +
            usd(swap.cost) +
            " <small>(at most " +
            bound(swap.swapMax, "ceil") +
            ")</small>",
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
        bound(after - swap.swapMax, "floor") +
        " USDC" +
        " after this exchange.</small>"
      : "") +
    "</div>" +
    '<div class="notice">' +
    icon(ShieldCheck, 22) +
    "<span><strong>Kaabo pays the network fee.</strong> Your wallet may show a maximum of " +
    amount(st.plan.fee) +
    " XLM. This is charged to Kaabo.</span></div>" +
    "<details><summary>" +
    s.operations.length +
    " operations · one transaction " +
    icon(ChevronRight) +
    "</summary><ol>" +
    s.operations
      .map((op) => "<li>" + esc(labels[op] || op) + "</li>")
      .join("") +
    "</ol><small>Recipient</small><code>" +
    esc(st.wallet.address) +
    "</code><small>Fee paid by</small><code>" +
    esc(s.feePaidBy) +
    "</code><small>Transaction hash</small><code>" +
    st.plan.hash +
    "</code></details>" +
    button(
      "sign",
      icon(LockKeyhole) +
        (temp()
          ? "Sign with test wallet"
          : "Sign with " + name[st.wallet.kind]),
    ) +
    '<small class="secure" id="expiry"></small></section></main>'
  );
}

export function done() {
  if (st.receipt.summary.kind) return outgoingReceipt();
  const { hash, summary: s, unknown, balance } = st.receipt;
  return (
    '<main class="wrap narrow"><section class="panel done"><div class="seal">' +
    icon(unknown ? Clock3 : Check, 38) +
    '</div><div class="kicker">' +
    st.net.name +
    " · " +
    short(st.wallet.address) +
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
        (s.independent
          ? "Your wallet now covers its reserves."
          : st.receipt.after?.accountSponsoredByUs ||
              st.receipt.after?.trustlineSponsoredByUs
            ? "Kaabo is covering your reserves."
            : "The payment is in your wallet.") +
        "</p>" +
        walletDelta(st.receipt) +
        (s.swap ? row("XLM received", amount(s.swap.xlm) + " XLM") : "") +
        row("Network fee", "Paid by Kaabo")) +
    (!unknown && s.independent && st.receipt.after && !temp()
      ? '<div class="notice">You can now send without Kaabo. Open ' +
        esc(name[st.wallet.kind]) +
        " to pay from your own wallet.</div>"
      : "") +
    '<div class="receipt">' +
    txLink(hash, "Inspect on Stellar") +
    "</div>" +
    (!unknown
      ? button("send-page", icon(Send) + " Send USDC", "primary")
      : "") +
    (unknown ? button("check", "Check confirmation " + icon(RefreshCw)) : "") +
    button("again", "Back to inbox " + icon(ArrowRight), "outline") +
    "</section></main>"
  );
}

const dateTime = (t) =>
  new Date(t * 1000).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "long",
  });
function routeMessage(reason) {
  switch (reason) {
    case "ready":
      return [
        "Direct payment",
        "This wallet accepts Circle USDC. The payment goes straight to the recipient with no claim step.",
      ];
    case "no-account":
      return [
        "Park for pickup",
        "This address has no Stellar account yet. Kaabo will set the USDC aside until the recipient claims it or the window closes.",
      ];
    case "no-trustline":
      return [
        "Park for pickup",
        "This account has not activated USDC. Kaabo will set the payment aside so the recipient can activate and claim it together.",
      ];
    default:
      return ["Payment unavailable", wording(reason, st.config)];
  }
}

export function routePreview() {
  const d = st.draft;
  if (d.checking)
    return (
      '<div class="route checking">' +
      icon(RefreshCw) +
      " Checking the recipient on Stellar…</div>"
    );
  if (!d.reason)
    return "<small>We’ll check how this address can receive USDC.</small>";
  const [title, description] = routeMessage(d.reason);
  const sign =
    d.route === "park" ? Clock3 : d.route === "direct" ? Check : AlertTriangle;
  return (
    '<div class="route ' +
    (d.route === "park"
      ? "parked"
      : d.route === "direct"
        ? "direct"
        : "blocked") +
    '">' +
    icon(sign, 21) +
    "<div><strong>" +
    title +
    "</strong><small>" +
    esc(description) +
    "</small>" +
    (d.reason === "horizon-unavailable"
      ? button("retry-route", "Check again", "plain")
      : "") +
    "</div></div>"
  );
}

export function outbox() {
  if (st.outboxError)
    return '<p role="alert">We couldn’t refresh the outbox. Please try again.</p>';
  if (!st.outbox?.length)
    return (
      '<div class="empty"><div class="postmark">' +
      icon(MailOpen, 31) +
      "</div><h3>No parked payments</h3><p>Payments waiting for pickup appear here. Once a claim window closes, you can take the money back.</p></div>"
    );
  return st.outbox
    .map((p) => {
      const ready = p.status === "reclaimable";
      return (
        '<article class="outgoing" data-id="' +
        esc(p.id) +
        '"><div class="row"><strong>' +
        exact(p.amount) +
        ' USDC</strong><span class="tag ' +
        (ready ? "ready" : "") +
        '">' +
        (ready ? "Expired" : "Waiting") +
        "</span></div>" +
        "<details><summary>To " +
        short(p.to) +
        " " +
        icon(ChevronRight, 16) +
        "</summary><code>" +
        esc(p.to) +
        "</code><small>Balance ID</small><code>" +
        esc(p.id) +
        "</code></details>" +
        (p.claimUntil
          ? '<small class="time">' +
            icon(Clock3, 15) +
            (ready ? "Expired " : "Claim by ") +
            esc(dateTime(p.claimUntil)) +
            "</small>"
          : "") +
        (ready
          ? button(
              "take-" + esc(p.id),
              "Take back " + icon(ArrowLeft),
              "outline",
            )
          : "") +
        "</article>"
      );
    })
    .join("");
}

export function senderPage() {
  const d = st.draft;
  const options = [
    [30, "30 seconds · test expiry"],
    [3600, "1 hour"],
    [86400, "1 day"],
    [604800, "7 days"],
    [2592000, "30 days"],
  ].filter(
    ([t]) => t >= st.config.minExpirySeconds && t <= st.config.maxExpirySeconds,
  );
  return `<main class="wrap workspace sending">
 <div class="workhead"><div><div class="kicker">${esc(name[st.wallet.kind])}</div><h2>Send USDC</h2></div>${button("inbox", icon(Inbox) + " Inbox", "outline")}</div>
 <div class="columns"><section>
 <form id="payment" class="panel compose">
 <div class="row from"><span>From ${short(st.wallet.address)}</span><strong>${exact(st.inbox?.state.usdc || 0)} USDC</strong></div>
 ${temp() ? '<aside class="try-address">' + icon(FlaskConical, 21) + '<div><strong>Need a fresh address?</strong><small>Open a second wallet, copy its address and paste it below. Keep both tabs open.</small><a href="/?recipient=demo" target="_blank" rel="noopener noreferrer">Open recipient wallet ' + icon(ArrowUpRight, 16) + "</a></div></aside>" : ""}
 ${sponsored() ? '<div class="notice"><div>Your reserves are still sponsored. Fund them from your USDC before sending.' + button("upgrade-sender", "Review wallet setup " + icon(ArrowRight), "plain") + "</div></div>" : ""}
 <label>Recipient’s Stellar address<textarea rows="2" name="to" autocomplete="off" autocorrect="off" spellcheck="false" autocapitalize="off" placeholder="G…" required>${esc(d.to)}</textarea></label>
 <div id="routing" aria-live="polite">${routePreview()}</div>
 <div class="send-value"><label>Amount<input name="amount" value="${esc(d.amount)}" placeholder="0.00" inputmode="decimal" autocomplete="off" required aria-describedby="amount-issue"></label><span>USDC</span></div>
 <small id="amount-issue" role="alert"></small>
 <div id="window" ${d.route === "park" ? "" : "hidden"}><label>Claim window<select name="window">${options.map(([n, t]) => '<option value="' + n + '" ' + (d.seconds === n ? "selected" : "") + ">" + t + "</option>").join("")}</select></label>
 <small>Minimum ${exact(st.config.minClaimUsdc)} USDC. If unclaimed, take it back from your outbox after expiry.</small></div>
 <button class="primary" id="review-payment" disabled>Review payment ${icon(ArrowRight)}</button>
 <small class="secure">${icon(ShieldCheck, 16)} Kaabo pays the network fee</small></form>
 </section>
 <section class="panel outbox"><div class="panelhead"><h3>Outbox</h3>${button("reload-outbox", icon(RefreshCw, 16) + " Refresh", "plain")}</div><div id="outgoing" aria-live="polite">${outbox()}</div></section>
 </div></main>`;
}

function outgoingReview() {
  const s = st.plan.summary;
  const back = s.kind === "reclaim",
    park = s.route === "park";
  const title = back
    ? "Take back USDC?"
    : park
      ? "Park this payment?"
      : "Send directly?";
  return `<main class="wrap narrow">
 ${button("edit", icon(ArrowLeft) + " Back to send", "plain")}
 <h2>${title}</h2><section class="panel review">
 <div class="panelhead"><span>${esc(name[st.wallet.kind])}</span><code>${short(st.wallet.address)}</code></div>
 <div class="send-total">${back ? "+" : "−"}${exact(s.amount)} USDC</div>
 <small>${back ? "Originally set aside for" : "Recipient"}</small><code>${esc(s.to)}</code>
 ${back ? "<p>The claim window closed. This payment will return to your wallet.</p><small>Balance ID</small><code>" + esc(s.balanceId) + "</code>" : routePreview()}
 ${park ? "<p>Recipient can claim before <strong>" + esc(dateTime(s.expiresAt)) + "</strong>. After that, only you can take it back. Kaabo covers the 1 XLM reserve until then.</p>" : ""}
 <div class="notice">${icon(ShieldCheck, 22)}<span><strong>Kaabo pays the network fee.</strong> Your wallet may show a maximum of ${amount(st.plan.fee)} XLM.</span></div>
 <details><summary>Transaction details ${icon(ChevronRight)}</summary><ol>${s.operations.map((o) => "<li>" + esc(o) + "</li>").join("")}</ol><small>Sender</small><code>${esc(st.wallet.address)}</code><small>Fee paid by</small><code>${esc(s.feePaidBy ?? st.config.sponsor)}</code>${park ? "<small>Reserve carried by</small><code>" + esc(s.reserveCarriedBy ?? st.config.sponsor) + "</code>" : ""}<small>Transaction hash</small><code>${st.plan.hash}</code></details>
 ${button("sign", icon(LockKeyhole) + (temp() ? "Sign with test wallet" : "Sign with " + name[st.wallet.kind]))}
 <small class="secure" id="expiry"></small></section></main>`;
}

function outgoingReceipt() {
  const { summary: s, hash, unknown } = st.receipt;
  const back = s.kind === "reclaim",
    park = s.route === "park";
  const title = unknown
    ? "Confirmation pending"
    : back
      ? "Payment returned"
      : park
        ? "Ready to claim"
        : "Payment delivered";
  return `<main class="wrap narrow"><section class="panel done">
 <div class="seal">${icon(unknown || park ? Clock3 : Check, 38)}</div>
 <div class="kicker">${esc(st.net.name)} · ${short(st.wallet.address)}</div><h2>${title}</h2>
 <div class="send-total">${exact(s.amount)} USDC</div>
 <p>${unknown ? "Check this transaction before doing anything else. It might already have settled." : back ? "The expired payment is back in your wallet." : park ? "Tell the recipient to refresh their Kaabo inbox and claim before " + esc(dateTime(s.expiresAt)) + ". No claim link is needed." : "Sent directly to the recipient. No claim is needed."}</p>
 <small>${back ? "Original recipient" : "Recipient"}</small><code>${esc(s.to)}</code>
 <div class="receipt">${txLink(hash, "Inspect on Stellar")}</div>
 ${unknown ? button("check", "Check confirmation " + icon(RefreshCw)) : ""}
 ${button("outbox", park ? "View outbox" : "Back to send", unknown ? "outline" : "primary")}
 ${button("inbox", "Back to inbox", "plain")}
 </section></main>`;
}

function walletDelta({ before, after }) {
  if (!before || !after)
    return "<p>Refresh your inbox to confirm the new wallet balance.</p>";
  const locked =
    (after.accountSponsoredByUs ? 1 : 0) +
    (after.trustlineSponsoredByUs ? 0.5 : 0);
  return (
    '<div class="delta"><small>Wallet · before → after</small>' +
    row("USDC", exact(before.usdc || 0) + " → " + exact(after.usdc || 0)) +
    (after.spareXlm != null
      ? row(
          "Spendable XLM",
          exact(before.spareXlm || 0) + " → " + exact(after.spareXlm),
        )
      : "") +
    row("Kaabo reserve locked", exact(locked) + " XLM") +
    "<small>For this account and USDC trustline only.</small></div>"
  );
}

function requestLanding() {
  const { to, amount } = st.request;
  return `<main class="wrap narrow"><section class="panel review">
 <div class="kicker">${icon(Link2)} USDC request · ${st.net.name}</div>
 <h2>${amount ? exact(amount) + " USDC" : "Send USDC"}</h2><small>Requested for</small><code>${esc(to)}</code>
 <p>Verify the address with the recipient. You can edit the amount before signing.</p>
 ${st.config.demo ? button("try", "Try with 5 test USDC " + icon(ArrowRight)) : button("send-metamask", "Connect MetaMask " + icon(Wallet))}
 ${button("send-varial", "Connect Varial", "outline")}
 ${button("cancel-request", "Dismiss request", "plain")}</section></main>`;
}
