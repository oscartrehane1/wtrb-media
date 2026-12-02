import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const origin = process.env.BASE_URL ?? "http://localhost:8787";
const dir = new URL("../test-results/", import.meta.url);
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ headless: true });
const results = [];
try {
  for (const width of [390, 768, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(origin + "/", { waitUntil: "networkidle" });
    await page
      .getByRole("heading", {
        name: "Stories worth watching. Campaigns built to work.",
      })
      .waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.equal(await page.locator("video[autoplay]").count(), 0);
    if (width < 768) {
      await page.getByRole("button", { name: "Open navigation" }).click();
      await page
        .getByRole("navigation", { name: "Mobile navigation" })
        .getByRole("link", { name: "About" })
        .waitFor({ state: "visible" });
      await page.keyboard.press("Escape");
      assert.equal(
        await page
          .getByRole("button", { name: "Open navigation" })
          .getAttribute("aria-expanded"),
        "false",
      );
    }
    await page.screenshot({
      path: new URL(`cloudflare-${width}.png`, dir).pathname,
      fullPage: true,
    });
    await page
      .getByRole("link", { name: "Explore all work", exact: false })
      .click();
    await page.waitForURL("**/work");
    assert.ok(
      await page.getByRole("heading", { name: "WtRB Media portfolio" }).count(),
    );
    await page.goto(origin + "/work/dear-evan-hansen-2026");
    await page
      .getByRole("heading", { name: "Dear Evan Hansen", exact: true })
      .waitFor();
    await page.goto(origin + "/studio");
    await page.getByRole("heading", { name: "Private Studio" }).waitFor();
    await page.getByRole("link", { name: "Sign in with GitHub" }).waitFor();
    assert.equal(errors.length, 0, errors.join("\n"));
    results.push({
      width,
      overflow: false,
      pageErrors: errors,
      checks: [
        "homepage",
        "reduced-motion",
        "portfolio navigation",
        "case study",
        "private Studio sign-in",
        ...(width < 768 ? ["mobile menu Escape"] : []),
      ],
    });
    await page.close();
  }
  await writeFile(
    new URL("browser.json", dir),
    JSON.stringify(results, null, 2),
  );
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}
