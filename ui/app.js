import { button, esc, icon, name, usd } from "./html.js";
import { wording } from "./refusals.js";
import { api, auth, available, current, deadline, demoIds, now, read, st, temp } from "./state.js";
import { dashboard, done, footer, header, home, modalBody, review } from "./views.js";
import { checkNetwork, checkSignature, connect, inspect } from "./wallet.js";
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
    (st.receipt ? "Receipt" : st.plan ? "Review" : st.wallet ? "Inbox" : "Kaabo") +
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
    (st.receipt ? done() : st.plan ? review() : st.inbox ? dashboard() : home()) +
    footer();
  tick();
  if (
    !st.wallet &&
    st.config.demo &&
    window.matchMedia("(max-width:740px)").matches
  ) {
    const h = root.querySelector(".connect");
    h.setAttribute("aria-label", "Connect wallet");
  }
  if (st.busy) {
    for (const btn of root.querySelectorAll("button,input"))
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
    st.error = wording(e);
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
}

async function start(kind, address) {
  const w = kind === "view" ? { kind, address } : await connect(kind, st.config);
  if (!StrKey.isValidEd25519PublicKey(w.address)) throw Error("bad-address");
  if (
    kind !== "view" &&
    st.wallet?.kind === "view" &&
    w.address !== st.wallet.address
  )
    throw Error("account-changed");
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
  st.plan = inspect(st.config, st.wallet.address, st.inbox, ids, st.independent, result);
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
  }
}

async function sign() {
  if (st.plan.expiry <= now()) throw Error("stale-transaction");
  const signed = await st.wallet.sign(st.plan.xdr);
  checkSignature(signed, st.plan, st.wallet.address);
  if (st.plan.expiry <= now()) throw Error("stale-transaction");
  const { hash, summary } = st.plan;
  progress("Submitting to Stellar…");
  try {
    const result = await api("submit", { ...auth(), signed });
    if (result.hash !== hash) throw Error("request-failed");
  } catch (e) {
    st.plan = null;
    if (
      /^(already-claimed|not-claimable-now|sponsor-unfunded|missing-recipient-signature|transaction-changed|unreadable-transaction|swap-above-cap|stale-transaction|ledger-refused)\b/.test(
        e.message,
      )
    )
      throw e;
    st.receipt = { unknown: true, hash, summary };
    return;
  }
  st.receipt = { hash, summary };
  st.plan = null;
  try {
    await read(true);
    st.receipt.balance = st.inbox.state.usdc;
  } catch {
    st.inbox = null;
  }
}

document.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn || st.busy || btn.disabled) return;
  const action = btn.dataset.act;
  switch (action) {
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
        const old = st.wallet;
        st.wallet = st.inbox = st.plan = st.receipt = st.lastDemo = null;
        st.selected.clear();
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
setInterval(tick, 1000);

init()
  .catch((e) => (st.error = wording(e)))
  .finally(render);
