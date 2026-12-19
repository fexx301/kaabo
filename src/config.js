import { Networks } from "@stellar/stellar-sdk";

export const NETWORKS = {
  testnet: {
    name: "testnet",
    horizon: "https://horizon-testnet.stellar.org",
    passphrase: Networks.TESTNET,
    usdcIssuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
    friendbot: "https://friendbot.stellar.org",
    swapCapUsdc: 1, // testnet DEX prices are synthetic and drift
    minClaimUsdc: 0.5,
    minExpirySeconds: 20, // short windows let the demo show expiry and reclaim
  },
  mainnet: {
    name: "mainnet",
    horizon: "https://horizon.stellar.org",
    passphrase: Networks.PUBLIC,
    usdcIssuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", // Circle, verified via circle.com/.well-known/stellar.toml
    swapCapUsdc: 0.3,
    minExpirySeconds: 3600,
    minClaimUsdc: 1, // the sponsor locks reserves during activation; tiny claims would be a cheap way to drain it
  },
};

export const BASE_RESERVE = 0.5; // XLM per ledger entry; an account counts two
export const FEE_BUFFER_XLM = 0.1; // spendable XLM left after becoming independent
export const MAX_CLAIMS_PER_TX = 10;
export const MAX_EXPIRY_SECONDS = 30 * 86400;
