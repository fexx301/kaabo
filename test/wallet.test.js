import { Networks } from "@stellar/stellar-sdk/base";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Account, Keypair } from "@stellar/stellar-sdk/base";
import { buildActivate } from "../src/build.js";
import { NETWORKS } from "../src/config.js";
import { connect, extension, inspect, checkSignature } from "../ui/wallet.js";
import { messages, wording } from "../ui/refusals.js";
import { readFileSync } from "node:fs";

const net = NETWORKS.testnet;
const sponsor = Keypair.random().publicKey();
const config = { ...net, network: "testnet", sponsor, demo: true };
test("every documented refusal has an explanation", () => {
  const text = readFileSync(
    new URL("../docs/api.md", import.meta.url),
    "utf8",
  ).split("## Refusals")[1];
  for (const [, code] of text.matchAll(/`([a-z-]+)`/g))
    assert.ok(messages[code], code);
});

test("mainnet wording never tells users to leave reserves sponsored", () => {
  for (const code of ["not-enough-usdc-for-independence", "swap-above-cap", "no-swap-route"]) {
    assert.match(wording(code, { requireIndependence: false }), /sponsored/i);
    assert.doesNotMatch(wording(code, { requireIndependence: true }), /sponsored/i);
  }
});
test("temporary signer and locally reconstructed quote bind every operation", async () => {
  const wallet = await connect("demo", config);
  const id = "0".repeat(72);
  const snapshot = {
    state: { exists: false },
    balances: [{ id, asset: "USDC:" + net.usdcIssuer, amount: "5" }],
  };
  const tx = buildActivate({
    net,
    sponsorAccount: new Account(sponsor, "1"),
    recipient: wallet.address,
    state: snapshot.state,
    balanceIds: [id],
    independent: true,
    swapMax: 0.2,
  });
  const plan = {
    xdr: tx.toXDR(),
    networkPassphrase: net.passphrase,
    summary: {
      feePaidBy: sponsor,
      claims: 1,
      claimUsdc: 5,
      createsAccount: true,
      addsTrustline: true,
      independent: true,
      operations: tx.operations.map((o) => o.type),
      swap: { cost: 0.199, swapMax: 0.2, xlm: 1.6 },
    },
  };
  const check = () =>
    inspect(config, wallet.address, snapshot, [id], true, plan);
  const result = check();
  assert.equal(result.fee, 0.008);
  checkSignature(await wallet.sign(result.xdr), result, wallet.address);
  plan.summary.swap.swapMax = 0.21;
  assert.throws(check, /transaction-changed/);
  const hopIssuer = Keypair.random().publicKey();
  const swapPath = [{ code: "mZAR", issuer: hopIssuer }];
  const hopTx = buildActivate({
    net,
    sponsorAccount: new Account(sponsor, "1"),
    recipient: wallet.address,
    state: snapshot.state,
    balanceIds: [id],
    independent: true,
    swapMax: 0.2,
    swapPath,
  });
  const hopPlan = {
    ...plan,
    xdr: hopTx.toXDR(),
    summary: { ...plan.summary, swap: { cost: 0.18, swapMax: 0.2, xlm: 1.6, path: swapPath } },
  };
  assert.equal(inspect(config, wallet.address, snapshot, [id], true, hopPlan).summary.swap.path.length, 1);
  assert.throws(
    () => inspect(config, wallet.address, snapshot, [id], true, { ...hopPlan, summary: { ...hopPlan.summary, swap: { ...hopPlan.summary.swap, path: [] } } }),
    /transaction-changed/,
  );
  assert.throws(
    () => inspect(config, wallet.address, snapshot, [id], true, { ...hopPlan, summary: { ...hopPlan.summary, swap: { ...hopPlan.summary.swap, path: [{ code: "BAD!", issuer: hopIssuer }] } } }),
    /transaction-changed/,
  );
  await assert.rejects(
    connect("demo", {
      ...NETWORKS.mainnet,
      network: "mainnet",
      sponsor,
      demo: false,
    }),
    /wrong-network/,
  );
});
test("reconnect immediately before signing and recover one sleeping port", async () => {
  const ops = [];
  const wallet = await extension(
    {
      requestAccess: async () => {
        ops.push("connect");
        return { address: sponsor };
      },
      signTransaction: async () => {
        ops.push("sign");
        return ops.length === 3
          ? { error: { message: "Chrome port not connected" } }
          : { signedTxXdr: "yes" };
      },
    },
    "metamask",
    NETWORKS.mainnet,
  );
  assert.equal(await wallet.sign("example"), "yes");
  assert.deepEqual(ops, ["connect", "connect", "sign", "connect", "sign"]);
});
test("a dropped MetaMask port is retried on a fresh adapter, not the one holding the dead port", async () => {
  const made = [];
  const wallet = await extension(
    () => {
      const id = made.length;
      const adapter = {
        requestAccess: async () => ({ address: sponsor }),
        signTransaction: async () =>
          id === 0
            ? { error: { message: "Chrome port not connected" } }
            : { signedTxXdr: "signed-by-" + id },
      };
      made.push(adapter);
      return adapter;
    },
    "metamask",
    NETWORKS.mainnet,
  );
  assert.equal(await wallet.sign("example"), "signed-by-1");
  assert.equal(made.length, 2);
});
test("stop when the active wallet changes", async () => {
  let n = 0;
  const wallet = await extension(
    {
      requestAccess: async () => ({
        address: n++ ? Keypair.random().publicKey() : sponsor,
      }),
    },
    "metamask",
    NETWORKS.mainnet,
  );
  await assert.rejects(wallet.sign("example"), /account-changed/);
});

test("Varial checks the selected network again before opening a signing prompt", async () => {
  let network = Networks.TESTNET;
  let signed = false;
  const wallet = await extension(
    {
      isConnected: async () => ({ isConnected: true }),
      getNetwork: async () => ({ networkPassphrase: network }),
      requestAccess: async () => ({ address: sponsor }),
      signTransaction: async () => {
        signed = true;
      },
    },
    "varial",
    net,
  );
  network = Networks.PUBLIC;
  await assert.rejects(wallet.sign("example"), /wallet-network/);
  assert.equal(signed, false);
});

test("a declined signature does not trigger a retry", async () => {
  let prompts = 0;
  const wallet = await extension(
    {
      requestAccess: async () => ({ address: sponsor }),
      signTransaction: async () => {
        prompts++;
        return { error: { message: "User rejected request" } };
      },
    },
    "metamask",
    NETWORKS.mainnet,
  );
  await assert.rejects(wallet.sign("example"), /rejected/);
  assert.equal(prompts, 1);
});
