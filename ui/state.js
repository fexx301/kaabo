export const st = {
  sending: false,
  draft: freshDraft(),
  outbox: null,
  outboxError: false,
  net: undefined,
  config: undefined,
  wallet: undefined,
  inbox: undefined,
  plan: undefined,
  receipt: undefined,
  lastDemo: undefined,
  error: "",
  busy: "",
  selected: new Set(),
  independent: true,
  dialog: "",
  timer: undefined,
};

export const now = () => Math.floor(Date.now() / 1000);

export const deadline = (b) => b.claimUntil && b.claimUntil <= now();

export const available = (b) => !b.refusal && !deadline(b);

export const demoIds = new Set();

export const auth = () => ({ address: st.wallet.address });

export const temp = () => st.wallet?.kind === "demo";

export const current = () =>
  st.inbox?.balances.filter((b) => st.selected.has(b.id) && available(b)) ?? [];

export const total = () => current().reduce((s, b) => s + Number(b.amount), 0);

export async function api(route, data = {}) {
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

export async function read(reset = false) {
  const next = await api("inbox", auth());
  // A sender is also the fallback claimant. Keep outgoing balances out of the inbox.
  if (st.wallet?.kind !== "view" && (next.balances.length || st.sending)) {
    try {
      const { payments } = await api("outbox", auth());
      st.outbox = payments;
      st.outboxError = false;
    } catch {
      st.outboxError = true;
    }
    const outgoing = new Set(st.outbox?.map((p) => p.id));
    next.balances = next.balances.filter((b) => !outgoing.has(b.id));
  } else if (!next.balances.length) {
    st.outbox = [];
    st.outboxError = false;
  }
  next.balances.sort((a, b) => available(b) - available(a)); // stable: newest first within each group
  st.inbox = next;
  if (reset)
    st.selected = new Set(
      next.balances
        .filter(available)
        .slice(0, 10)
        .map((b) => b.id),
    );
  else st.selected = new Set(current().map((b) => b.id));
}

export function freshDraft() {
  return {
    to: "",
    amount: "",
    seconds: 604800,
    route: null,
    reason: "",
    checking: false,
  };
}
export function exact(value) {
  return Number(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 7,
  });
}
export function sponsored() {
  const state = st.inbox?.state;
  return state?.accountSponsoredByUs || state?.trustlineSponsoredByUs;
}

export function amountIssue() {
  const d = st.draft;
  if (!d.amount) return "";
  if (
    !/^\d+(\.\d{1,7})?$/.test(d.amount) ||
    Number(d.amount) <= 0 ||
    Number(d.amount) > 1e9
  )
    return "bad-amount";
  if (sponsored()) return "sender-sponsored";
  if (!st.inbox?.state.exists) return "sender-not-found";
  if (Number(d.amount) > (st.inbox.state.usdc ?? 0))
    return "sender-insufficient-usdc";
  if (d.route === "park" && Number(d.amount) < st.config.minClaimUsdc)
    return "below-minimum";
  return "";
}
