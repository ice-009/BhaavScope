import { chartCell, chartReady, expect, openTerminal, test } from "./fixtures";

// The range bar under the charts (TradingView's 1D … All): a range switches the chart
// to the interval it is shown in and fits it; log and auto act on the active chart.

test("the range bar picks the interval for a range, and toggles the log scale", async ({ page }) => {
  await openTerminal(page);
  const bar = page.getByRole("toolbar", { name: "Date range" });
  await expect(bar).toBeVisible();

  await bar.getByRole("button", { name: "1Y", exact: true }).click();
  await expect(page.locator(".tx-interval.is-active")).toHaveText("D");
  await chartReady(page);

  await bar.getByRole("button", { name: "5Y", exact: true }).click();
  await expect(page.locator(".tx-interval.is-active")).toHaveText("W");
  await chartReady(page);

  const log = bar.getByRole("button", { name: "log", exact: true });
  await expect(log).toHaveAttribute("aria-pressed", "false");
  await log.click();
  await expect(log).toHaveAttribute("aria-pressed", "true");
  await bar.getByRole("button", { name: "auto", exact: true }).click();
  await expect(chartCell(page).locator(".tx-legend-ohlc")).toBeVisible();
  await log.click();
  await expect(log).toHaveAttribute("aria-pressed", "false");
});
