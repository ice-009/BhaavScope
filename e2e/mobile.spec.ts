import { readFileSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { chartCell, expect, openChartPage, openDockTab, openTerminal, test } from "./fixtures";
import type { FlowBoard } from "../src/core/flow/types";

// Phone and tablet widths (#139, #191). At 390 px the terminal once went blank: tabs ran
// past the screen and tapping one scrolled the whole terminal sideways. These pin that
// nothing widens the page: every Trading section and Portfolio fill a phone's width with
// the section strip in view, the Chart page comes back full size, and the iPad-portrait
// top bar and sidebar drawer stay on screen.

const screen = JSON.parse(readFileSync(path.join(__dirname, "../src/test/fixtures/valueScreen.json"), "utf8"));
const day = Date.UTC(2026, 10, 12);
const asOf = day + (4 * 60 + 20) * 60_000;
const board: FlowBoard = {
  asOf,
  day,
  mode: "watch",
  engineVersion: 1,
  instrument: "cash",
  market: { nifty: null, bank: null, vix: null, breadth: { up: 0, down: 0, oneSidedUp: 0, oneSidedDown: 0, total: 0 }, phase: "prime" },
  bull: [],
  bear: [],
  sectors: [],
  dots: [],
  picksToday: [],
  freshness: { stale: false, quotesAt: asOf, missingMinutes: 0 },
};

async function serveFixtures(page: Page) {
  await page.route(/\/api\/value(\?|$)/, (route) => route.fulfill({ json: { status: "ready", screen } }));
  await page.route("**/api/flow/board?*", (route) => route.fulfill({ json: { status: "ready", board } }));
}

/** Nothing scrolls the page or the terminal sideways. */
async function expectNoSidewaysScroll(page: Page) {
  const widths = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    window: window.innerWidth,
    terminalScroll: document.querySelector(".tx-root")?.scrollLeft ?? 0,
  }));
  expect(widths.page, "the page is no wider than the window").toBeLessThanOrEqual(widths.window);
  expect(widths.terminalScroll, "the terminal hasn't scrolled sideways").toBe(0);
}

/** The element's box lies inside the window. */
async function expectOnScreen(page: Page, selector: string) {
  const box = await page.locator(selector).first().boundingBox();
  const width = page.viewportSize()!.width;
  expect(box, `${selector} is laid out`).not.toBeNull();
  expect(box!.x, `${selector} starts on screen`).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width, `${selector} ends on screen`).toBeLessThanOrEqual(width + 0.5);
  return box!;
}

/** The open section is wholly inside Trading's scrolling section strip (not cut off at its edge). */
const activeSectionInStrip = (page: Page) =>
  page.evaluate(() => {
    const strip = document.querySelector(".tx-secnav")?.getBoundingClientRect();
    const link = document.querySelector(".tx-secnav-link.is-active")?.getBoundingClientRect();
    return Boolean(strip && link && link.left >= strip.left - 0.5 && link.right <= strip.right + 0.5);
  });

const PHONE_TABS = ["Today", "Setups", "Compare", "Backtest", "Lab", "Value", "Intraday"] as const;

test.describe("phone (390 × 860)", () => {
  test.use({ viewport: { width: 390, height: 860 } });

  test("every Trading section and Portfolio fill the screen width, with no sideways scroll", async ({ page }) => {
    await serveFixtures(page);
    await openTerminal(page);
    await expectNoSidewaysScroll(page);

    for (const name of PHONE_TABS) {
      await openDockTab(page, name);
      const body = await expectOnScreen(page, ".tx-pageview");
      expect(body.width, `${name} takes the full width`).toBeGreaterThanOrEqual(389);
      expect(body.height, `${name} takes the height under the top bar`).toBeGreaterThan(600);
      await expect(page.getByTestId("chart-workspace"), `${name} has no chart beside it on a phone`).toBeHidden();
      if (name !== "Value") await expect.poll(() => activeSectionInStrip(page), `the ${name} section is in view in the strip`).toBe(true);
      await expectNoSidewaysScroll(page);
    }
    await expect(page.getByRole("region", { name: "Intraday Flow" })).toBeVisible();

    // The Chart page brings the chart back, full size.
    await openChartPage(page);
    const chart = await expectOnScreen(page, ".tx-cell");
    expect(chart.width).toBeGreaterThan(250);
    await expect(chartCell(page).locator(".tx-legend-ohlc")).toBeVisible();
    await expectNoSidewaysScroll(page);
  });

  test("the top bar fits in two rows, with the account menu on screen", async ({ page }) => {
    await openTerminal(page);
    const bar = await expectOnScreen(page, ".tx-topbar");
    expect(bar.height).toBeLessThanOrEqual(72);
    await expectOnScreen(page, ".tx-symbol-btn");
    await expectOnScreen(page, ".tx-pagenav");
    await expectOnScreen(page, ".tx-avatar");
    await expectNoSidewaysScroll(page);
  });
});

test.describe("tablet (820 × 1180)", () => {
  test.use({ viewport: { width: 820, height: 1180 } });

  test("the top bar, the open section and the sidebar drawer stay on screen", async ({ page }) => {
    await serveFixtures(page);
    await openTerminal(page);
    await expectOnScreen(page, ".tx-avatar");
    await openDockTab(page, "Intraday");
    await expectOnScreen(page, ".tx-pageview");
    await expectOnScreen(page, ".tx-secnav-link.is-active");
    await expectNoSidewaysScroll(page);

    // On the Chart page the watchlist opens as a drawer under the top bar, over the chart.
    await openChartPage(page);
    await page.getByRole("button", { name: "Watchlist panel" }).click();
    const drawer = await expectOnScreen(page, ".tx-side");
    const bar = (await page.locator(".tx-topbar").boundingBox())!;
    expect(drawer.y).toBeGreaterThanOrEqual(bar.y + bar.height);
    await expectNoSidewaysScroll(page);
  });
});
