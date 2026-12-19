export const st = {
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
