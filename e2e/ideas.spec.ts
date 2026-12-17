import { expect, openDockTab, openTerminal, test } from "./fixtures";

// The idea notebook (Trade › Ideas): save an idea about the charted stock, see it
// tracked with a verdict pill, archive it and bring it back, open the dialog from ⌘K.
// Scoring itself is unit-tested (src/core/ideas/score.test.ts): the stub hub's bars
// end before the server's clock, so a new idea here is still "Running".

test("save, archive and delete an idea; ⌘K opens Save idea", async ({ page }) => {
  await openTerminal(page);
  await openDockTab(page, "Ideas");
  const panel = page.getByRole("region", { name: "Ideas" });
  // Start clean (the e2e database outlives one run locally).
  page.on("dialog", (dialog) => void dialog.accept());
  for (let rows = await panel.getByTestId("idea-row").count(); rows > 0; rows -= 1) await panel.getByTestId("idea-row").first().getByRole("button", { name: /^Delete/ }).click();
  await expect(panel.getByText("No ideas yet")).toBeVisible();

  await panel.getByRole("button", { name: "New idea" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Save idea" });
  const symbol = await dialog.getByLabel("Stock").inputValue();
  expect(symbol).toMatch(/^[A-Z0-9&_.-]+$/);
  await dialog.getByLabel("The idea").fill("Base breakout on volume");
  await dialog.getByLabel("Tag").fill("Breakout");
  await dialog.getByRole("button", { name: "Save idea" }).click();
  await expect(dialog).toBeHidden();

  const row = panel.getByTestId("idea-row");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(symbol);
  await expect(row).toContainText("Base breakout on volume");
  await expect(row).toContainText("breakout"); // tags are kept lower-case
  await expect(row.getByText("Running")).toBeVisible();

  // Archive: it leaves the tracking list and waits under Archived.
  await row.getByRole("button", { name: /^Archive/ }).click();
  await expect(panel.getByText("No ideas yet")).toBeVisible();
  await panel.getByRole("button", { name: "Archived 1" }).click();
  await expect(panel.getByTestId("idea-row")).toHaveCount(1);
  await panel.getByTestId("idea-row").getByRole("button", { name: "Track again" }).click();
  // Nothing archived any more: back on the tracking list.
  await expect(panel.getByRole("button", { name: /^Archived/ })).toHaveCount(0);
  await expect(panel.getByTestId("idea-row")).toHaveCount(1);
  await expect(panel.getByTestId("idea-row").getByRole("button", { name: /^Archive/ })).toBeVisible();
  await panel.getByTestId("idea-row").getByRole("button", { name: /^Delete/ }).click();
  await expect(panel.getByTestId("idea-row")).toHaveCount(0);

  // ⌘K → Save an idea.
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByPlaceholder("Symbol, tab, panel or action").fill("save an idea");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Save idea" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Save idea" })).toBeHidden();
});
