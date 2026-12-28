<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/mark-dark.svg">
    <img src="public/mark.svg" width="112" alt="Kaabo logo">
  </picture>
</p>

# Kaabo

*Kaabo* is Yoruba for "welcome". **Anyone can pay you. You sign once.**

**Live Testnet demo:** [https://kaabo.duckdns.org](https://kaabo.duckdns.org) *(no wallet or install needed — click **Try with 5 test USDC**)*  
**Demo video (2:31, mainnet MetaMask run):** [https://youtu.be/JUkViCDLCTg](https://youtu.be/JUkViCDLCTg)

**Someone may have paid you already, and your wallet doesn't show it.**

A new Stellar address can't take USDC. It has no account until someone deposits 1 XLM, and USDC needs a trustline on top. So some wallets park the payment on the ledger instead, as a *claimable balance*: [HOT Wallet's guide](https://hot-labs.org/blog/how-to-receive-and-send-usdc-on-stellar-step-by-step-guide-in-hot-wallet) and [Fordefi's docs](https://docs.fordefi.com/developers/transaction-types/stellar-claimable-balances) both describe it. The sender is done. The recipient sees nothing: MetaMask shows no token, no activity and no notification for a claimable balance. We checked on mainnet.

**On 23 December 2026, 185 of the 200 most recent outstanding Circle USDC claimable balances on Stellar mainnet were waiting for an address that couldn't take a plain USDC payment:** 91 had no account and 94 no USDC trustline. Together those 185 hold 2,254 USDC. Most are small, but 130 of them are at least 1 USDC, the smallest payment Kaabo claims on mainnet. The 200 go back to 2 November and came from 177 different senders. Run `npm run audit:mainnet` to measure it yourself (public Horizon data, about 20 seconds). It counts only what is still outstanding, and it doesn't say who the recipients are or whether they know.

**Kaabo is the inbox for that money.** Picture a designer in Lagos whose client abroad paid her 20 USDC at the address in her MetaMask. Kaabo reads the ledger for USDC waiting for that address, whoever parked it. Then **one signature** creates her account, adds the USDC trustline and claims the payment. The same transaction also makes the wallet fully hers: about 0.19 USDC is swapped for her own 1.6 XLM, and Kaabo's sponsor takes back the reserves it lent. After that the wallet works on its own in MetaMask, without Kaabo. Kaabo pays the network fee, a fraction of a cent, and keeps nothing locked.

Kaabo is also a way to pay. The sender types an address, and Kaabo checks whether it can receive. A ready wallet gets a plain payment. An address with no account or no USDC trustline gets a **parked** payment with an expiry: the recipient can claim it before then, and the sender can take it back after. Kaabo's sponsor carries the parked payment's reserve, so the sender needs only USDC. Exchange addresses that require a memo are refused. The first payment to someone parks; the next one goes direct. A recipient can also share a request link (`/pay/G…?amount=20`); the link only fills in the form and can't sign or send anything.

Built for **Stellar Hacks: Full Orbit** (December 2026). MIT licence.

## Judge path

**60 seconds: the mainnet proof.** On 20 December 2026 these ran on Stellar mainnet through Kaabo, signed in MetaMask. The sender `GA37…O46U` already had USDC; the recipient `GBWX…2QPR` was a brand-new MetaMask account with 0 XLM and no Stellar account.

| Step | Transaction |
|---|---|
| Without Kaabo, MetaMask's own send of 0.1 USDC to the new address is blocked: "This transaction is expected to fail. The recipient's account must hold 1 XLM before it can receive this asset." | none (Confirm is greyed out) |
| Kaabo sees the address can't receive and parks 1 USDC for it. The sender signs; Kaabo's sponsor pays the fee and the 1 XLM reserve. The recipient can claim for 7 days, then only the sender can take it back. | [e93caad7](https://stellar.expert/explorer/public/tx/e93caad7c7be275982acbc2e38ced22273460b825778bfcc7e01747ed9925ace) |
| The recipient signs **once** in MetaMask: 8 operations create the account, add the USDC trustline, claim, swap 0.19 USDC for 1.6 XLM and revoke both sponsorships. It ends with 0.81 USDC, 1.6 XLM and nothing sponsored. | [1a826a90](https://stellar.expert/explorer/public/tx/1a826a9062c61b35483e63961c3c46a6a5d0fd02c35a3cea290dd9e2e4f5f1ed) |
| The sender pays the same address again. Kaabo now sends 0.25 USDC directly: one payment, no claim. | [aa6b10d3](https://stellar.expert/explorer/public/tx/aa6b10d375a9df339b0cd557b8fd01fdf464462e79a604c4353ee0d5407e1df3) |
| A second direct payment, 0.50 USDC, to the same address. | [078600ed](https://stellar.expert/explorer/public/tx/078600edbda9557f4eb9ef133841d6a571173ecfefe6dd14f21c2ea4f0545d64) |
| The new wallet sends 0.05 XLM from MetaMask with Kaabo closed, paying its own fee. | [759c3662](https://stellar.expert/explorer/public/tx/759c366295420e7f8c26452e0d7772f2bafedf21062c01d00780876d8fb7f066) |

Afterwards Kaabo's sponsor sponsors nothing; it paid 1,300 stroops (0.00013 XLM) in fees for the whole run. An earlier two-signature experiment from 19 December is in [`probe/`](probe/README.md).

**What a brand-new wallet needs before its first USDC can land:**

| | MetaMask alone | With Kaabo |
|---|---|---|
| XLM the recipient must get from somewhere else first | at least 1.5 XLM plus fees: 1 to create the account, 0.5 for the USDC trustline | none; the claim swaps part of the payment for 1.6 XLM |
| Someone has to act before the recipient can | yes: another wallet or an exchange sends that XLM | no |
| Recipient signatures | one for the trustline ("Activate"), once the XLM has arrived | one, for the whole claim |
| The sender's payment meanwhile | blocked by MetaMask (first row above) | parked, and the sender can take it back after expiry |
| Kaabo XLM still locked afterwards | n/a | none (run above) |

## How to run

**Try it live right now:** open [https://kaabo.duckdns.org](https://kaabo.duckdns.org) (Stellar Testnet, 10 channel accounts, no wallet required) and follow steps 1–6 below.

**Or run locally on Testnet (5 minutes).** You need Node 22.12 or later. You don't need a wallet, keys or an account.

```sh
git clone https://github.com/fexx301/kaabo && cd kaabo
npm install
npm start        # builds the browser app, funds a throwaway sponsor from friendbot, serves http://127.0.0.1:3190
```

Self-hosting instructions (Docker + Caddy HTTPS on Google Cloud) are in [deploy/README.md](deploy/README.md).

1. Open https://kaabo.duckdns.org (or http://127.0.0.1:3190 locally) and choose **Try with 5 test USDC**. A separate test sender buys 5 testnet USDC and parks it for a temporary wallet that lives only in this tab. Kaabo then finds the payment on the ledger like any other. This takes about 10 seconds.
2. Choose **Send lookalike**. A 100 "USDC" from the wrong issuer arrives. It is shown with a warning and can't be selected.
3. Keep **Fund my own reserves** selected and choose **Review claim**. The review shows what you receive, the capped swap and who pays the fee. **8 operations · one transaction** lists every step.
4. Choose **Sign with test wallet**, then **Inspect on Stellar** to see the transaction on Stellar Expert.
5. Optional: under **Test sender**, park a payment that expires in 30 seconds. After it expires, Kaabo refuses to claim it and the sender can take it back.
6. **Send:** the wallet you just set up can now pay. Choose **Send USDC**, then **Open recipient wallet** to open a second temporary wallet in a new tab, and paste its address. Kaabo explains **Park for pickup**. Sign, then claim in the second tab. Send to the same address again, and this time it's a **Direct payment**. Expired parked payments appear under **View outbox** with **Take back**. **Request** creates a payment link.

### Tests

```sh
npm test             # 50 offline tests: predicates, refusals, transaction shapes for every route, signature checks, wallet-side rebuilds
npm run e2e          # 19 tests on Testnet through the API, about 5 minutes (below)
npm run test:ui      # 7 browser tests, including two wallets in two tabs and request links; needs Chrome and `npm start` running
npm run audit:mainnet  # the mainnet measurement above (read-only)
```

`npm run e2e` runs this sequence:
1. A stranger pays and a lookalike arrives. Only the real payment is claimable, and the lookalike is refused even when requested by id.
2. A forged or altered transaction is never countersigned.
3. One signature creates the account, claims the payment and makes the wallet independent, leaving the sponsor with nothing locked.
4. The same payment can't be claimed twice.
5. The wallet then pays someone using its own XLM.
6. An expired payment is refused to the recipient and reclaimed by the sender.
7. The four acts of sending:
   - a plain USDC payment to a fresh address fails on the ledger (`op_no_destination`);
   - Kaabo parks it instead, with the sponsor carrying its reserve;
   - the recipient claims it with one signature into an independent wallet;
   - the next payment to the same address goes direct.
8. A wallet still sponsored by Kaabo can't send through it until it becomes independent, and mainnet refuses to leave any wallet sponsored.
9. A memo-required exchange address, a bad amount, a bad expiry and an empty sender are all refused before anything is signed.
10. Eight people open a review and then sign at the same moment. All eight claims land, one signature each, and the sponsor is left with nothing locked ([one of them](https://stellar.expert/explorer/testnet/tx/e1350919aa93cb3e8b7a58eb6e146616d8f37281188402801477bf0bf023e137)). Without channel accounts, the second of two overlapping claims is refused as `stale-transaction` and needs a new review.

## How it works

```
sender parks USDC ──► ledger ──► Kaabo reads Horizon for this address ──► builds one transaction
   (claimable balance:            (checks issuer, expiry,                    ──► wallet signs ──► sponsor checks and countersigns ──► ledger
    recipient before T,            amount, claimant)
    sender at or after T)
```

The transaction Kaabo builds for a brand-new address. The source, which pays the fee, is a Kaabo channel account on Testnet and the sponsor on mainnet; the recipient signs:

1. `beginSponsoringFutureReserves`: the sponsor lends the reserves for what follows.
2. `createAccount` with 0 XLM.
3. `changeTrust` USDC (Circle's issuer only).
4. `claimClaimableBalance`, once for each selected payment (up to 10).
5. `endSponsoringFutureReserves`.
6. `pathPaymentStrictReceive`: at most the quoted USDC, plus 2%, under a hard cap, buys exactly 1.6 XLM (the reserves for the account and the trustline, plus 0.1 XLM for fees).
7. `revokeAccountSponsorship` and `revokeTrustlineSponsorship`: the wallet now pays its own reserves.

Stellar applies all of it or none of it. If the swap would cost more than the cap, the whole transaction fails and nothing moves. For a wallet that already exists, Kaabo leaves out the steps it doesn't need. Choosing **Stay sponsored** keeps the full USDC and skips steps 6 and 7.

The code: [`src/build.js`](src/build.js) (transactions), [`src/inbox.js`](src/inbox.js) and [`src/predicate.js`](src/predicate.js) (discovery and checks), [`src/verify.js`](src/verify.js) (countersign rule), [`src/channels.js`](src/channels.js) (channel accounts), [`src/server.js`](src/server.js) (API), [`ui/`](ui/) (browser app). The API contract and the plain-language wording for every refusal are in [docs/api.md](docs/api.md).

**Many people at once.** A Stellar transaction uses up its source account's sequence number, so if everyone's transaction came from the sponsor, two people reviewing at the same time would break each other's. Kaabo gives each open review its own *channel account*, which lends only its sequence number and pays the fee; the sponsor still does the sponsoring. Testnet starts with ten. On mainnet, set `KAABO_CHANNEL_SECRETS` to use them; the mainnet runs above were made without.

## What each Stellar feature is for

| Feature | What breaks without it |
|---|---|
| Claimable balances with time predicates | A payment to an address with no account or trustline fails, and the sender has to retry later. Parked, it waits for the recipient, who can claim before time T. The sender can take it back from T onwards. The two windows never overlap. |
| Horizon claimable-balance queries | Without them the recipient needs a link or a database from the sender. Kaabo finds the money from the address alone, including payments it didn't create. |
| Sponsored reserves | The recipient would need XLM before receiving anything, which is the problem Kaabo exists to solve. |
| Multi-operation atomic transactions | Creating, trusting, claiming and swapping would take several prompts with half-finished states in between. Here they take one signature, and nothing partial can happen. |
| DEX path payment (strict receive) | The wallet would stay dependent on the sponsor forever, or the user would need XLM from somewhere else. Instead a capped slice of the payment buys exactly the reserves needed. |
| Sponsorship revocation | The sponsor's XLM would stay locked in every wallet it ever helped. With revocation, the cost of serving each user drops back to the fee. |
| Channel accounts | Two people signing at the same time would spend the same sequence number, and one would have to start again. |
| MetaMask Stellar adapter (SEP-43) | Without it there's no signing from the wallet millions of people already have. On Testnet the temporary wallet and Varial stand in for it (see the limits below). |

## What Kaabo refuses

Every refusal has a plain-language message in the UI ([full list](docs/api.md#refusals)):
- USDC from an issuer other than Circle (`lookalike-usdc`), or any asset other than USDC;
- payments that have expired or aren't open yet;
- payments for someone else;
- payments too small to cover activation;
- a payment that was already claimed;
- a swap that would cost more than the cap;
- a sponsor without enough XLM;
- sending to an exchange address that requires a memo (SEP-29), to a frozen trustline, or to yourself;
- sending from a wallet Kaabo still sponsors, or leaving a wallet sponsored on mainnet;
- any signed transaction that differs by even one byte from the one Kaabo built.

The browser rebuilds every transaction itself (claim, send, take back) and checks the issuer, the accounts, the amounts and the swap cap before it asks the wallet to sign.

## How Kaabo differs from nearby projects

- **MetaMask alone:** a plain USDC send to a fresh Stellar address fails, and claimable balances don't appear. Kaabo works alongside MetaMask; it doesn't replace it.
- **[HOT Wallet](https://hot-labs.org/blog/how-to-receive-and-send-usdc-on-stellar-step-by-step-guide-in-hot-wallet):** the closest. Its guide says it activates USDC for free, covering the reserve, and supports claimable balances, all inside HOT Wallet. Kaabo is for the wallet the payment was already sent to: no new wallet to move to, one signature for the whole claim, and the reserves become the user's own.
- **[ClaimDrop](https://github.com/Goutbtc/claimdrop):** also a sponsored, one-transaction claim, and it also splits the expiry window exactly. It works through a bearer claim link and a new key derived on its server, on Testnet. Kaabo needs no link: it finds payments sent to an address you already own and signs with that wallet, including MetaMask on mainnet.
- **[LOBSTR](https://lobstr.freshdesk.com/support/solutions/articles/151000016655-how-to-activate-your-stellar-account-for-your-first-cash-in-moneygram-transaction):** sponsors account activation inside its own wallet, for MoneyGram cash-in. Kaabo serves whatever wallet the recipient already has, and then hands the reserves back.
- **[TitipPulang](https://github.com/lumuti118/titippulang):** remittance claims to accounts that don't exist yet, on Testnet, with onboarding and the claim as separate steps. Kaabo does both in one signature and adds the step that makes the wallet independent.

## What is real and what is a stand-in

- **Real:**
  - every transaction, on Stellar Testnet when you run it, and on mainnet in the table above;
  - discovery, which reads Horizon only (no Kaabo database);
  - the swap, against the live Testnet order book.
- **Stand-ins, on Testnet only:**
  - the "test sender" and the "lookalike" are demo routes (`/api/demo/*`) that create real Testnet payments from a throwaway account;
  - the temporary wallet is a key held in browser memory for one tab, never for real funds;
  - Testnet USDC is bought from the Testnet order book, where prices don't reflect mainnet.
- **Mainnet:** the demo routes and the temporary wallet are switched off. It needs a funded sponsor key in `~/.kaabo/sponsor.json` (`npm run start:mainnet`), which is never in this repository.

## Known limits

- MetaMask signs Stellar transactions on mainnet only. It refuses Testnet ([connect-stellar#19](https://github.com/MetaMask/connect-stellar/issues/19)), so on Testnet use the temporary wallet or Varial.
- Varial signed the full 8-operation claim on Testnet on 20 December 2026 ([0b5e2483](https://stellar.expert/explorer/testnet/tx/0b5e2483b4cd1a11bffe9b6d6dee9ca5659e3cabd7747fd1ec49ad1eea3c4f6b)), and Kaabo refused to connect while Varial was on the other network. Varial's prompt headlines the transaction as "USDC · Add Trustline"; the other steps are under its Transaction details, so Kaabo's review screen is where the swap and the fee are explained.
- MetaMask's prompt shows a maximum fee and doesn't say Kaabo pays it. Kaabo says so on the review screen.
- **Stay sponsored** exists on Testnet only, to show both outcomes. On mainnet every claim makes the wallet independent, and only independent wallets can send through Kaabo. So the sponsor's XLM is locked only while a payment is parked, and the payment's expiry bounds how long. Kaabo also pays the network fee for every send; a public deployment would need rate limits for that.
- Ten channel accounts means ten open reviews at once. Beyond that, and on mainnet by default, the sponsor is the source and an overlapping review has to be rebuilt (`stale-transaction`). Channel accounts have run on Testnet only.
- Parking and direct sends ran on mainnet (the table above). Taking a payment back and request links are tested on Testnet only.
- It handles USDC only, at most 10 payments per transaction, and reads the latest 200 ledger entries per address.
- Nobody outside the project has used Kaabo yet.

## Licence

[MIT](LICENSE)
