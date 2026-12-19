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
  await expect(page.getByText("Maximum exchange")).toHaveCount(0);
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
