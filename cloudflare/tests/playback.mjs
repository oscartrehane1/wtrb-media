import { chromium } from "playwright";
import { writeFile, mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
const origin = "https://wtrb-media-staging.oscartrehane.workers.dev",
  browser = await chromium.launch({ headless: true }),
  report = [];
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } }),
      requested = [];
    page.on("request", (r) => {
      if (/hero-(desktop|mobile)\.mp4/.test(r.url())) requested.push(r.url());
    });
    await page.goto(origin, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () => {
        const v = document.querySelector(".hero__video");
        return v && v.readyState >= 2 && v.currentTime > 0;
      },
      {},
      { timeout: 60000 },
    );
    const hero = await page.locator(".hero__video").evaluate((v) => ({
      source: v.currentSrc,
      width: v.videoWidth,
      height: v.videoHeight,
      duration: v.duration,
      muted: v.muted,
      loop: v.loop,
      playsInline: v.playsInline,
      time: v.currentTime,
    }));
    assert.equal(hero.muted, true);
    assert.equal(hero.loop, true);
    assert.equal(hero.playsInline, true);
    assert.ok(
      hero.source.includes(width < 768 ? "hero-mobile" : "hero-desktop"),
    );
    assert.ok(
      !requested.some((u) =>
        u.includes(width < 768 ? "hero-desktop" : "hero-mobile"),
      ),
    );
    await page.getByRole("button", { name: /Sound off/ }).click();
    assert.equal(
      await page.locator(".hero__video").evaluate((v) => v.muted),
      false,
    );
    await page.getByRole("button", { name: /Sound on/ }).click();
    await page.locator(".hero__video").evaluate((v) => v.pause());
    report.push({
      viewport: width,
      hero,
      correctSingleVariant: true,
      soundToggle: true,
    });
    if (width === 1440) {
      await page
        .getByRole("button", { name: "Explore Oslo, Before the Winter" })
        .click();
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      const player = dialog.locator("video");
      await player.evaluate((v) => v.play());
      await page.waitForFunction(
        () => {
          const v = document.querySelector('[role="dialog"] video');
          return v && v.readyState >= 2 && v.currentTime > 0;
        },
        {},
        { timeout: 60000 },
      );
      const horizontal = await player.evaluate((v) => ({
        width: v.videoWidth,
        height: v.videoHeight,
        duration: v.duration,
      }));
      assert.ok(horizontal.width > horizontal.height);
      await player.evaluate((v) => {
        v.currentTime = Math.min(10, v.duration / 2);
      });
      await page.waitForFunction(
        () => {
          const v = document.querySelector('[role="dialog"] video');
          return v && !v.seeking && v.currentTime >= 9;
        },
        {},
        { timeout: 30000 },
      );
      await dialog.getByRole("button", { name: /Vertical film/ }).click();
      await player.evaluate((v) => v.play());
      await page.waitForFunction(
        () => {
          const v = document.querySelector('[role="dialog"] video');
          return v && v.videoHeight > v.videoWidth && v.readyState >= 2;
        },
        {},
        { timeout: 60000 },
      );
      const vertical = await player.evaluate((v) => ({
        width: v.videoWidth,
        height: v.videoHeight,
        duration: v.duration,
      }));
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "detached" });
      assert.equal(await page.getByRole("dialog").count(), 0);
      report.push({
        project: "Oslo",
        horizontal,
        vertical,
        seeking: true,
        escapeCloses: true,
      });
    }
    await page.close();
  }
  await mkdir(new URL("../test-results/", import.meta.url), {
    recursive: true,
  });
  await writeFile(
    new URL("../test-results/playback.json", import.meta.url),
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
