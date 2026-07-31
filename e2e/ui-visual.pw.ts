import fs from "node:fs/promises";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const viewports = [
  { name: "mobile-375", width: 375, height: 812 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "desktop-1440", width: 1440, height: 1000 }
];

const populatedRoutes = [
  { name: "dashboard", path: "/?demo=populated" },
  { name: "collect", path: "/collect?demo=populated" },
  { name: "review", path: "/review?card=demo-card-03&demo=populated" },
  { name: "library", path: "/library?demo=populated" },
  { name: "card-detail", path: "/cards/demo-card-01?demo=populated" },
  { name: "search", path: "/search?q=AI%20产品评测&demo=populated" }
];

async function waitForApp(page: Page) {
  await expect(page.locator("#main-content h1").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function saveReviewScreenshot(page: Page, viewport: string, name: string) {
  const directory = path.resolve("artifacts", "ui-qa", viewport);
  await fs.mkdir(directory, { recursive: true });
  await page.screenshot({
    path: path.join(directory, `${name}.jpg`),
    fullPage: true,
    type: "jpeg",
    quality: 82
  });
}

for (const viewport of viewports) {
  test.describe(`${viewport.name} visual acceptance`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const route of populatedRoutes) {
      test(`${route.name} populated state is responsive and accessible`, async ({ page }) => {
        await page.goto(route.path);
        await waitForApp(page);

        const overflow = await page.evaluate(() => ({
          body: document.body.scrollWidth,
          viewport: document.documentElement.clientWidth,
          offenders: Array.from(document.querySelectorAll<HTMLElement>("body *"))
            .map((element) => {
              const rect = element.getBoundingClientRect();
              return {
                selector: `${element.tagName.toLowerCase()}.${element.className || ""}`,
                left: Math.round(rect.left),
                right: Math.round(rect.right),
                width: Math.round(rect.width)
              };
            })
            .filter((item) => item.left < -1 || item.right > window.innerWidth + 1)
            .slice(0, 8)
        }));
        expect(overflow.body, JSON.stringify(overflow.offenders, null, 2))
          .toBeLessThanOrEqual(overflow.viewport);

        const accessibility = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze();
        const materialViolations = accessibility.violations.filter(
          (violation) => violation.impact === "critical" || violation.impact === "serious"
        );
        expect(materialViolations, JSON.stringify(materialViolations, null, 2)).toEqual([]);

        if (route.name === "review") {
          await expect(page.locator(".review-set-summary")).toBeVisible();
          await expect(page.getByText("每张卡片仍独立确认和留痕")).toBeVisible();
          await expect(page.getByRole("button", { name: "确认所选合格卡片" })).toBeVisible();
          await expect(page.getByRole("button", { name: "仅看需关注" })).toBeVisible();
          await expect(page.locator(".image-evidence:visible").first()).toBeVisible();
          await expect(page.getByText("整合文字段落").filter({ visible: true }).first()).toBeVisible();
          await expect(page.getByText("语义可靠性").filter({ visible: true }).first()).toBeVisible();
          await expect(page.getByText("低").filter({ visible: true }).first()).toBeVisible();
          await expect(page.locator(".evidence-block-review:visible").first()).toBeEditable();
          await expect(page.locator(".verify-ocr")).toHaveCount(0);
          await expect(page.getByText("请先逐条核验图片 OCR 证据")).toHaveCount(0);
          await expect(page.getByRole("button", { name: /确认并入库/u })).toBeEnabled();
        }
        if (route.name === "search") {
          await expect(page.getByLabel("检索目的")).toBeVisible();
          await expect(page.locator(".result-type-row").first()).toBeVisible();
        }
        if (route.name === "card-detail") {
          await expect(page.locator(".asset-kicker .type-badge")).toBeVisible();
        }

        await saveReviewScreenshot(page, viewport.name, `${route.name}-populated`);
      });
    }

    test("representative empty and error states remain truthful", async ({ page }) => {
      await page.route("**/api/cards", async (route) => {
        if (route.request().method() === "GET") {
          await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
          return;
        }
        await route.continue();
      });

      for (const state of [
        { name: "dashboard-empty", path: "/" },
        { name: "review-empty", path: "/review" },
        { name: "library-empty", path: "/library" },
        { name: "search-empty", path: "/search" }
      ]) {
        await page.goto(state.path);
        await waitForApp(page);
        await expect(page.locator(".state-panel, .search-start").first()).toBeVisible();
        await saveReviewScreenshot(page, viewport.name, state.name);
      }

      await page.unroute("**/api/cards");
      await page.route("**/api/cards", (route) =>
        route.fulfill({ status: 503, contentType: "application/json", body: "{}" })
      );
      await page.goto("/");
      await expect(page.locator('[role="alert"]')).toBeVisible();
      await saveReviewScreenshot(page, viewport.name, "dashboard-error");
    });

    test("complete share text and pure URLs submit without native URL blocking", async ({ page }) => {
      await page.goto("/collect?demo=populated");
      await waitForApp(page);
      const field = page.locator("#source-url");
      const shareText = [
        "70 【AI产品经理面试题：什么场景下不适合用 RAG？ - 示例作者 | 小红书】",
        "😆 syntheticShareCode 😆",
        "https://www.xiaohongshu.com/discovery/item/fixture?xsec_token=synthetic-token="
      ].join(" ");
      await field.fill(shareText);
      await expect(field).toHaveValue(shareText);
      await page.locator("#collect-form button[type='submit']").click();
      await expect(page.locator("#collect-feedback .state-panel.success")).toBeVisible();

      await page.reload();
      await waitForApp(page);
      await field.fill("https://www.xiaohongshu.com/explore/fixture");
      await page.locator("#collect-form button[type='submit']").click();
      await expect(page.locator("#collect-feedback .state-panel.success")).toBeVisible();

      const overflow = await field.evaluate((element) => ({
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
    });
  });
}

test("classified input failure preserves complete share text only in the field", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.route("**/api/cards", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" })
  );
  await page.route("**/api/ingestions", (route) =>
    route.fulfill({
      status: 400,
      contentType: "application/json",
      body: JSON.stringify({
        code: "source_url_missing",
        message: "没有找到小红书链接，请粘贴小红书分享内容或链接。"
      })
    })
  );
  await page.goto("/collect");
  await waitForApp(page);
  const input = "70 【只有标题和分享码】 😆 syntheticShareCode 😆";
  await page.locator("#source-url").fill(input);
  await page.locator("#collect-form button[type='submit']").click();
  await expect(page.locator("#source-url")).toHaveValue(input);
  await expect(page.getByText("没有找到小红书链接，请粘贴小红书分享内容或链接。")).toBeVisible();
  expect(page.url()).not.toContain(encodeURIComponent(input));
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("mobile keyboard order exposes skip navigation and primary controls", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/collect?demo=populated");
  await waitForApp(page);
  await expect(page.locator("#main-content")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("#source-url")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("#collect-form button[type='submit']")).toBeFocused();
});

test("eligible grouped-review batch action resumes at the next task", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/review?card=demo-card-06&demo=populated");
  await waitForApp(page);
  await expect(page.locator(".batch-card:checked")).toHaveCount(1);
  await page.getByRole("button", { name: "确认所选合格卡片" }).click();
  await expect(page).toHaveURL(/\/review/u);
  await expect(page.locator(".review-set-summary")).toBeVisible();
  await expect(page.getByText("组审核任务")).toBeVisible();
});
