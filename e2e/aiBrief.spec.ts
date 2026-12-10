import { expect, test } from "./fixtures";

// The brief's AI summary and the journal review (#166) without
// ANTHROPIC_API_KEY (e2e/serve-app.mjs starts the server without one): both
// routes answer "off" without calling anyone or building anything, and the
// brief page is exactly the brief, with no AI section. (The coach's absent
// "Review my journal" button is checked in coach.spec.ts, which has closed trades.)

test("no AI summary or journal review without a key", async ({ page }) => {
  expect(await (await page.request.get("/api/ai/brief")).json()).toEqual({ status: "off" });
  expect(await (await page.request.post("/api/ai/review", { data: { range: "all" } })).json()).toEqual({ status: "off" });

  await page.goto("/brief");
  await expect(page.getByLabel("Plan")).toBeVisible();
  await expect(page.getByLabel("Data health")).toBeVisible();
  await expect(page.getByLabel("AI summary")).toHaveCount(0);
  await expect(page.locator(".tx-ai-brief, .tx-ai-stamp")).toHaveCount(0);
});
