// Hands each open review its own channel account, so its sequence number is spent by nobody else.
// Pure bookkeeping: no network, no signing.
export function channelPool(keypairs) {
  const slots = keypairs.map((kp) => ({ kp, holder: null, until: 0 }));
  return {
    keys: keypairs,
    // The holder's own channel again, else a free one, else null (the caller falls back to the sponsor).
    lease(holder, until, now = Date.now() / 1000) {
      const slot = slots.find((s) => s.holder === holder && s.until > now) ?? slots.find((s) => s.until <= now);
      if (!slot) return null;
      Object.assign(slot, { holder, until });
      return slot.kp;
    },
    release(holder) {
      for (const s of slots) if (s.holder === holder) Object.assign(s, { holder: null, until: 0 });
    },
    suspend(kp, until) {
      for (const s of slots) if (s.kp === kp) Object.assign(s, { holder: null, until });
    },
  };
}
