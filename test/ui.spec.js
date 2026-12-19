import { test, expect } from "@playwright/test";
const shot = (page, name) =>
  page.screenshot({
    path: "/tmp/kaabo-" + name + ".png",
    fullPage: true,
    animations: "disabled",
  });
test("welcome and read-only controls fit mobile and desktop", async ({
  page,
}) => {
  page.on("pageerror", (e) => console.error(e.message));
  await page.goto("/");
  await expect(page.getByText("Try with 5 test USDC")).toBeVisible({
    timeout: 6000,
  });
  for (const width of [1440, 390, 320, 834, 1104]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.evaluate(() => document.fonts.ready);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBe(width);
    await shot(page, width);
  }
  await page.getByText("How it works").click();
  await expect(page.locator("dialog")).toContainText("Sign once");
  await page.keyboard.press("Escape");
  await page.getByText("Check an address").click();
  await page.locator("[name=address]").fill("invalid");
  await page.getByText("Search inbox").click();
  await expect(page.getByRole("alert")).toContainText("beginning with G");
});
test("temporary Testnet wallet, lookalike and independent claim", async ({
  page,
}) => {
  page.on("pageerror", (e) => console.error(e.message));
  page.on("response", async (r) => {
    if (r.url().includes("/api/"))
      console.log(
        r.url().split("/api/")[1],
        r.status(),
        r.ok() ? "" : (await r.json()).error,
      );
  });
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto("/");
  await page.getByText("Try with 5 test USDC").click({ timeout: 8000 });
  await expect(page.getByText("Circle USDC", { exact: true })).toBeVisible();
  await page.getByText("Send lookalike").click();
  await expect(page.getByText("Lookalike USDC", { exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(1);
  await shot(page, "inbox");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot(page, "mobile-inbox");
  await page.getByText("Review claim").click();
  await expect(page.getByText("Review before signing")).toBeVisible({
    timeout: 25000,
  });
  await expect(page.locator("main")).toContainText("8 operations");
  await expect(page.locator("main")).toContainText(
    "Kaabo pays the network fee",
  );
  await shot(page, "review");
  await page.getByText("Sign with test wallet").click();
  await expect(
    page.getByText("Payment claimed", { exact: true }),
  ).toBeVisible();
  console.log(
    "Ledger receipt",
    await page.locator(".receipt a").getAttribute("href"),
  );
  await shot(page, "success");
  await page.getByText("Back to inbox").click();
  await expect(page.locator("main")).toContainText("0 eligible");
});

test("sponsored first claim, later independence, then sender reclaim", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByText("Try with 5 test USDC").click();
  await page.getByText("Stay sponsored").click({ timeout: 60000 });
  await page.getByText("Review claim").click();
  await expect(page.getByText(/5 operations/)).toBeVisible();
  await expect(page.getByText("Swapped for XLM")).toHaveCount(0);
  await page.getByText("Sign with test wallet").click();
  await expect(
    page.getByText("Payment claimed", { exact: true }),
  ).toBeVisible();
  await page.getByText("Back to inbox").click();
  await page.getByText("Fund my own reserves").click();
  await page.getByText("Review wallet setup").click();
  await expect(page.getByText(/3 operations/)).toBeVisible();
  await page.getByText("Sign with test wallet").click();
  await expect(page.getByText("Wallet ready", { exact: true })).toBeVisible();
  await page.getByText("Back to inbox").click();
  await page.getByRole("button", { name: "Test sender" }).click();
  await page.locator("[name=duration]").selectOption("30");
  await page.getByText("Send test payment").click();
  await expect(page.getByRole("checkbox")).toBeVisible();
  await expect(page.getByText("Reclaim as test sender")).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.getByText("Reclaim as test sender").click();
  await expect(page.getByText(/The expired payment returned/)).toBeVisible();
});

test("simulated mainnet configuration keeps demo actions out of the page", async ({
  page,
}) => {
  await page.route("**/api/config", async (route) => {
    const { NETWORKS } = await import("../src/config.js");
    const { Keypair } = await import("@stellar/stellar-sdk/base");
    await route.fulfill({
      json: {
        ...NETWORKS.mainnet,
        network: "mainnet",
        demo: false,
        sponsor: Keypair.random().publicKey(),
      },
    });
  });
  await page.goto("/");
  await expect(page.getByText("Connect MetaMask")).toBeVisible();
  await expect(page.getByText("Try with 5 test USDC")).toHaveCount(0);
  await page.getByRole("button", { name: "Connect wallet" }).click();
  await expect(page.locator("dialog")).not.toContainText("Temporary");
  await expect(page.locator("dialog")).toContainText("MetaMask");
});

test("two temporary wallets park, claim, send direct, then take back a separate expired payment", async ({
  page: sender,
  context,
}) => {
  test.setTimeout(300000);
  const shotSend = async (name) => shot(sender, "send-" + name);
  const observe = (p) => {
    p.on("pageerror", (e) => console.error(e.message));
    p.on("response", async (r) => {
      if (!r.url().includes("/api/")) return;
      const action = r.url().split("/api/")[1];
      if (action === "outbox" && r.ok()) return;
      const body = await r.json().catch(() => ({}));
      console.log(
        action,
        r.status(),
        body.error ||
          body.route ||
          body.summary?.route ||
          (action === "submit" ? body.hash : ""),
      );
    });
  };
  observe(sender);
  await sender.setViewportSize({ width: 1440, height: 930 });
  await sender.goto("/");
  await sender.getByText("Try with 5 test USDC").click();
  const claim = async (page) => {
    await page.getByText("Review claim").click({ timeout: 60000 });
    await page.getByText("Sign with test wallet").click({ timeout: 30000 });
    await expect(
      page.getByText("Payment claimed", { exact: true }),
    ).toBeVisible();
  };
  await claim(sender);
  await sender.getByText("Send USDC", { exact: true }).click();
  async function fresh() {
    const pending = context.waitForEvent("page");
    await sender.getByText("Open recipient wallet").click();
    const p = await pending;
    observe(p);
    await p.getByText("Copy address").waitFor();
    await p.locator(".account").click();
    const address = await p.locator("dialog code").textContent();
    await p.keyboard.press("Escape");
    return { p, address };
  }
  const { p: recipient, address } = await fresh();
  const to = sender.locator("[name=to]"),
    value = sender.locator("[name=amount]");
  const review = sender.getByText("Review payment");
  await to.fill(address);
  await expect(sender.getByText("Park for pickup")).toBeVisible();
  await expect(value).toHaveValue("");
  await value.fill("0.1");
  await expect(review).toBeDisabled();
  await value.fill("1.2500001");
  await shotSend("park");
  await sender.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => sender.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390);
  await shotSend("phone");
  await review.click();
  await expect(sender.getByText("Park this payment?")).toBeVisible();
  await expect(sender.locator("main")).toContainText("1.2500001 USDC");
  await shotSend("review");
  await sender.getByText("Sign with test wallet").click();
  await sender.getByText("View outbox").click({ timeout: 60000 });
  await expect(sender.locator("#outgoing")).toContainText("Waiting");
  await recipient.getByText("Refresh", { exact: true }).click();
  await claim(recipient);
  await sender.getByText("Refresh", { exact: true }).click();
  await expect(sender.locator("#outgoing")).toContainText("No parked payments");
  await to.fill(address);
  await expect(sender.getByText("Direct payment")).toBeVisible();
  await expect(sender.locator("[name=window]")).toBeHidden();
  await value.fill("0.25");
  await review.click();
  await expect(sender.getByText("Send directly?")).toBeVisible();
  await sender.getByText("Sign with test wallet").click();
  await expect(sender.getByText("Payment delivered")).toBeVisible();
  await sender.getByText("Back to send").click();
  const third = await fresh();
  await to.fill(third.address);
  await sender.locator("[name=window]").selectOption("30");
  await value.fill("1");
  await review.click();
  await sender.getByText("Sign with test wallet").click();
  await sender.getByText("View outbox").click({ timeout: 60000 });
  await expect(sender.getByText("Take back", { exact: true })).toBeVisible();
  await sender.setViewportSize({ width: 1440, height: 930 });
  await shotSend("outbox");
  await sender.getByText("Take back", { exact: true }).click();
  await expect(sender.getByText("Take back USDC?")).toBeVisible();
  await sender.getByText("Sign with test wallet").click();
  await expect(sender.getByText("Payment returned")).toBeVisible();
  await sender.getByText("Back to send").click();
  await expect(sender.locator("#outgoing")).toContainText("No parked payments");
});

test("ignore stale route responses and block memo-required, frozen and self payments", async ({
  page,
}) => {
  const { Keypair } = await import("@stellar/stellar-sdk/base");
  const [first, second, third, fourth] = Array.from({ length: 4 }, () =>
    Keypair.random().publicKey(),
  );
  let own;
  await page.route("**/api/inbox", async (route) => {
    own = route.request().postDataJSON().address;
    await route.fulfill({
      json: {
        balances: [],
        state: { exists: true, hasTrustline: true, usdc: 12 },
        independenceXlm: 0,
      },
    });
  });
  await page.route("**/api/outbox", (route) =>
    route.fulfill({ json: { payments: [] } }),
  );
  await page.route("**/api/route", async (route) => {
    const { address } = route.request().postDataJSON();
    if (address === first)
      await new Promise((resolve) => setTimeout(resolve, 900));
    await route.fulfill({
      json:
        address === first
          ? { route: "direct", reason: "ready" }
          : address === fourth
            ? { route: "park", reason: "no-trustline" }
            : {
                route: "refuse",
                reason:
                  address === second
                    ? "memo-required"
                    : "recipient-not-authorized",
              },
    });
  });
  await page.goto("/?recipient=demo");
  await page.getByText("Send USDC", { exact: true }).click();
  const field = page.locator("[name=to]");
  await field.fill(own);
  await expect(page.getByText(/can't send to your own/)).toBeVisible();
  const started = page.waitForRequest("**/api/route");
  await field.fill(first);
  await started;
  const stale = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/route") &&
      r.request().postDataJSON().address === first,
  );
  await field.fill(second);
  await expect(page.getByText(/requires a memo/)).toBeVisible();
  await stale;
  await page.locator("[name=amount]").fill("1");
  await expect(page.getByText("Review payment")).toBeDisabled();
  await field.fill(third);
  await expect(page.getByText(/has been frozen/)).toBeVisible();
  await field.fill(fourth);
  await expect(page.getByText(/has not activated USDC/)).toBeVisible();
  await page.locator("[name=amount]").fill("1.00000001");
  await expect(page.getByText("Review payment")).toBeDisabled();
  await page.locator("[name=amount]").fill("1");
  await page.route("**/api/send", (route) =>
    route.fulfill({ json: { summary: { route: "direct", reason: "ready" } } }),
  );
  await page.getByText("Review payment").click();
  await expect(page.locator(".wrap.error")).toContainText("wallet changed");
  await expect(page.getByText("Sign with test wallet")).toHaveCount(0);
});

test("request link opens without signing and carries its reviewed amount into a funded demo", async ({
  page,
  context,
}) => {
  await page.goto("/?recipient=demo");
  await page.getByRole("button", { name: "Request", exact: true }).click();
  await page.locator("[name=ask]").fill("1.2500001");
  await page.getByText("Create link").click();
  const url = await page.locator("#request-url code").textContent();
  expect(url).toMatch(/\/pay\/G[A-Z2-7]{55}\?amount=1.2500001$/);
  const payer = await context.newPage();
  const actions = [];
  payer.on("request", (req) => {
    if (req.url().includes("/api/")) actions.push(req.url().split("/api/")[1]);
  });
  await payer.goto(url);
  await expect(payer.locator("main h2")).toHaveText("1.2500001 USDC");
  expect(actions).toEqual(["config"]);
  await payer.getByText("Try with 5 test USDC").click();
  await payer.getByText("Review claim").click({ timeout: 60000 });
  await payer.getByText("Sign with test wallet").click();
  await expect(payer.locator(".delta")).toContainText("0.00 XLM");
  await payer.getByText("Send USDC", { exact: true }).click();
  await expect(payer.getByText("Park for pickup")).toBeVisible();
  await expect(payer.locator("[name=to]")).toHaveValue(
    new URL(url).pathname.slice(5),
  );
  await expect(payer.locator("[name=amount]")).toHaveValue("1.2500001");
  expect(actions).not.toContain("send");
});
