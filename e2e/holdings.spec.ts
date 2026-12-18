import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, openDockTab, openTerminal, test } from "./fixtures";

// Portfolio › Holdings (#191): add what you own, buy more (one position at the
// average price), correct it, see it against the model portfolio and remove it.
// The value screen is the research fixture, so the model portfolio is fixed.
// The maths is unit-tested in src/core/portfolio/holdings.test.ts.

const screen = JSON.parse(readFileSync(path.join(__dirname, "../src/test/fixtures/valueScreen.json"), "utf8"));
const modelFirst: string = screen.profiles.find((profile: { id: string }) => profile.id === "balanced").holdings[0].symbol;

test("add, average up, edit and remove holdings; compare with the model portfolio", async ({ page }) => {
  await page.route(/\/api\/value(\?|$)/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "ready", screen }) }));
  await openTerminal(page);
  await openDockTab(page, "Value");
  const panel = page.getByTestId("value-panel");
  await panel.getByRole("tab", { name: "Holdings" }).click();
  const holdings = page.getByTestId("holdings");
  await expect(holdings).toBeVisible();

  // Start clean (the e2e database outlives one run locally).
  page.on("dialog", (dialog) => void dialog.accept());
  const removeAll = async () => {
    const rows = holdings.getByTestId("holding-row");
    for (let left = await rows.count(); left > 0; left -= 1) {
      await rows.first().getByRole("button", { name: /^Remove/ }).click();
      await expect(rows).toHaveCount(left - 1);
    }
  };
  await removeAll();
  await expect(holdings.getByText("No holdings yet")).toBeVisible();

  const form = holdings.getByRole("form", { name: "Add a holding" });
  const add = async (symbol: string, quantity: string, avg: string) => {
    await form.getByLabel("Stock").fill(symbol);
    await form.getByLabel("Quantity").fill(quantity);
    await form.getByLabel("Average price (₹)").fill(avg);
    await form.getByRole("button", { name: "Add" }).click();
  };

  // An unknown stock is refused with the server's reason.
  await add("NOTASTOCK", "1", "10");
  await expect(form.getByRole("alert")).toContainText("isn't a stock Tradex knows");

  await add("RELIANCE", "10", "1000");
  const reliance = holdings.locator('tr[data-symbol="RELIANCE"]');
  await expect(reliance).toBeVisible();
  await expect(form.getByRole("alert")).toHaveCount(0);
  // Buying more: still one position, at the average price.
  await add("RELIANCE", "10", "1200");
  await expect(holdings.getByTestId("holding-row")).toHaveCount(1);
  await expect(reliance.locator("td").nth(1)).toHaveText("20");
  await expect(reliance.locator("td").nth(2)).toHaveText("1,100.0");
  await expect(holdings.getByText("Current value")).toBeVisible();
  await expect(holdings.getByText("Total P&L")).toBeVisible();

  // A model holding: the comparison counts it as shared and no longer lists it as missing.
  await add(modelFirst, "5", "100");
  await expect(holdings.getByTestId("holding-row")).toHaveCount(2);
  const model = holdings.getByRole("region", { name: "Against the model portfolio" });
  await expect(model.getByText("Shared")).toBeVisible();
  await expect(model.locator(".tx-stat").filter({ hasText: "Shared" })).toContainText("1");
  await expect(model.locator(".tx-hold-chips").first()).not.toContainText(modelFirst);
  await expect(holdings.getByRole("region", { name: "Sector exposure" })).toBeVisible();

  // Correct the quantity.
  await reliance.getByRole("button", { name: "Edit RELIANCE" }).click();
  await reliance.getByLabel("RELIANCE quantity").fill("15");
  await reliance.getByRole("button", { name: "Save RELIANCE" }).click();
  await expect(reliance.locator("td").nth(1)).toHaveText("15");

  // Open on the chart goes to the Chart page with the stock.
  await reliance.getByRole("button", { name: "Open RELIANCE on the chart" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator(".tx-cell").first()).toContainText("RELIANCE");

  // Back on Portfolio › Holdings: remove both.
  await openDockTab(page, "Value");
  await panel.getByRole("tab", { name: "Holdings" }).click();
  await removeAll();
  await expect(holdings.getByText("No holdings yet")).toBeVisible();
});
