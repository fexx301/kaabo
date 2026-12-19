import { st } from "./state.js";
import { ArrowUpRight, createElement } from "lucide";
export const icon = (name, size = 18) =>
  createElement(name, {
    width: String(size),
    height: String(size),
    "stroke-width": "1.8",
    "aria-hidden": "true",
  }).outerHTML;

export const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");

export const short = (a) => esc(a?.slice(0, 6)) + "…" + esc(a?.slice(-6));

export const amount = (v) =>
  Number(v).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: v && Math.abs(v) < 0.01 ? 7 : 2,
  });
// Bounds round outward so "at least" and "at most" stay true after rounding.

export const bound = (v, dir) => amount(Math[dir](Number(v) * 100) / 100);

export const usd = (v) => amount(v) + " USDC";

export const name = {
  demo: "Temporary wallet",
  varial: "Varial",
  metamask: "MetaMask",
  view: "Read only",
};

// A readable explorer page; the raw Horizon record is one click away from it.
export const txLink = (hash, label = "View transaction") =>
  '<a class="link" target="_blank" rel="noopener noreferrer" href="https://stellar.expert/explorer/' +
  (st.net.name === "mainnet" ? "public" : "testnet") +
  "/tx/" +
  encodeURIComponent(hash) +
  '">' +
  esc(label) +
  " " +
  icon(ArrowUpRight, 16) +
  "</a>";

export const button = (id, content, cls = "primary", disabled = false) =>
  '<button type="button" class="' +
  cls +
  '" data-act="' +
  id +
  '" ' +
  (disabled ? "disabled" : "") +
  ">" +
  content +
  "</button>";

export const row = (label, value) =>
  '<div class="row"><span>' +
  label +
  "</span><strong>" +
  value +
  "</strong></div>";

export const labels = {
  beginSponsoringFutureReserves: "Start reserve sponsorship",
  createAccount: "Create your Stellar account",
  changeTrust: "Activate Circle USDC",
  claimClaimableBalance: "Claim a payment",
  endSponsoringFutureReserves: "Finish reserve setup",
  pathPaymentStrictReceive: "Exchange USDC for XLM",
  revokeAccountSponsorship: "Take over the account reserve",
  revokeTrustlineSponsorship: "Take over the USDC reserve",
};
