import type { APIRequestContext } from "@playwright/test";
import { chartCell, chartReady, expect, openDockTab, openTerminal, test } from "./fixtures";

// Trade on chart (#163): a plan idea's "Show on chart" draws the trade with a
// floating bar (levels, R:R, size, actions). A picked level moves a tick with
// the arrow keys and R:R follows; "Log" records the idea as planned plus the
// moved stop as an audited edit; once logged, a moved stop is saved to the
// journal; Esc clears it. An open position's card draws its fill and has no Log.

async function clearJournal(request: APIRequestContext) {
  for (const trade of (await (await request.get("/api/trades")).json()).trades as Array<{ id: string }>) await request.delete(`/api/trades/${trade.id}`);
}

const price = (text: string | null) => Number((text ?? "").replace(/[^\d.]/g, ""));

test.beforeEach(async ({ request }) => clearJournal(request));
test.afterEach(async ({ request }) => clearJournal(request));

test("show a plan idea on the chart, move its stop, log it, then clear it", async ({ page, request }) => {
  await openTerminal(page);
  await openDockTab(page, "Today");
  const idea = page.locator(".tx-plan-section").first().locator(".tx-plan-ideas li").first();
  await expect(idea).toBeVisible({ timeout: 60_000 });
  const symbol = (await idea.locator(".tx-trade-symbol").textContent())!.trim();
  await idea.getByRole("button", { name: `More about ${symbol}` }).click();
  await idea.getByRole("button", { name: "Show on chart" }).click();
  await chartReady(page, symbol);

  const bar = chartCell(page).getByTestId("chart-trade-bar");
  await expect(bar).toBeVisible();
  // R:R shows when the idea has a target (some exit on a trail or after a time instead).
  const rr = bar.getByTestId("chart-trade-rr");
  if (await rr.count()) await expect(rr).toHaveText(/^\d+\.\dR$/);
  await expect(bar.getByTestId("chart-trade-size")).toHaveText(/lots?|None|—/);
  // The idea's evidence stays one glance away, and the entry of a sealed plan is fixed.
  await expect(bar.locator(".tx-pill")).toHaveText(/R$/);
  await expect(bar.getByRole("button", { name: /^Entry / })).toHaveCount(0);

  // Pick the stop and move it down two ticks: R:R follows, and the card's levels can be restored.
  const stopChip = bar.getByRole("button", { name: /^Stop / });
  const stopBefore = price(await stopChip.getAttribute("aria-label"));
  const rrBefore = (await rr.count()) ? await rr.textContent() : null;
  await stopChip.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  const stopAfter = price(await stopChip.getAttribute("aria-label"));
  expect(stopAfter).toBeLessThan(stopBefore);
  await expect(bar.getByRole("button", { name: "Back to the card's levels" })).toBeVisible();
  if (rrBefore) await expect(rr).not.toHaveText(rrBefore);

  // Log: the plan's levels go in as planned, the moved stop as an audited edit after.
  await bar.getByRole("button", { name: "Log in journal" }).click();
  const form = bar.getByRole("form", { name: `Log ${symbol} in the journal` });
  await form.getByRole("button", { name: "Log" }).click();
  await expect(bar.getByRole("status")).toHaveText("In your journal");
  await expect(bar.getByRole("button", { name: "Log in journal" })).toHaveCount(0);
  const [logged] = (await (await request.get("/api/trades")).json()).trades as Array<{ id: string; symbol: string; stop: number; plannedEntry: number }>;
  expect(logged).toMatchObject({ symbol, stop: stopAfter });

  // Now an open position: a moved stop is saved to the journal a moment after the last key.
  await stopChip.focus();
  await page.keyboard.press("ArrowUp");
  await expect(bar.getByRole("status")).toHaveText("Stop saved");
  const saved = ((await (await request.get("/api/trades")).json()).trades as Array<{ id: string; stop: number }>).find((trade) => trade.id === logged.id)!;
  expect(saved.stop).toBeGreaterThan(stopAfter);

  // Esc (outside a field) clears the trade from the chart.
  await page.locator(".tx-canvas-host").first().hover();
  await page.keyboard.press("Escape");
  await expect(bar).toHaveCount(0);

  // The open position's card draws its fill, with no Log.
  await openDockTab(page, "Positions");
  const position = page.locator(".tx-plan-trade", { hasText: symbol }).first();
  await position.getByRole("button", { name: `More about ${symbol}` }).click();
  await position.getByRole("button", { name: "Show on chart" }).click();
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("button", { name: "Log in journal" })).toHaveCount(0);
  await bar.getByRole("button", { name: "Clear (Esc)" }).click();
  await expect(bar).toHaveCount(0);
});
