export const messages = {
  "lookalike-usdc":
    "This token uses the name USDC but was issued by someone other than Circle. Do not trust it.",
  "unsupported-asset":
    "Only Circle USDC is supported. This asset cannot be claimed here.",
  "not-claimable-now":
    "This payment has expired or is not open yet. The sender may be able to reclaim it.",
  "below-minimum": "This payment is too small to cover activation.",
  "not-for-this-address":
    "This payment belongs to a different Stellar address.",
  "balance-unavailable":
    "This payment is no longer available. It may have been claimed or taken back.",
  "already-claimed":
    "This payment was claimed while you were reviewing it. Refresh your inbox.",
  "nothing-to-do":
    "There is nothing waiting and your wallet needs no further setup.",
  "too-many-balances":
    "Choose up to 10 payments at a time. You can claim the rest in another batch.",
  "not-enough-usdc-for-independence":
    "There is not enough USDC to cover the XLM purchase. Leave reserves sponsored or add more USDC.",
  "swap-above-cap":
    "XLM now costs more than the spending limit. Try again later or leave reserves sponsored.",
  "no-swap-route":
    "No USDC to XLM exchange route is available right now. Try later or leave reserves sponsored.",
  "sponsor-unfunded":
    "Kaabo cannot cover the reserves right now. Please try later.",
  "missing-recipient-signature":
    "Your account did not sign this transaction. Nothing was sent.",
  "transaction-changed":
    "The transaction differs from the one you reviewed. Nothing was submitted.",
  "unreadable-transaction":
    "The signed transaction could not be read. Nothing was submitted.",
  "stale-transaction":
    "This review has expired. Get a fresh review before signing.",
  "bad-address": "Enter a Stellar account address beginning with G.",
  "independence-required":
    "On mainnet your wallet becomes fully yours when you claim. Choose \"Fund my own reserves\".",
  "sender-sponsored":
    "Finish setting up your wallet before sending: claim with \"Fund my own reserves\" so it holds its own XLM.",
  "duplicate-balance": "The same payment was selected twice. Refresh your inbox.",
  "bad-request": "Kaabo could not read that request. Refresh and try again.",
  "post-only": "Kaabo could not read that request. Refresh and try again.",
  "same-address": "You can't send to your own address.",
  "bad-amount": "Enter an amount above zero with at most 7 decimal places.",
  "bad-expiry": "Choose how long the recipient has to claim, between the minimum shown and 30 days.",
  "sender-not-found": "This sending address isn't active on Stellar yet. Fund it before sending.",
  "sender-insufficient-usdc": "Your wallet doesn't hold enough Circle USDC for this payment.",
  "memo-required": "This address belongs to a service that requires a memo, such as an exchange. Kaabo won't send without one; use the service's own deposit instructions.",
  "recipient-not-authorized": "This address can't receive USDC right now. Its USDC access has been frozen.",
  "recipient-limit": "This address has set a USDC limit lower than this payment.",
  "recipient-changed": "The recipient's wallet changed while you were reviewing. Nothing was sent. Check again.",
  "horizon-unavailable":
    "The Stellar network did not respond. Please refresh your inbox.",
  "rate-limited":
    "Too many requests right now. Wait a minute and try again.",
  "varial-needed":
    "Varial did not respond. Unlock or install the extension and try again.",
  "wallet-network":
    "Switch Varial to the same Stellar network as Kaabo and reconnect.",
  "account-changed":
    "The active account changed. Reconnect the original account to continue.",
  "signature-declined": "The wallet did not sign. Your inbox is unchanged.",
  "wrong-network":
    "The network details do not match. Reconnect before continuing.",
  "ledger-refused":
    "Stellar declined this transaction. Refresh your inbox before trying again.",
  "bad-demo-input": "Use a payment between 0.01 and 20 test USDC.",
  "swap-quote-missing": "The exchange quote is missing. Request a new review.",
  "request-failed":
    "Kaabo could not confirm this request. Refresh to check the latest state.",
  extension:
    "Wallet unavailable. Check that your extension is installed, unlocked and connected.",
  cancelled: "Wallet request cancelled. Nothing was submitted.",
  limit: "You can select up to 10 payments.",
  expired: "This payment window closed. Refresh to check its current status.",
};
const independentMessages = {
  "not-enough-usdc-for-independence":
    "There is not enough USDC to cover the XLM reserve purchase. Receive or add more USDC first.",
  "swap-above-cap":
    "XLM currently costs more than the safety cap. Try again shortly.",
  "no-swap-route":
    "No USDC to XLM exchange route is available right now. Try again shortly.",
};

export function wording(error, { requireIndependence = false } = {}) {
  const msg = String(error?.message || error);
  const code = msg.split(" ")[0];
  if (requireIndependence && Object.hasOwn(independentMessages, code))
    return independentMessages[code];
  if (Object.hasOwn(messages, code)) return messages[code];
  if (/denied|reject|cancel|4001/i.test(msg)) return messages.cancelled;
  if (/wallet|port|install|extension|metamask/i.test(msg))
    return messages.extension;
  return messages["request-failed"];
}
