# probe/: the first experiments (19 December 2026)

This is the throwaway code that produced the mainnet evidence in the main README, before the product existed. It is kept unchanged as the record of what was tested. **The product is `src/` (engine and API) and `ui/` (browser app), not this folder.**

- `server.mjs`, `client.js`, `index.html`: a minimal page that parks 1 USDC and then claims it with one MetaMask signature, and a second page that makes the wallet independent. This produced transactions 1341f534, 1001b4e4 and 1a582140. It uses an unconditional recipient claim, which the engine has since replaced with an exact expiry split.
- `independent.mjs`: a testnet run in which an unrelated sender parks USDC and the recipient's balance is found from Horizon alone, then claimed, upgraded and spent.
- `dryrun.mjs`, `dryrun2.mjs`: testnet dry runs of the probe server's claim and upgrade routes.

```sh
npm run probe:testnet          # probe server on testnet (port 3189)
node probe/dryrun.mjs          # in another terminal: claim dry run
node probe/dryrun2.mjs         # upgrade dry run
```
