// Evaluates a claimant predicate exactly as Horizon returns it for a ledger entry.
// stellar-core turns relative times into absolute ones when the balance is created,
// so only unconditional / and / or / not / abs_before can appear here.

const absBefore = (p) => Number(p.abs_before_epoch ?? Date.parse(p.abs_before) / 1000);

export function canClaim(p, now) {
  if (!p || typeof p !== "object") return false;
  if (p.unconditional) return true;
  if (p.and) return p.and.every((q) => canClaim(q, now));
  if (p.or) return p.or.some((q) => canClaim(q, now));
  if (p.not) return !canClaim(p.not, now);
  if (p.abs_before !== undefined || p.abs_before_epoch !== undefined) return now < absBefore(p);
  return false; // unknown shape: refuse rather than guess
}

// The deadline to show the recipient: the latest abs_before that still lets them claim, if one bounds it.
export function claimDeadline(p) {
  if (!p) return null;
  if (p.abs_before !== undefined || p.abs_before_epoch !== undefined) return absBefore(p);
  if (p.and) {
    const ds = p.and.map(claimDeadline).filter((d) => d !== null);
    return ds.length ? Math.min(...ds) : null;
  }
  if (p.or) {
    const ds = p.or.map(claimDeadline);
    return ds.includes(null) ? null : Math.max(...ds);
  }
  return null; // unconditional or a "not": no upper bound for the recipient
}
