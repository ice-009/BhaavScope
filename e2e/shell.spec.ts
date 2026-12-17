import { expect, openChartPage, openDockTab, openTerminal, test } from "./fixtures";

// The app's shell (#146, #159, #191): three pages (Chart, Portfolio, Trading) under one top
// bar, Trading's sections with their own URLs and the chart preview beside them, the ⌘K
// command palette, the Live / Replay pill, the Chart page's five side panels and the
// shortcuts list.

test("⌘K finds a side panel's sub-tab and any Trading section; ? lists the shortcuts", async ({ page }) => {
  await openTerminal(page);
  await page.keyboard.press("Control+k");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(palette).toBeVisible();
  await palette.getByRole("combobox", { name: "Command" }).fill("sectors");
  await palette.getByRole("option", { name: "Sectors", exact: true }).click();
  await expect(palette).toHaveCount(0);
  // Sectors is a sub-tab of the Market panel now.
  await expect(page.locator(".tx-side").getByRole("tab", { name: "Sectors" })).toHaveAttribute("aria-selected", "true");

  // Initials find a section: "dhl" → Trading › Day high/low, on its own URL.
  await page.getByRole("button", { name: "Command palette" }).click();
  await page.getByRole("combobox", { name: "Command" }).fill("dhl");
  await page.getByRole("option", { name: "Trading › Day high/low" }).click();
  await expect(page).toHaveURL(/\/trading\/day-high-low$/);
  await expect(page.getByRole("navigation", { name: "Trading sections" }).getByRole("link", { name: /^Day high\/low/ })).toHaveAttribute("aria-current", "page");

  // The old tab names still find theirs: "plan" → Trading › Today.
  await page.getByRole("button", { name: "Command palette" }).click();
  await page.getByRole("combobox", { name: "Command" }).fill("plan");
  await expect(page.getByRole("option").first()).toHaveText(/Trading › Today/);
  await page.keyboard.press("Escape");

  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toContainText("Next idea");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toHaveCount(0);
});

test("the Live pill opens Replay a day; the Replaying chip goes back to live", async ({ page }) => {
  await openTerminal(page);
  const pill = page.getByTestId("replay-pill");
  await expect(pill).toContainText(/Live|Delayed|End-of-day|Offline|Connecting/);
  await pill.getByRole("button", { name: /replay a past day/ }).click();
  const popover = page.getByRole("dialog", { name: "Replay a day" });
  await popover.getByLabel("Replay day").fill("2025-06-13");
  await popover.getByRole("button", { name: "Replay" }).click();
  await expect(page).toHaveURL(/asOf=2025-06-13/);
  await expect(pill).toContainText("Replaying 13 Jun 2025");
  await pill.getByRole("button", { name: "Back to live" }).click();
  await expect(page).not.toHaveURL(/asOf=/);
  await expect(pill).not.toContainText("Replaying");
});

