import { parseRequest, requestURL } from "./requests.js";
import { button, esc, icon, name, usd } from "./html.js";
import { wording } from "./refusals.js";
import {
  freshDraft,
  amountIssue,
  api,
  auth,
  available,
  current,
  deadline,
  demoIds,
  now,
  read,
  st,
  temp,
} from "./state.js";
import {
  senderPage,
  outbox,
  routePreview,
  dashboard,
  done,
  footer,
  header,
  home,
  modalBody,
  review,
} from "./views.js";
import {
  inspectPayment,
  checkNetwork,
  checkSignature,
  connect,
  inspect,
} from "./wallet.js";
import { StrKey } from "@stellar/stellar-sdk/base";
import { AlertTriangle, LoaderCircle, X } from "lucide";
const root = document.querySelector("#app"),
  modal = document.querySelector("#modal"),
  status = document.querySelector("#status");

function toast(msg) {
  clearTimeout(st.timer);
  status.textContent = msg;
  st.timer = setTimeout(() => (status.textContent = ""), 3600);
}

function open(id) {
  st.dialog = id;
  modal.innerHTML = modalBody();
  if (!modal.open) modal.showModal();
  modal.querySelector("input")?.focus();
}

function close() {
  st.dialog = "";
  modal.close();
}

function tick() {
  if (
    st.sending &&
    !st.busy &&
    !st.plan &&
    !st.receipt &&
    !st.dialog &&
    st.outbox?.length &&
    now() >= nextOutboxCheck
  )
    refreshOutbox();
  const el = document.querySelector("#expiry");
  if (el && st.plan) {
    const remaining = st.plan.expiry - now();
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
    !st.busy &&
    !st.dialog &&
    !st.plan &&
    !st.receipt &&
    st.inbox &&
    [...document.querySelectorAll("[data-until]")].some(
      (el) =>
        Number(el.dataset.until) <= now() && !el.textContent.includes("Closed"),
    )
  ) {
    st.selected = new Set(current().map((b) => b.id));
    render();
  }
}

