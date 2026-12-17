import { chartCell, chartOverlays, chartReady, expect, openTerminal, pickInterval, test } from "./fixtures";

// The chart's Overlays menu (#160): a clean chart by default (the nearest S/R zones,
// one moving average, volume; no chart patterns), one menu in the legend that turns
// each overlay on and off, remembered across reloads, and usable from the keyboard.

test("the Overlays menu starts clean, toggles overlays and remembers them", async ({ page }) => {
  await openTerminal(page);
  const cell = chartCell(page);
  // The toolbar keeps only the snapshot (link and sync join it with several charts).
  await expect(cell.locator(".tx-cell-action")).toHaveCount(1);

  let menu = await chartOverlays(page);
  const item = (name: string) => menu.getByRole("menuitemcheckbox", { name });
  await expect(item("S/R zones")).toHaveAttribute("aria-checked", "true");
  await expect(item("Moving averages")).toHaveAttribute("aria-checked", "true");
  await expect(item("Volume")).toHaveAttribute("aria-checked", "true");
  await expect(item("Chart patterns")).toHaveAttribute("aria-checked", "false");

  // Moving averages off: the EMA stays in the layout, its legend row reads as hidden.
  const emaRow = cell.locator(".tx-legend-row", { hasText: "EMA 20" });
  await expect(emaRow).not.toHaveClass(/is-hidden/);
  await item("Moving averages").click();
  await expect(item("Moving averages")).toHaveAttribute("aria-checked", "false");
  await expect(emaRow).toHaveClass(/is-hidden/);

  // Volume off drops the legend's volume readout.
  await item("Volume").click();
  await expect(cell.locator(".tx-legend-vol")).toHaveCount(0);
  await item("S/R zones").click();
  await item("Chart patterns").click();
  await expect(item("Chart patterns")).toHaveAttribute("aria-checked", "true");

  // The layout (volume) saves 300 ms after a change.
  await page.waitForTimeout(500);
  await page.reload();
  await chartReady(page);
  menu = await chartOverlays(page);
  await expect(item("S/R zones")).toHaveAttribute("aria-checked", "false");
  await expect(item("Moving averages")).toHaveAttribute("aria-checked", "false");
  await expect(item("Volume")).toHaveAttribute("aria-checked", "false");
  await expect(item("Chart patterns")).toHaveAttribute("aria-checked", "true");

  // The eye on a row hidden by the switch turns the moving averages back on.
  await page.keyboard.press("Escape");
  await emaRow.hover();
  await emaRow.getByTitle("Show").click();
  await expect(emaRow).not.toHaveClass(/is-hidden/);
});

test("the Overlays menu works from the keyboard", async ({ page }) => {
  await openTerminal(page);
  const button = chartCell(page).getByRole("button", { name: "Overlays" });
  await button.focus();
  await page.keyboard.press("Enter");
  const menu = chartCell(page).getByRole("menu", { name: "Overlays" });
  await expect(menu).toBeVisible();
  // Focus lands on the first switch; arrows move, Space flips, Escape closes back to the button.
  await expect(menu.getByRole("menuitemcheckbox", { name: "S/R zones" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  const volume = menu.getByRole("menuitemcheckbox", { name: "Volume" });
  await expect(volume).toBeFocused();
  await page.keyboard.press("Space");
  await expect(volume).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("End");
  await expect(menu.getByRole("menuitemcheckbox", { name: "Expected move" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(button).toBeFocused();
});

test("Flow zones: off on a daily chart; on an intraday chart, the stock's order blocks from today's Flow board", async ({ page }) => {
  const block = (id: string, side: "bull" | "bear", state: "fresh" | "tested" | "broken") => ({
    id, side, top: 101, bottom: 100, candleTime: Date.UTC(2026, 10, 14, 4, 0), formedAt: Date.UTC(2026, 10, 14, 4, 10),
    broke: { kind: "swing_high", price: 102 }, displacement: "body", legVolumeRatio: null, state, testedAt: null, brokenAt: null,
  });
  const fresh = block("a", "bull", "fresh");
  const setup = { symbol: "X", asOf: 0, atr: 1, vwap: null, openingRange: null, blocks: [fresh, block("b", "bear", "tested"), block("c", "bull", "broken")], active: fresh, liquidity: [], sweeps: [], ladder: null };
  const asked: string[] = [];
  await page.route("**/api/flow/setup?*", (route) => {
    asked.push(route.request().url());
    return route.fulfill({ json: { status: "ready", symbol: "X", bars: [], setup } });
  });
  await openTerminal(page);
  await pickInterval(page, "D");
  let menu = await chartOverlays(page);
  const zones = () => menu.getByTestId("flow-zones-toggle");
  // Daily chart: 5-minute order blocks don't apply.
  await expect(zones()).toHaveAttribute("aria-disabled", "true");
  await expect(zones()).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Escape");

  await pickInterval(page, "5m");
  menu = await chartOverlays(page);
  await expect(zones()).not.toHaveAttribute("aria-disabled", "true");
  expect(asked).toHaveLength(0); // nothing is fetched while the switch is off
  await zones().click();
  // The broken block is left out.
  await expect(zones()).toHaveAttribute("aria-checked", "true");
  await expect(zones()).toHaveAttribute("data-zones", "2");
  expect(asked[0]).toMatch(/symbol=[A-Z]+/);
  expect(asked[0]).not.toMatch(/[?&]at=/);
  await zones().click();
  await expect(zones()).toHaveAttribute("data-zones", "0");
});