test("three pages; Trading's sections have URLs and a chart preview; Open in chart and back; five side panels", async ({ page }) => {
  await openTerminal(page);
  const pages = page.getByRole("navigation", { name: "Pages" });
  await expect(pages.getByRole("link")).toHaveText(["Chart", "Portfolio", "Trading"]);
  await expect(pages.getByRole("link", { name: "Chart" })).toHaveAttribute("aria-current", "page");
  // The Chart page is charts only: no dock, nothing about trades.
  await expect(page.locator(".tx-dock")).toHaveCount(0);
  await expect(page.locator(".tx-pageview")).toBeHidden();

  // Trading opens on Today, its sections grouped in a side nav, the chart beside it.
  await openDockTab(page, "Today");
  await expect(page).toHaveURL(/\/trading$/);
  const sections = page.getByRole("navigation", { name: "Trading sections" });
  await expect(sections.getByRole("link")).toHaveText([/^Today/, /^Intraday/, /^Positions/, /^Setups/, /^Day high\/low/, /^Compare/, /^Ideas/, /^Journal/, /^Backtest/, /^Lab/]);
  await expect(page.getByTestId("chart-workspace")).toBeVisible();
  await expect(page.locator(".tx-preview-bar")).toBeVisible();

  // Each section has its URL, also loaded directly.
  await openDockTab(page, "Intraday");
  await expect(page).toHaveURL(/\/trading\/intraday$/);
  await expect(page.getByRole("region", { name: "Intraday Flow" })).toBeVisible();
  await openDockTab(page, "Journal");
  await expect(page.locator(".tx-coach")).toBeVisible();

  // Off to the chart and back: Trading reopens on Journal.
  await openChartPage(page);
  await expect(page.locator(".tx-pageview")).toBeHidden();
  await pages.getByRole("link", { name: "Trading" }).click();
  await expect(page).toHaveURL(/\/trading\/journal$/);

  // Open in chart: the Chart page, with the way back to Trading.
  const symbol = (await page.locator(".tx-preview-open").textContent())!.replace(/^Open (.+) in Chart.*$/, "$1").trim();
  await page.locator(".tx-preview-open").click();
  await expect(pages.getByRole("link", { name: "Chart" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".tx-legend-symbol").first()).toHaveText(symbol);
  await page.getByRole("button", { name: "← Trading" }).click();
  await expect(page).toHaveURL(/\/trading/);

  await page.goto("/trading/compare");
  await expect(sections.getByRole("link", { name: /^Compare/ })).toHaveAttribute("aria-current", "page");

  // Portfolio is the Value screen, full width.
  await openDockTab(page, "Value");
  await expect(page).toHaveURL(/\/portfolio$/);
  await expect(page.getByTestId("value-panel")).toBeVisible();
  await expect(page.getByTestId("chart-workspace")).toBeHidden();

  // The Chart page's rail: five panels. Market holds movers, sectors and results; Details the charted stock's day.
  await openChartPage(page);
  const rail = page.getByRole("navigation", { name: "Side panels" });
  await expect(rail.getByRole("button")).toHaveCount(5);
  await rail.getByRole("button", { name: "Market panel" }).click();
  await expect(page.locator(".tx-side").getByRole("tablist", { name: "Market views" }).getByRole("tab")).toHaveText([/^Movers/, /^Sectors/, /^Results/]);
  await rail.getByRole("button", { name: "Details panel" }).click();
  await expect(page.locator(".tx-symcard")).toBeVisible();
  await expect(page.locator(".tx-side-head")).toContainText("NIFTY");
});

test("a store from the old docks remembers its section for Trading, and its side panel", async ({ page }) => {
  // What the terminal saved before #159: the Paper tab open, the results calendar in the sidebar.
  await page.addInitScript(() => {
    if (window.sessionStorage.getItem("e2e-old-store")) return;
    window.sessionStorage.setItem("e2e-old-store", "1");
    const old = { fnoSeeded: true, futuresDefaults: true, planIntroduced: true, watchlistOpen: true, sidePanel: "results", screener: { open: true, view: "paper" } };
    window.localStorage.setItem("tradex.terminal.v1", JSON.stringify(old));
  });
  await openTerminal(page);
  // The results panel → Market › Results; Paper (outside a replay) → Trading › Positions.
  await expect(page.locator(".tx-side").getByRole("tab", { name: /^Results/ })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("navigation", { name: "Pages" }).getByRole("link", { name: "Trading" }).click();
  await expect(page).toHaveURL(/\/trading\/positions$/);
});

test.describe("tablet (820 px)", () => {
  test.use({ viewport: { width: 820, height: 1180 } });

  test("the top bar keeps the account menu on screen while replaying", async ({ page }) => {
    await page.goto("/?asOf=2025-06-13");
    await expect(page.getByTestId("replay-pill")).toContainText("13 Jun 2025");
    const avatar = (await page.locator(".tx-avatar").boundingBox())!;
    expect(avatar.x + avatar.width).toBeLessThanOrEqual(820.5);
    await expect(page.getByTestId("replay-pill").getByRole("button", { name: "Back to live" })).toBeVisible();
  });
});
