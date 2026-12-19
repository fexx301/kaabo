# Kaabo

*Kaabo* is Yoruba for "welcome". **Anyone can pay you. You sign once.**

Imagine a designer in Lagos whose client abroad owes her 20 USDC. Since October 2026 her MetaMask wallet has a Stellar address, so she shares it. It still can't take its first dollar. The account doesn't exist until someone deposits 1 XLM, and USDC needs a trustline (MetaMask's "Activate") before a payment can land. If the client sends anyway, the payment fails. The usual Stellar workaround is a *claimable balance*, which parks the money on the ledger for her address. MetaMask doesn't show those at all: no token, no activity, no notification. We checked on mainnet.

Kaabo is an inbox for that invisible money. It reads the ledger for USDC waiting for your address. Then **one signature** creates your account, adds the USDC trustline and claims the payment. By default the same transaction also makes the wallet fully yours: about 0.19 USDC is swapped for your own 1.6 XLM, and Kaabo's sponsor takes back the reserves it lent. After that the wallet works on its own in MetaMask, without Kaabo. Kaabo's sponsor pays the network fee, a fraction of a cent, and keeps nothing locked.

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

**5 minutes: run it yourself on Testnet.** You need Node 22.12 or later. You don't need a wallet, keys or an account.

```sh
git clone https://github.com/fexx301/kaabo && cd kaabo
npm install
npm start        # builds the browser app, funds a throwaway sponsor from friendbot, serves http://127.0.0.1:3190
```

1. Open http://127.0.0.1:3190 and choose **Try with 5 test USDC**. A separate test sender buys 5 testnet USDC and parks it for a temporary wallet that lives only in this tab. Kaabo then finds the payment on the ledger like any other. This takes about 10 seconds.
2. Choose **Send lookalike**. A 100 "USDC" from the wrong issuer arrives. It is shown with a warning and can't be selected.
3. Keep **Fund my own reserves** selected and choose **Review claim**. The review shows what you receive, the capped swap and who pays the fee. **8 operations · one transaction** lists every step.
4. Choose **Sign with test wallet**, then **Inspect on Stellar** to see the transaction on Horizon.
5. Optional: under **Test sender**, park a payment that expires in 30 seconds. After it expires, Kaabo refuses to claim it and the sender can take it back.

**Deeper: the tests.**

```sh
npm test         # 18 offline tests: predicates, inbox refusals, transaction shapes, signature checks, wallet-side checks
npm run e2e      # 8 tests on Testnet through the API, about 2 minutes (below)
npm run test:ui  # 4 browser tests; needs Chrome and `npm start` running in another terminal
```

`npm run e2e` runs this sequence:
1. A stranger pays and a lookalike arrives. Only the real payment is claimable, and the lookalike is refused even when requested by id.
2. A forged or altered transaction is never countersigned.
3. One signature creates the account, claims the payment and makes the wallet independent, leaving the sponsor with nothing locked.
4. The same payment can't be claimed twice.
5. The wallet then pays someone using its own XLM.
6. An expired payment is refused to the recipient and reclaimed by the sender.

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
- any signed transaction that differs by even one byte from the one Kaabo built.

The browser rebuilds the transaction itself and checks the issuer, the account, the selected claims and the swap cap before it asks the wallet to sign.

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
- If someone chooses **Stay sponsored**, the sponsor keeps 1.5 XLM locked in that wallet until it becomes independent. A public deployment would need to require independence or limit the number of sponsored wallets; this local build doesn't.
- Every activation uses the sponsor's sequence number, so two at the same moment race and the second has to be retried. A hosted version would give each request its own channel account.
- It handles USDC only, at most 10 payments per transaction, and reads the latest 200 ledger entries per address.
- Nobody outside the project has used Kaabo yet.

## Licence

[MIT](LICENSE)
