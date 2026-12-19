# Kaabo API: the contract the UI builds on

The engine runs with `npm start` (testnet; `npm run start:mainnet` for mainnet). It serves the UI from `public/` and the API under `/api/`. Every call is `POST` with a JSON body. Errors come back as HTTP 400 with `{ "error": "<refusal>" }`. The refusal words are listed at the end, and each needs plain wording in the UI.

## Flow

```
connect wallet → inbox → (show balances + refusals) → activate → wallet signs xdr → submit → done
```

### `config` → network facts

`{}` → `{ network, passphrase, sponsor, usdcIssuer, minClaimUsdc, swapCapUsdc, demo }`

`demo: true` means the testnet demo routes exist.

### `inbox` → what is waiting for this address, read from the ledger

`{ address }` → `{ state, independenceXlm, balances: [...] }`

- `state`: `{ exists, accountSponsoredByUs, hasTrustline, trustlineSponsoredByUs, usdc }`. When `exists: false` the wallet has never been funded.
- `balances[]`: `{ id, amount, asset, sender, createdAt, claimUntil (unix s or null), refusal }`. `refusal: null` means claimable now. Show refused ones too: a lookalike USDC deserves a visible warning.

### `activate` → build the one transaction for the wallet to sign

`{ address, balanceIds?, independent = true }`

Without `balanceIds`, Kaabo claims the claimable balances, up to 10 per transaction.

Returns `{ xdr, networkPassphrase, hash, summary }`, where `summary` is:

`{ claims, claimUsdc, createsAccount, addsTrustline, independent, swap: { xlm, cost, swapMax } | null, feePaidBy, operations: [...] }`

Show the summary before the wallet prompt. With `independent: true`, `swap.cost` USDC (never more than `swap.swapMax`) becomes `swap.xlm` XLM, which is the wallet's own reserve plus 0.1 XLM for fees. The sponsor gets its reserves back. With `independent: false` the wallet stays sponsored and holds 0 XLM.

The built transaction is valid for about 5 minutes. After that, `submit` says `stale-transaction`; call `activate` again.

### `submit` → sponsor countersigns and sends

`{ address, signed }` (the wallet-signed XDR) → `{ hash }`

The sponsor countersigns only the exact transaction it built, and only if the recipient has signed it.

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
| `no-swap-route` | No direct USDC→XLM market at the moment |
| `sponsor-unfunded` | The sponsor can't cover reserves right now |
| `missing-recipient-signature` / `transaction-changed` / `unreadable-transaction` | The signed transaction isn't the one Kaabo built; nothing was sent |
| `stale-transaction` | Too long between building and signing; start again |
| `bad-address` | Not a Stellar G… address |
| `horizon-unavailable` | The Stellar API didn't answer; retry |
