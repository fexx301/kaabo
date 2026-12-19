import { StrKey } from "@stellar/stellar-sdk/base";

// Treat links only as untrusted form prefills. Never connect, sign or submit from a URL.
export function parseRequest(url) {
  if (!url.pathname.startsWith("/pay/")) return null;
  const to = url.pathname.slice(5);
  const amounts = url.searchParams.getAll("amount");
  if (!StrKey.isValidEd25519PublicKey(to)) throw Error("bad-address");
  if (amounts.length > 1 || (amounts.length && !validAmount(amounts[0])))
    throw Error("bad-amount");
  return { to, amount: amounts[0] ?? "" };
}
export function validAmount(value) {
  if (
    !/^\d{1,10}(\.\d{1,7})?$/.test(value) ||
    Number(value) <= 0 ||
    Number(value) > 1e9
  )
    return false;
  const [whole, frac = ""] = value.split(".");
  return Number(value).toFixed(7) === Number(whole) + "." + frac.padEnd(7, "0");
}
export function requestURL(origin, to, amount) {
  const url = new URL("/pay/" + to, origin);
  if (amount) url.searchParams.set("amount", amount);
  parseRequest(url);
  return url.href;
}
