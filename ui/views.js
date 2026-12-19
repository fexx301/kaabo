import { amount, bound, button, esc, icon, labels, name, row, short, txLink, usd } from "./html.js";
import { wording } from "./refusals.js";
import { available, current, deadline, demoIds, st, temp, total } from "./state.js";
import { AlertTriangle, ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronRight, Clock3, Copy, ExternalLink, FlaskConical, Inbox, LockKeyhole, LogOut, Mail, MailOpen, Plus, RefreshCw, Search, Send, ShieldCheck, Wallet, X } from "lucide";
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
  return (
    '<main class="wrap home"><section><div class="kicker"><span></span> USDC on Stellar</div><h1>Your Stellar<br><em>inbox.</em></h1><p class="lead">Find USDC waiting for you, even when your wallet shows zero. Claim it with one signature.</p><div class="actions">' +
    (st.config.demo
      ? button("try", "Try with 5 test USDC " + icon(ArrowRight, 21)) +
        button("varial", icon(Wallet, 20) + " Connect Varial", "outline")
      : button("metamask", "Connect MetaMask " + icon(ArrowRight, 21)) +
        button("lookup", icon(Search) + " Look up address", "outline")) +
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
    "</summary><small>Balance sponsor</small><code>" +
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
        esc(wording(why)) +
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
    (st.config.demo && st.wallet.kind !== "view"
      ? button("sender", icon(Plus) + " Test sender", "primary")
      : "") +
    "</div></div>" +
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
    amount(st.plan.fee) +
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
    esc(st.wallet.address) +
    "</code><small>Fee sponsor</small><code>" +
    esc(s.feePaidBy) +
    "</code><small>Transaction hash</small><code>" +
    st.plan.hash +
    "</code></details>" +
    button(
      "sign",
      icon(LockKeyhole) +
        (temp() ? "Sign with test wallet" : "Sign with " + name[st.wallet.kind]),
    ) +
    '<small class="secure" id="expiry"></small></section></main>'
  );
}

export function done() {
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
