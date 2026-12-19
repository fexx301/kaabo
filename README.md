# Kaabo

*Kaabo* is Yoruba for "welcome". **Anyone can pay you. You sign once.**

**On 19 December 2026, 174 of the 200 most recent outstanding Circle USDC claimable balances on Stellar mainnet (1,898 USDC) were parked for addresses that couldn't take a plain USDC payment: 85 had no account, 89 no USDC trustline.** Run `npm run audit:mainnet` to measure it yourself; the script reads public Horizon data and takes about 15 seconds. It doesn't say who those recipients are or whether they know the money is there.

Picture a designer in Lagos whose client abroad owes her 20 USDC. Since October 2026 her MetaMask wallet has a Stellar address, so she shares it. It still can't take its first dollar. The account doesn't exist until someone deposits 1 XLM, and USDC needs a trustline (MetaMask's "Activate") before a payment can land. If the client sends anyway, the payment fails. The usual Stellar workaround is a *claimable balance*, which parks the money on the ledger for her address. MetaMask doesn't show those at all: no token, no activity, no notification. We checked on mainnet.

Kaabo is an inbox for that invisible money. It reads the ledger for USDC waiting for your address. Then **one signature** creates your account, adds the USDC trustline and claims the payment. By default the same transaction also makes the wallet fully yours: about 0.19 USDC is swapped for your own 1.6 XLM, and Kaabo's sponsor takes back the reserves it lent. After that the wallet works on its own in MetaMask, without Kaabo. Kaabo's sponsor pays the network fee, a fraction of a cent, and keeps nothing locked.

Kaabo is also the way to pay. The sender types an address, and Kaabo checks whether it can receive. A ready wallet gets a plain payment. An address with no account or no USDC trustline gets a **parked** payment with an expiry: the recipient can claim it before then, and the sender can take it back after. Kaabo's sponsor carries the parked payment's reserve, so the sender needs only USDC. Exchange addresses that require a memo are refused. The first payment to someone parks; the next one goes direct. A recipient can also share a request link (`/pay/G…?amount=20`); the link only fills in the form and can't sign or send anything.

Built for **Stellar Hacks: Full Orbit** (December 2026). MIT licence.

## Judge path

**60 seconds: the mainnet proof.** These are real MetaMask transactions from 19 December 2026. The recipient `GA37…O46U` started with 0 XLM and no account:

| Step | Transaction |
|---|---|
| A sender parks 1 USDC as a claimable balance. MetaMask shows nothing. | [1341f534](https://horizon.stellar.org/transactions/1341f534697bc7e4ad81ca0ea2c983720de6b347809a69168c15e4675e33ee4d) |
| One MetaMask signature creates a sponsored account, adds the trustline and claims. MetaMask then shows 1 USDC. | [1001b4e4](https://horizon.stellar.org/transactions/1001b4e4f73879232682971cfb955cedb89208471bbd265ed9fb275d2f707522/operations) |
| One MetaMask signature swaps 0.195 USDC for 1.6 XLM and revokes both sponsorships. | [1a582140](https://horizon.stellar.org/transactions/1a582140ba5cf7d4c05407e05888c667a2a550e27654054dae97b789405d9a6a/operations) |
| The wallet pays someone from MetaMask with Kaabo closed, using its own fee. | [ce17d086](https://horizon.stellar.org/transactions/ce17d086cac0bd68682b7bd0786103fa2aef8aab60bd48a3b421096a14423f7e) |

These came from the first experiment in [`probe/`](probe/README.md), which used two signatures. The product now builds the claim and the independence step as one 8-operation transaction. It has been tested on Testnet: [example](https://horizon-testnet.stellar.org/transactions/e89743016c708e239527189ec8813eae949daaa6c6c2ceebe6724b50a1faf645/operations). The same single signature through MetaMask on mainnet has not been run yet.

## How to run

**5 minutes, on Testnet.** You need Node 22.12 or later. You don't need a wallet, keys or an account.

```sh
git clone https://github.com/fexx301/kaabo && cd kaabo
npm install
npm start        # builds the browser app, funds a throwaway sponsor from friendbot, serves http://127.0.0.1:3190
```

1. Open http://127.0.0.1:3190 and choose **Try with 5 test USDC**. A separate test sender buys 5 testnet USDC and parks it for a temporary wallet that lives only in this tab. Kaabo then finds the payment on the ledger like any other. This takes about 10 seconds.
2. Choose **Send lookalike**. A 100 "USDC" from the wrong issuer arrives. It is shown with a warning and can't be selected.
3. Keep **Fund my own reserves** selected and choose **Review claim**. The review shows what you receive, the capped swap and who pays the fee. **8 operations · one transaction** lists every step.
4. Choose **Sign with test wallet**, then **Inspect on Stellar** to see the transaction on Stellar Expert.
5. Optional: under **Test sender**, park a payment that expires in 30 seconds. After it expires, Kaabo refuses to claim it and the sender can take it back.
6. **Send:** the wallet you just set up can now pay. Choose **Send USDC**, then **Open recipient wallet** to open a second temporary wallet in a new tab, and paste its address. Kaabo explains **Park for pickup**. Sign, then claim in the second tab. Send to the same address again, and this time it's a **Direct payment**. Expired parked payments appear under **View outbox** with **Take back**. **Request** creates a payment link.

### Tests

```sh
npm test             # 37 offline tests: predicates, refusals, transaction shapes for every route, signature checks, wallet-side rebuilds
npm run e2e          # 16 tests on Testnet through the API, about 4 minutes (below)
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

## How it works

```
sender parks USDC ──► ledger ──► Kaabo reads Horizon for this address ──► builds one transaction
   (claimable balance:            (checks issuer, expiry,                    ──► wallet signs ──► sponsor checks and countersigns ──► ledger
    recipient before T,            amount, claimant)
    sender at or after T)
```

The transaction Kaabo builds for a brand-new address. The sponsor is the source and pays the fee; the recipient signs:

1. `beginSponsoringFutureReserves`: the sponsor lends the reserves for what follows.
2. `createAccount` with 0 XLM.
3. `changeTrust` USDC (Circle's issuer only).
4. `claimClaimableBalance`, once for each selected payment (up to 10).
5. `endSponsoringFutureReserves`.
6. `pathPaymentStrictReceive`: at most the quoted USDC, plus 2%, under a hard cap, buys exactly 1.6 XLM (the reserves for the account and the trustline, plus 0.1 XLM for fees).
7. `revokeAccountSponsorship` and `revokeTrustlineSponsorship`: the wallet now pays its own reserves.

Stellar applies all of it or none of it. If the swap would cost more than the cap, the whole transaction fails and nothing moves. For a wallet that already exists, Kaabo leaves out the steps it doesn't need. Choosing **Stay sponsored** keeps the full USDC and skips steps 6 and 7.

The code: [`src/build.js`](src/build.js) (transactions), [`src/inbox.js`](src/inbox.js) and [`src/predicate.js`](src/predicate.js) (discovery and checks), [`src/verify.js`](src/verify.js) (countersign rule), [`src/server.js`](src/server.js) (API), [`ui/`](ui/) (browser app). The API contract and the plain-language wording for every refusal are in [docs/api.md](docs/api.md).

## What each Stellar feature is for

| Feature | What breaks without it |
|---|---|
| Claimable balances with time predicates | A payment to an address with no account or trustline fails, and the sender has to retry later. Parked, it waits for the recipient, who can claim before time T. The sender can take it back from T onwards. The two windows never overlap. |
| Horizon claimable-balance queries | Without them the recipient needs a link or a database from the sender. Kaabo finds the money from the address alone, including payments it didn't create. |
| Sponsored reserves | The recipient would need XLM before receiving anything, which is the problem Kaabo exists to solve. |
| Multi-operation atomic transactions | Creating, trusting, claiming and swapping would take several prompts with half-finished states in between. Here they take one signature, and nothing partial can happen. |
| DEX path payment (strict receive) | The wallet would stay dependent on the sponsor forever, or the user would need XLM from somewhere else. Instead a capped slice of the payment buys exactly the reserves needed. |
| Sponsorship revocation | The sponsor's XLM would stay locked in every wallet it ever helped. With revocation, the cost of serving each user drops back to the fee. |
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
- The full 8-operation transaction has been signed by MetaMask on mainnet only in its two-signature form (the table above). Varial has not been checked live.
- MetaMask's prompt shows a maximum fee and doesn't say the sponsor pays it. Kaabo says so on the review screen.
- **Stay sponsored** exists on Testnet only, to show both outcomes. On mainnet every claim makes the wallet independent, and only independent wallets can send through Kaabo. So the sponsor's XLM is locked only while a payment is parked, and the payment's expiry bounds how long. Kaabo also pays the network fee for every send; a public deployment would need rate limits for that.
- Every transaction Kaabo builds uses the sponsor's sequence number, so two built at the same moment race and the second has to be rebuilt (`stale-transaction`). A hosted version would give each request its own channel account.
- The sender side (direct, parked, take back, request links) is tested on Testnet only, not yet on mainnet.
- It handles USDC only, at most 10 payments per transaction, and reads the latest 200 ledger entries per address.
- Nobody outside the project has used Kaabo yet.

## Licence

[MIT](LICENSE)
