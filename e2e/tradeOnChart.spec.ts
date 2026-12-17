import type { APIRequestContext } from "@playwright/test";
import { chartCell, chartReady, expect, openDockTab, openTerminal, test } from "./fixtures";

// Trade on chart (#163): a card's "Show on chart" draws the trade with a
// floating bar (levels, R:R, size, actions) to think it through. A picked
// level moves a tick with the arrow keys and R:R follows; nothing is ordered
// or written to the journal from the chart (an open position's journal entry
// stays as it was); Esc clears it.

async function clearJournal(request: APIRequestContext) {
  for (const trade of (await (await request.get("/api/trades")).json()).trades as Array<{ id: string }>) await request.delete(`/api/trades/${trade.id}`);
}

const price = (text: string | null) => Number((text ?? "").replace(/[^\d.]/g, ""));

test.beforeEach(async ({ request }) => clearJournal(request));
test.afterEach(async ({ request }) => clearJournal(request));

test("show a plan idea on the chart, move its stop, then clear it", async ({ page }) => {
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
  // The idea's evidence stays one glance away; the entry of a sealed plan is fixed; nothing to log or order.
  await expect(bar.locator(".tx-pill")).toHaveText(/R$/);
  await expect(bar.getByRole("button", { name: /^Entry / })).toHaveCount(0);
  await expect(bar.getByRole("button", { name: /log|journal|order|buy|sell/i })).toHaveCount(0);

  // Pick the stop and move it down two ticks: R:R follows, and the card's levels can be restored.
  const stopChip = bar.getByRole("button", { name: /^Stop / });
  const stopBefore = price(await stopChip.getAttribute("aria-label"));
  const rrBefore = (await rr.count()) ? await rr.textContent() : null;
  await stopChip.focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  expect(price(await stopChip.getAttribute("aria-label"))).toBeLessThan(stopBefore);
  if (rrBefore) await expect(rr).not.toHaveText(rrBefore);
  await bar.getByRole("button", { name: "Back to the card's levels" }).click();
  expect(price(await stopChip.getAttribute("aria-label"))).toBe(stopBefore);

  // Esc (outside a field) clears the trade from the chart.
  await page.locator(".tx-canvas-host").first().hover();
  await page.keyboard.press("Escape");
  await expect(bar).toHaveCount(0);
});

test("an open position on the chart: its risk follows the stop, the journal is untouched", async ({ page, request }) => {
  const made = await request.post("/api/trades", {
    data: { symbol: "DIVISLAB", screenId: "res-drift", plannedEntry: 929.3, stop: 891, target: 1003.5, exitRule: "stop-target", holdSessions: 10, entryPrice: 929.3, lots: 1, lotSize: 63, entryKind: "close", planLots: 1 },
  });
  expect(made.ok(), await made.text()).toBe(true);
  const { id } = await made.json();
  await openTerminal(page);
  await openDockTab(page, "Positions");
  const position = page.locator(".tx-plan-trade", { hasText: "DIVISLAB" }).first();
  await position.getByRole("button", { name: "More about DIVISLAB" }).click();
  await position.getByRole("button", { name: "Show on chart" }).click();
  await chartReady(page, "DIVISLAB");

  const bar = chartCell(page).getByTestId("chart-trade-bar");
  // The size held and what it loses at the stop: 63 × (929.30 − 891.00) = ₹2,413.
  await expect(bar.getByTestId("chart-trade-size")).toHaveText("1 lot · ₹2,413");
  await bar.getByRole("button", { name: /^Stop / }).focus();
  await page.keyboard.press("Shift+ArrowUp");
  await expect(bar.getByTestId("chart-trade-size")).toHaveText("1 lot · ₹2,381");
  await page.waitForTimeout(1000);
  const trade = ((await (await request.get("/api/trades")).json()).trades as Array<{ id: string; stop: number }>).find((row) => row.id === id)!;
  expect(trade.stop, "the chart never changes the journal").toBe(891);

  await bar.getByRole("button", { name: "Clear (Esc)" }).click();
  await expect(bar).toHaveCount(0);
});
