# Kaabo API: the contract the UI builds on

The engine runs with `npm start` (testnet; `npm run start:mainnet` for mainnet). It serves the UI from `public/`, a liveness endpoint at `GET /healthz`, and the API under `/api/`. Every API call is `POST` with a JSON body. Errors come back as HTTP 400 (or 429 when rate-limited) with `{ "error": "<refusal>" }`. The refusal words are listed at the end, and each needs plain wording in the UI.

## Flow

```
connect wallet → inbox → (show balances + refusals) → activate → wallet signs xdr → submit → done
```

### `config` → network facts

`{}` → `{ network, passphrase, sponsor, channels, usdcIssuer, minClaimUsdc, maxUsdcPerXlm, requireIndependence, minExpirySeconds, maxExpirySeconds, demo }`

`requireIndependence: true` (mainnet) means `activate` refuses `independent: false` whenever the sponsor would keep reserves lent, so the UI shouldn't offer "Stay sponsored". The swap cap is `xlm × maxUsdcPerXlm`.

`channels` lists Kaabo's helper accounts (empty on mainnet unless `KAABO_CHANNEL_SECRETS` is set). Each open review gets its own as the transaction's source, so people signing at the same time don't use up each other's sequence number. The sponsor still does all the sponsoring. When none is free, the sponsor is the source and an overlapping review can be refused as `stale-transaction`.

`demo: true` means the testnet demo routes exist.

### `inbox` → what is waiting for this address, read from the ledger

`{ address }` → `{ state, independenceXlm, balances: [...] }`

- `state`: `{ exists, accountSponsoredByUs, hasTrustline, trustlineSponsoredByUs, usdc }`. When `exists: false` the wallet has never been funded.
- `balances[]`: `{ id, amount, asset, sender, createdAt, claimUntil (unix s or null), refusal }`. `refusal: null` means claimable now. Show refused ones too: a lookalike USDC deserves a visible warning.

### `activate` → build the one transaction for the wallet to sign

`{ address, balanceIds?, independent = true }`

Without `balanceIds`, Kaabo claims the claimable balances, up to 10 per transaction.

Returns `{ xdr, networkPassphrase, hash, summary }`, where `summary` is:

`{ claims, claimUsdc, createsAccount, addsTrustline, independent, swap: { xlm, cost, swapMax, path } | null, feePaidBy, operations: [...] }`

`feePaidBy` is the transaction's source: one of `config.channels`, or `config.sponsor`. The browser refuses any other source.

Show the summary before the wallet prompt. With `independent: true`, `swap.cost` USDC (never more than `swap.swapMax`) becomes `swap.xlm` XLM, which is the wallet's own reserve plus 0.1 XLM for fees. The sponsor gets its reserves back. XLM the wallet already has to spare is counted first, so the swap shrinks or disappears (`swap: null`); a funded wallet that only lacks the trustline adds it itself, with nothing sponsored. With `independent: false` (Testnet only) the wallet stays sponsored, holds 0 XLM, and can't send through Kaabo until it becomes independent.

The built transaction is valid for about 5 minutes. After that, `submit` says `stale-transaction`; call `activate` again.

### `submit` → sponsor countersigns and sends

`{ address, signed }` (the wallet-signed XDR) → `{ hash }`

Kaabo countersigns only the exact transaction it built, and only if the wallet has signed it. It adds only the signatures the transaction needs, because Stellar refuses spare ones.

## Sending: the other half

```
sender enters address + amount → route → send → wallet signs xdr → submit → (recipient claims, or sender reclaims after expiry)
```

### `route` → how a payment to this address would travel right now

`{ address }` (the recipient) → `{ route, reason }`

- `route: "direct"`, `reason: "ready"`: the address has an account and a Circle USDC trustline. Kaabo sends a plain payment.
- `route: "park"`, `reason: "no-account" | "no-trustline"`: a plain payment would fail (on mainnet, MetaMask warns that funds can be lost). Kaabo parks a claimable balance instead, and the recipient claims it in the inbox.
- `route: "refuse"`, `reason: "memo-required" | "recipient-not-authorized"`: Kaabo won't send at all.

Call it while the sender types the address, so the UI can explain the route before any amount is entered.

### `send` → build the one transaction for the sender's wallet to sign

`{ address (sender), to, amount, expiresIn = 604800 }` → `{ xdr, networkPassphrase, hash, summary }`

- `summary`: `{ route, reason, to, amount, expiresAt (unix s, park only), feePaidBy, reserveCarriedBy (park only), operations }`.
- `amount` is a decimal string with at most 7 places. `expiresIn` is in seconds, between `config.minExpirySeconds` (20 on Testnet, 3600 on mainnet) and `config.maxExpirySeconds` (30 days). It is used only when the payment is parked.
- **Direct:** one `payment` signed by the sender.
- **Park:** `beginSponsoringFutureReserves` → `createClaimableBalance` → `endSponsoringFutureReserves`. Kaabo's sponsor carries the balance's reserve (1 XLM for two claimants), so a sender holding only USDC can still pay. The reserve returns to the sponsor when the payment is claimed or reclaimed. The recipient can claim before `expiresAt`; the sender can reclaim from then on, and never both.
- Kaabo pays the network fee on both routes (`feePaidBy`).
- Then sign `xdr` in the wallet and call `submit` with the sender's address, the same as for `activate`.

