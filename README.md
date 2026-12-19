# Kaabo

*Kaabo* is Yoruba for "welcome". **Anyone can pay you. You sign once.**

Since October 2026 every MetaMask account has a Stellar address. A fresh one can't receive its first dollar: it needs 1 XLM, then a manual "Activate" of USDC, or the send fails. The usual Stellar workaround, a claimable balance, doesn't show up in MetaMask at all.

Kaabo finds USDC waiting for your address on the ledger. With one signature it creates your account, adds the USDC trustline and claims the money. Kaabo's sponsor account pays the fees and lends the reserves. By default the same signature also makes the wallet fully yours: a capped slice of the USDC (about 0.2) becomes your own XLM, and the sponsor gets its reserves back. Its only lasting cost is the transaction fee, a fraction of a cent.

**Status: work in progress for Stellar Hacks: Full Orbit.** The browser inbox runs on Stellar Testnet. You can try a temporary wallet or connect Varial. The mainnet build uses the MetaMask Stellar adapter or Varial. The original mainnet probe below used two separate signatures. The combined MetaMask flow in the new UI still needs a live check.

## Evidence so far (19 December 2026)

Mainnet, with MetaMask, recipient `GA37…046U` starting at 0 XLM:

| Step | Transaction |
|---|---|
| 1 USDC parked as a claimable balance (not visible in MetaMask) | [1341f534](https://horizon.stellar.org/transactions/1341f534697bc7e4ad81ca0ea2c983720de6b347809a69168c15e4675e33ee4d) |
| One MetaMask signature: sponsored account + trustline + claim | [1001b4e4](https://horizon.stellar.org/transactions/1001b4e4f73879232682971cfb955cedb89208471bbd265ed9fb275d2f707522/operations) |
| One MetaMask signature: 0.195 USDC → 1.6 XLM, sponsorships revoked | [1a582140](https://horizon.stellar.org/transactions/1a582140ba5cf7d4c05407e05888c667a2a550e27654054dae97b789405d9a6a/operations) |
| Wallet pays on its own from MetaMask, with Kaabo closed | [ce17d086](https://horizon.stellar.org/transactions/ce17d086cac0bd68682b7bd0786103fa2aef8aab60bd48a3b421096a14423f7e) |

Testnet: a balance parked by an unrelated sender was discovered from Horizon alone and claimed, upgraded and spent ([`probe/independent.mjs`](probe/independent.mjs)).

## How to run

Use Node 22.12 or later. No keys, wallet or accounts are needed on testnet: the server funds a throwaway sponsor and a demo sender from friendbot.

```sh
npm install
npm test        # offline: predicates, inbox refusals, transaction shapes, signature checks
npm run e2e     # testnet, about 2 minutes: stranger pays → lookalike refused → one-signature
                # activation + independence → double claim refused → wallet pays on its own →
                # expired payment refused and reclaimed by the sender
npm start       # builds the browser bundle and starts Testnet at http://127.0.0.1:3190
```

## Try the inbox
1. Open [Kaabo](http://127.0.0.1:3190) and choose **Try with 5 test USDC**. A separate sender sets aside test funds. The disposable recipient key stays in memory in this tab. Closing, disconnecting or reloading discards it.
2. Choose **Send lookalike**. Both entries say USDC, but only the supported issuer is selectable. Expand payment details to see the issuer.
3. Leave **Fund my own reserves** selected and review the estimated conversion, maximum USDC cost and network fee. Confirm with **Sign with test wallet** and open the transaction receipt. [Example browser claim](https://horizon-testnet.stellar.org/transactions/e89743016c708e239527189ec8813eae949daaa6c6c2ceebe6724b50a1faf645/operations) on December 19, 2026. Testnet history can expire.
4. To compare outcomes, start a fresh demo and choose **Stay sponsored**. After claiming, return to the inbox and select **Fund my own reserves** to upgrade separately. For expiry, open **Test sender**, select 30 seconds, wait for the claim window to close, then reclaim as the sender.
5. To inspect an existing address without connecting, choose **Check an address**. Signing requires the matching account. The inbox reads up to 200 ledger entries and reviews up to ten eligible balances at a time.

Browser tests require a running Testnet server and Chrome. Run `npm run test:ui` in another terminal. The tests create real Testnet payments and use a simulated configuration for the mainnet layout. Never use the temporary wallet for real funds. Network or faucet interruptions can delay demo payments. Refresh the inbox before sending again.

`npm run build` uses esbuild to bundle the client in `ui/` and copy fonts and their licenses to `public/dist/`. Both server start commands run it automatically. Browser code checks the expected issuer, account, selected claims and capped exchange by rebuilding the transaction before prompting. A wallet-port disconnect permits one reconnect attempt, while cancellation stops signing.

The API, its refusals and the wallet-signing notes are in [docs/api.md](docs/api.md). The first mainnet experiments are in [`probe/`](probe/).

MetaMask only signs on Stellar mainnet today ([connect-stellar#19](https://github.com/MetaMask/connect-stellar/issues/19)), so mainnet runs need a funded sponsor key in `~/.kaabo/sponsor.json` (`npm run start:mainnet`). That key is never in this repository.

## Known limits

- The first mainnet probe gave the recipient an unconditional claim. The engine now splits expiry exactly: the recipient before T, the sender at or after T.
- MetaMask's prompt shows the maximum fee and doesn't say the sponsor pays it.
- No user has tried Kaabo yet.
- If someone skips independence (`independent: false`), the sponsor keeps 1.5 XLM locked in that wallet. A public deployment would need to require independence or limit sponsored wallets; this local build doesn't.
- Every activation uses the sponsor's sequence number, so two at the same moment race and the second must be retried. A hosted version would give each request its own channel account.
