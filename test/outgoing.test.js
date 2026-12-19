import test from "node:test";
import assert from "node:assert/strict";
import { Account, Keypair } from "@stellar/stellar-sdk/base";
import { NETWORKS } from "../src/config.js";
import { buildSend, buildSenderReclaim } from "../src/send.js";
import { inspectPayment } from "../ui/wallet.js";
const net = NETWORKS.testnet;
const [sponsor, sender, to] = Array.from({ length: 3 }, () =>
  Keypair.random().publicKey(),
);
const config = { ...net, sponsor, network: net.name, demo: true };
const args = () => ({
  net,
  sender,
  sponsorAccount: new Account(sponsor, "18"),
});
const encode = (tx, summary) => ({
  networkPassphrase: net.passphrase,
  xdr: tx.toXDR(),
  summary: { ...summary, operations: tx.operations.map((o) => o.type) },
});
for (const route of ["direct", "park"])
  test("bind " + route + " review to recipient, amount and route", () => {
    const intent = {
      kind: "send",
      to,
      amount: "1.2345678",
      seconds: 604800,
      route,
      reason: route === "park" ? "no-account" : "ready",
    };
    const summary = {
      ...intent,
      expiresAt:
        route === "park"
          ? Math.floor(Date.now() / 1000) + intent.seconds
          : null,
      feePaidBy: sponsor,
      reserveCarriedBy: route === "park" ? sponsor : null,
    };
    const build = (changes = {}) =>
      encode(
        buildSend({ ...args(), recipient: to, ...summary, ...changes }),
        summary,
      );
    const check = (p) => inspectPayment(config, sender, intent, p);
    assert.equal(check(build()).summary.route, route);
    assert.throws(
      () => check(build({ amount: "1.2345679" })),
      /transaction-changed/,
    );
    assert.throws(
      () => check(build({ recipient: sponsor })),
      /transaction-changed/,
    );
    if (route === "park")
      assert.throws(
        () => check(build({ expiresAt: summary.expiresAt + 60 })),
        /transaction-changed/,
      );
    assert.throws(
      () => check({ ...build(), summary: { ...summary, route: "refuse" } }),
      /recipient-changed/,
    );
  });
test("a reclaim signature cannot be substituted for another balance", () => {
  const intent = {
    kind: "reclaim",
    status: "reclaimable",
    id: "0".repeat(72),
    to,
    amount: "2.0000000",
  };
  const inspect = (id) =>
    inspectPayment(
      config,
      sender,
      intent,
      encode(buildSenderReclaim({ ...args(), balanceId: id }), {
        amount: intent.amount,
        to,
      }),
    );
  assert.equal(inspect(intent.id).summary.balanceId, intent.id);
  assert.throws(() => inspect("0".repeat(71) + "1"), /transaction-changed/);
});

import { parseRequest, requestURL } from "../ui/requests.js";
test("payment links carry only an address and optional exact decimal amount", () => {
  const url = requestURL("http://localhost:3190", to, "20");
  assert.equal(url, "http://localhost:3190/pay/" + to + "?amount=20");
  assert.deepEqual(parseRequest(new URL(url)), { to, amount: "20" });
  assert.deepEqual(parseRequest(new URL(url.split("?")[0])), {
    to,
    amount: "",
  });
  assert.throws(() => parseRequest(new URL(url + "&amount=500")), /bad-amount/);
  assert.throws(
    () => parseRequest(new URL(url.replace(to, "invalid"))),
    /bad-address/,
  );
  for (const value of [
    "-1",
    "0",
    "Infinity",
    "1e2",
    "1.00000001",
    "999999999.0000003",
  ])
    assert.throws(
      () => requestURL("http://localhost", to, value),
      /bad-amount/,
    );
});