### `outbox` → what this sender parked that nobody has claimed yet

`{ address }` → `{ payments: [{ id, amount, to, createdAt, claimUntil, status: "waiting" | "reclaimable" }] }`

A payment leaves the outbox when the recipient claims it or the sender reclaims it. The ledger keeps no "claimed" record to list here; it shows only what is still parked.

### `reclaim` → take back an expired payment

`{ address, balanceId }` → `{ xdr, networkPassphrase, hash, summary }`

This works only for an outbox entry with `status: "reclaimable"`. Sign it, then call `submit`.

### Testnet demo routes (only when `config.demo`)

- `demo/park` `{ address, amount = 5, expiresIn = 604800 }` → `{ hash, sender }`: a stranger (not the sponsor) buys testnet USDC and parks it for `address`. The recipient can claim before expiry; the stranger can reclaim after it.
- `demo/lookalike` `{ address }` → `{ hash }`: parks 100 "USDC" from the wrong issuer, to show the warning.
- `demo/reclaim` `{ balanceId }` → `{ hash }`: the stranger takes back an expired payment.

## Wallet signing (lessons from the mainnet runs)

- **MetaMask** signs Stellar **mainnet only**; it refuses testnet ([connect-stellar#19](https://github.com/MetaMask/connect-stellar/issues/19)). For testnet use Varial (formerly Freighter), xBull or LOBSTR through [Stellar Wallets Kit](https://stellarwalletskit.dev).
- MetaMask adapter: `MetaMaskStellarAdapter` from `@metamask/connect-stellar`. The package index imports Wallets Kit, so if you don't use the kit, import `dist/adapter.mjs` directly.
- MetaMask's MV3 worker sleeps when idle and drops the page's port ("Chrome port not connected"). Call `requestAccess()` again right before `signTransaction`, and retry once on a port error.
- Disable the sign button while a prompt is open. A double click queued a duplicate prompt.
- MetaMask's prompt shows a *maximum* "Network fee" (0.005 XLM for 5 ops) and doesn't say who pays. Tell the user beforehand that the sponsor pays it; the ledger charged 0.00005 XLM.
- Before Kaabo, a claimable balance is **invisible** in MetaMask (no token, no activity, no notification). That is the opening line of the story.

## Refusals

| Word | Meaning for the person |
|---|---|
| `lookalike-usdc` | Called USDC but not Circle's. Do not trust it. |
| `unsupported-asset` | Not USDC; Kaabo only handles USDC |
| `not-claimable-now` | Expired (the sender can take it back), or not yet open |
| `below-minimum` | Too small to cover activation |
| `not-for-this-address` | This payment belongs to someone else |
| `balance-unavailable` | Already claimed or reclaimed |
| `already-claimed` | Someone claimed it between building and sending |
| `nothing-to-do` | Nothing waiting, and the wallet is already independent |
| `too-many-balances` | More than 10 at once; claim in batches |
| `not-enough-usdc-for-independence` | Not enough USDC to buy the wallet's own XLM |
| `swap-above-cap` | XLM costs more than the cap right now; try later or skip independence |
| `no-swap-route` | No USDC→XLM DEX path at the moment |
| `sponsor-unfunded` | The sponsor can't cover reserves right now |
| `missing-recipient-signature` / `transaction-changed` / `unreadable-transaction` | The signed transaction isn't the one Kaabo built; nothing was sent |
| `stale-transaction` | Too long between building and signing; start again |
| `bad-address` | Not a Stellar G… address |
| `independence-required` | Mainnet only: the claim must also make the wallet independent (`independent: true`) |
| `sender-sponsored` | The sender's wallet still has reserves lent by Kaabo; it must become independent before sending |
| `duplicate-balance` | The same balance id was listed twice |
| `bad-request` / `post-only` | The body isn't a JSON object, or the method isn't POST |
| `same-address` | The sender and recipient are the same |
| `bad-amount` | Not a positive amount with at most 7 decimal places |
| `bad-expiry` | The claim window is outside the allowed range |
| `sender-not-found` | The sending address has no account yet |
| `sender-insufficient-usdc` | The sender doesn't hold enough Circle USDC |
| `memo-required` | The recipient is an exchange-style address that requires a memo (SEP-29); Kaabo won't send |
| `recipient-not-authorized` | The recipient's USDC trustline is frozen |
| `recipient-limit` | The recipient's trustline limit is below the amount |
| `recipient-changed` | The recipient's account changed between review and submission; nothing was sent |
| `horizon-unavailable` | The Stellar API didn't answer; retry |
| `rate-limited` | Too many requests from this connection; wait a minute and try again |