function render() {
  document.title =
    (st.receipt
      ? "Receipt"
      : st.plan
        ? "Review"
        : st.sending
          ? "Send"
          : st.wallet
            ? "Inbox"
            : "Kaabo") +
    " · " +
    (st.config?.demo ? "Stellar Testnet" : "Stellar");
  const alert = st.error
    ? '<div class="wrap error" role="alert">' +
      icon(AlertTriangle) +
      "<span>" +
      esc(st.error) +
      "</span>" +
      button("clear", icon(X), "plain") +
      "</div>"
    : "";
  if (!st.config) {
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
    (st.receipt
      ? done()
      : st.plan
        ? review()
        : st.sending
          ? senderPage()
          : st.inbox
            ? dashboard()
            : home()) +
    footer();
  updateForm();
  tick();
  if (
    !st.wallet &&
    window.matchMedia("(max-width:740px)").matches
  ) {
    const h = root.querySelector(".connect");
    h?.setAttribute("aria-label", "Connect wallet");
  }
  if (st.busy) {
    for (const btn of root.querySelectorAll("button,input,select,textarea"))
      btn.disabled = true;
    root.insertAdjacentHTML(
      "beforeend",
      '<div class="busy" role="status">' +
        icon(LoaderCircle, 24) +
        "<span>" +
        esc(st.busy) +
        "</span></div>",
    );
  }
}

function progress(label) {
  st.busy = label;
  render();
}

async function run(label, task, top = true) {
  if (st.busy) return;
  close();
  st.error = "";
  progress(label);
  try {
    await task();
  } catch (e) {
    st.error = wording(e, st.config);
  } finally {
    st.busy = "";
    render();
    if (top || st.error) window.scrollTo(0, 0);
  }
}

async function init() {
  const c = await api("config");
  st.net = checkNetwork(c);
  st.config = c;
  st.request = parseRequest(new URL(location.href));
}

async function start(kind, address) {
  const w =
    kind === "view" ? { kind, address } : await connect(kind, st.config);
  if (!StrKey.isValidEd25519PublicKey(w.address)) throw Error("bad-address");
  if (
    kind !== "view" &&
    st.wallet?.kind === "view" &&
    w.address !== st.wallet.address
  )
    throw Error("account-changed");
  resetSender();
  st.wallet = w;
  st.inbox = null;
  st.receipt = null;
  st.plan = null;
  st.lastDemo = null;
  st.independent = true;
  demoIds.clear();
  progress("Checking your address on Stellar…");
  try {
    await read(true);
  } catch (e) {
    st.wallet = null;
    throw e;
  }
}

async function park(route, params, label) {
  const before = new Set(st.inbox.balances.map((b) => b.id));
  const result = await api("demo/" + route, { ...auth(), ...params });
  st.lastDemo = { label, hash: result.hash };
  progress("Finding it on the Stellar ledger…");
  await read(true);
  if (route === "park")
    for (const b of st.inbox.balances)
      if (!before.has(b.id) && b.sender === result.sender) demoIds.add(b.id);
}

async function prepare() {
  const ids = current().map((b) => b.id);
  const result = await api("activate", {
    ...auth(),
    balanceIds: ids,
    independent: st.independent,
  });
  st.plan = inspect(
    st.config,
    st.wallet.address,
    st.inbox,
    ids,
    st.independent,
    result,
  );
}

async function check() {
  const res = await fetch(st.net.horizon + "/transactions/" + st.receipt.hash, {
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) return;
  const tx = await res.json();
  if (tx.hash !== st.receipt.hash) return;
  if (tx.successful === false) {
    st.receipt = null;
    await read(true);
    throw Error("ledger-refused");
  }
  if (tx.successful === true) {
    st.receipt.unknown = false;
    await read(true);
    st.receipt.balance = st.inbox.state.usdc;
    st.receipt.after = st.inbox.state;
  }
}

async function sign() {
  if (st.plan.expiry <= now()) throw Error("stale-transaction");
  const signed = await st.wallet.sign(st.plan.xdr);
  checkSignature(signed, st.plan, st.wallet.address);
  if (st.plan.expiry <= now()) throw Error("stale-transaction");
  const { hash, summary } = st.plan;
  const before = st.inbox.state;
  progress("Submitting to Stellar…");
  try {
    const result = await api("submit", { ...auth(), signed });
    if (result.hash !== hash) throw Error("request-failed");
  } catch (e) {
    st.plan = null;
    if (
      /^(recipient-changed|recipient-limit|sender-insufficient-usdc|already-claimed|not-claimable-now|sponsor-unfunded|missing-recipient-signature|transaction-changed|unreadable-transaction|swap-above-cap|stale-transaction|ledger-refused)\b/.test(
        e.message,
      )
    )
      throw e;
    st.receipt = { unknown: true, hash, summary, before };
    return;
  }
  st.receipt = { hash, summary, before };
  st.plan = null;
  try {
    await read(true);
    st.receipt.balance = st.inbox.state.usdc;
    st.receipt.after = st.inbox.state;
  } catch {
    st.inbox = null;
  }
}

document.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn || st.busy || btn.disabled) return;
  const action = btn.dataset.act;
  switch (action) {
    case "request":
      return open("request");
    case "cancel-request":
      st.request = null;
      history.replaceState(null, "", "/");
      render();
      return;
    case "copy-request": {
      const result = modal.querySelector("#request-url");
      const link = result.querySelector("code");
      if (link)
        navigator.clipboard.writeText(link.textContent).then(
          () => (btn.textContent = "Copied"),
          () => (btn.textContent = "Select the link above to copy"),
        );
      return;
    }
    case "connect-send":
      return open(action);
    case "send-metamask":
    case "send-varial":
    case "send-page":
    case "outbox":
      return run("Opening your outbox…", async () => {
        if (action === "send-metamask" || action === "send-varial") {
          await start(action.slice(5));
        }
        if (st.wallet.kind === "view") return;
        st.sending = true;
        try {
          await read();
        } catch (e) {
          st.sending = false;
          throw e;
        }
        st.receipt = null;
        st.lastDemo = null;
        st.draft = freshDraft();
        if (st.request) {
          st.draft.amount = st.request.amount;
          lookupRoute(st.request.to);
          st.request = null;
          history.replaceState(null, "", "/");
        }
        nextOutboxCheck = now() + 10;
      }).then(() => {
        if (
          action === "outbox" &&
          window.matchMedia("(max-width:900px)").matches
        )
          root.querySelector(".outbox")?.scrollIntoView({ block: "start" });
      });
    case "upgrade-sender":
      return run("Reviewing your wallet reserves…", async () => {
        const result = await api("activate", {
          ...auth(),
          balanceIds: [],
          independent: true,
        });
        st.plan = inspect(
          st.config,
          st.wallet.address,
          st.inbox,
          [],
          true,
          result,
        );
        st.independent = true;
        st.sending = false;
      });
    case "inbox":
      return run("Refreshing your inbox…", async () => {
        await read(true);
        resetSender();
        st.receipt = null;
        st.lastDemo = null;
      });
    case "reload-outbox":
      outboxVersion++;
      return run(
        "Updating your outbox…",
        async () => {
          await read();
          nextOutboxCheck = now() + 10;
        },
        false,
      );
    case "edit":
      st.plan = null;
      st.error = "";
      render();
      if (st.draft.to) lookupRoute(st.draft.to);
      return;
    case "retry-route":
      return lookupRoute(st.draft.to);
    case "retry":
      return run("Opening Kaabo…", init);
    case "clear":
      st.error = "";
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
      return navigator.clipboard.writeText(st.wallet.address).then(
        () => toast("Address copied"),
        () => toast("Select the address in your wallet details to copy it."),
      );
    case "disconnect":
      return run("Disconnecting…", async () => {
        resetSender();
        const old = st.wallet;
        st.wallet = st.inbox = st.plan = st.receipt = st.lastDemo = null;
        st.selected.clear();
        demoIds.clear();
        await old.disconnect?.();
      });
    case "try":
      return run("Creating a temporary wallet…", async () => {
        await start("demo");
        progress(
          "A stranger is buying 5 test USDC and setting it aside for you…",
        );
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
        await read(action === "again" || !st.inbox?.balances.some(available));
        st.plan = st.receipt = null;
        st.lastDemo = null;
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
          : "Confirm in " + name[st.wallet.kind] + "…",
        sign,
      );
    case "check":
      return run("Checking the transaction hash…", check);
  }
  if (action.startsWith("take-")) {
    const payment = st.outbox?.find((p) => p.id === action.slice(5));
    if (!payment || payment.status !== "reclaimable") return;
    return run("Checking the expired payment…", async () => {
      const plan = await api("reclaim", { ...auth(), balanceId: payment.id });
      st.plan = inspectPayment(
        st.config,
        st.wallet.address,
        { kind: "reclaim", ...payment },
        plan,
      );
    });
  }
  if (action.startsWith("reclaim-")) {
    const b = st.inbox.balances[Number(action.split("-")[1])];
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
  if (st.busy) return;
  const input = e.target;
  if (input.dataset.pay !== undefined) {
    const b = st.inbox.balances[Number(input.dataset.pay)];
    if (!available(b)) return render();
    if (!input.checked) st.selected.delete(b.id);
    else if (st.selected.size >= 10) toast(wording("limit"));
    else st.selected.add(b.id);
  } else if (input.name === "setup") st.independent = input.value === "own";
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

modal.addEventListener("input", () => {
  const link = modal.querySelector("#request-url");
  if (link) link.replaceChildren();
});
modal.addEventListener("submit", (e) => {
  e.preventDefault();
  const values = new FormData(e.target);
  if (e.target.id === "lookup")
    return run("Checking address…", () =>
      start("view", values.get("address").trim()),
    );
  if (e.target.id === "request-form") {
    const result = modal.querySelector("#request-url");
    try {
      const link = requestURL(
        location.origin,
        st.wallet.address,
        values.get("ask").trim(),
      );
      result.innerHTML =
        "<code>" +
        esc(link) +
        "</code>" +
        button("copy-request", "Copy payment link", "outline");
    } catch (err) {
      result.textContent = wording(err, st.config);
    }
    return;
  }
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
  st.dialog = "";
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
let routeVersion = 0,
  debounce,
  nextOutboxCheck = 0,
  outboxVersion = 0;
function resetSender() {
  st.draft = freshDraft();
  st.sending = false;
  st.outbox = null;
  st.outboxError = false;
  routeVersion++;
  outboxVersion++;
  clearTimeout(debounce);
}
function updateForm() {
  const form = root.querySelector("#payment");
  if (!form) return;
  const d = st.draft;
  const issue = amountIssue();
  form.querySelector("#routing").innerHTML = routePreview();
  form.querySelector("#window").hidden = d.route !== "park";
  form.querySelector("#amount-issue").textContent = issue
    ? wording(issue, st.config) +
      (issue === "below-minimum"
        ? " Minimum " + usd(st.config.minClaimUsdc) + "."
        : "")
    : "";
  form.querySelector("#review-payment").disabled = !!(
    st.busy ||
    issue ||
    !d.amount ||
    !["direct", "park"].includes(d.route)
  );
}
function lookupRoute(address) {
  const d = st.draft,
    version = ++routeVersion;
  clearTimeout(debounce);
  Object.assign(d, { to: address, route: null, reason: "", checking: false });
  if (address === st.wallet.address) d.reason = "same-address";
  else if (address && !StrKey.isValidEd25519PublicKey(address))
    d.reason = "bad-address";
  else if (address) {
    d.checking = true;
    debounce = setTimeout(async () => {
      try {
        const result = await api("route", { address });
        if (version !== routeVersion) return;
        d.route = result.route;
        d.reason = result.reason;
      } catch {
        if (version === routeVersion) d.reason = "horizon-unavailable";
      } finally {
        if (version === routeVersion) {
          d.checking = false;
          updateForm();
        }
      }
    }, 270);
  }
  updateForm();
}
async function refreshOutbox() {
  const version = ++outboxVersion;
  nextOutboxCheck = now() + 25;
  const response = await api("outbox", auth()).catch(() => null);
  if (
    version !== outboxVersion ||
    !st.sending ||
    st.busy ||
    st.plan ||
    st.receipt
  )
    return;
  st.outboxError = !response;
  if (response) st.outbox = response.payments;
  const panel = root.querySelector("#outgoing");
  if (panel) {
    const expanded = new Set(
      [...panel.querySelectorAll("details[open]")].map(
        (el) => el.closest("article").dataset.id,
      ),
    );
    panel.innerHTML = outbox();
    for (const el of panel.querySelectorAll("details"))
      el.open = expanded.has(el.closest("article").dataset.id);
  }
  const nearest = (st.outbox ?? [])
    .filter((p) => p.status === "waiting" && p.claimUntil)
    .map((p) => p.claimUntil + 1);
  nextOutboxCheck = Math.max(now() + 3, Math.min(now() + 12, ...nearest));
}
root.addEventListener("input", (e) => {
  if (st.busy || e.target.form?.id !== "payment") return;
  const input = e.target;
  if (input.name === "to") return lookupRoute(input.value.trim());
  if (input.name === "amount") st.draft.amount = input.value.trim();
  if (input.name === "window") st.draft.seconds = Number(input.value);
  updateForm();
});
root.addEventListener("submit", (e) => {
  if (e.target.id !== "payment") return;
  e.preventDefault();
  const d = st.draft;
  if (
    st.busy ||
    !d.amount ||
    amountIssue() ||
    !["direct", "park"].includes(d.route)
  )
    return;
  const [whole, fraction = ""] = d.amount.split(".");
  const intent = {
    ...d,
    kind: "send",
    amount: Number(whole) + "." + fraction.padEnd(7, "0"),
  };
  run("Checking the route and amount…", async () => {
    const plan = await api("send", {
      ...auth(),
      to: intent.to,
      amount: intent.amount,
      expiresIn: intent.seconds,
    });
    if (
      plan.summary.route !== intent.route ||
      plan.summary.reason !== intent.reason
    ) {
      lookupRoute(intent.to);
      throw Error("recipient-changed");
    }
    st.plan = inspectPayment(st.config, st.wallet.address, intent, plan);
  });
});
setInterval(tick, 1000);

init()
  .catch((e) => (st.error = wording(e, st.config)))
  .finally(render)
  .then(() => {
    if (
      st.config?.demo &&
      location.pathname === "/" &&
      new URLSearchParams(location.search).get("recipient") === "demo"
    )
      run("Opening a fresh Testnet address…", () => start("demo"));
  });
