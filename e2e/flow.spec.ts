import { FROZEN_NOW, expect, openDockTab, openTerminal, test } from "./fixtures";
import type { FlowBoard, FlowRow } from "../src/core/flow/types";

const day = Date.UTC(2026, 10, 12);
const asOf = day + (4 * 60 + 20) * 60_000;
const row: FlowRow = {
  symbol: "TESTBANK",
  side: "bull",
  sector: "Banks",
  strength: { symbol: "TESTBANK", side: "bull", strength: 1.1, movePct: 0.02, upPct: 0.025, downPct: 0.002, rank: 1, of: 1, percentile: 100 },
  status: { kind: "watch", reasons: [{ code: "no_zone", text: "No confirmed zone" }] },
  setup: null,
  tags: {
    dailyTrend: { above20: true, above50: null, above200: null },
    niftyAgrees: true,
    sectorAgrees: null,
    relVolume: null,
    oi: null,
    vwapSide: null,
    vwapDistAtr: null,
  },
  spark: [100, 101, 102],
  distToZAtr: null,
  distToZPct: null,
};
const board: FlowBoard = {
  asOf,
  day,
  mode: "watch",
  engineVersion: 1,
  instrument: "cash",
  market: { nifty: null, bank: null, vix: null, breadth: { up: 1, down: 0, oneSidedUp: 1, oneSidedDown: 0, total: 1 }, phase: "prime" },
  bull: [row],
  bear: [],
  sectors: [],
  dots: [],
  picksToday: [],
  freshness: { stale: false, quotesAt: asOf, missingMinutes: 0 },
};

test("Flow board explains a watch row and handles an unavailable setup", async ({ page }) => {
  await page.route("**/api/flow/board?*", (route) => route.fulfill({ json: { status: "ready", board } }));
  await page.route("**/api/flow/setup?*", (route) => route.fulfill({ json: { status: "unavailable", reason: "No completed bars" } }));
  await openTerminal(page);
  await openDockTab(page, "Intraday");
  const flow = page.getByRole("region", { name: "Intraday Flow" });
  await expect(flow).toContainText("No proven edge");
  // Why a row isn't a top setup is in its tooltip (and in the setup).
  await expect(flow.getByRole("list", { name: "Bullish board" }).getByRole("button", { name: /TESTBANK/ })).toHaveAttribute("title", /No confirmed zone/);
  await flow.getByRole("list", { name: "Bullish board" }).getByRole("button", { name: /TESTBANK/ }).click();
  const sheet = page.getByRole("dialog", { name: "TESTBANK setup" });
  await expect(sheet).toContainText("No completed bars");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  // The filters sit behind one button.
  await flow.getByRole("button", { name: "Filter" }).click();
  await flow.getByLabel("Minimum R:R").selectOption("1.5");
  await expect(flow.getByRole("list", { name: "Bullish board" })).toHaveCount(0);
  await expect(flow).toContainText("No matching bullish stocks");
});

test("the board screen: market picture, top setups, rank moves, sector cells (Flow UX)", async ({ page }) => {
  const make = (symbol: string, side: "bull" | "bear", rank: number, movePct: number, sector: string, status: FlowRow["status"]): FlowRow => ({
    ...row,
    symbol,
    side,
    sector,
    strength: { ...row.strength, symbol, side, rank, movePct, strength: 2 - rank * 0.2 },
    status,
  });
  const bull = [
    make("ALPHA", "bull", 1, 0.031, "Metals", { kind: "pick", rank: 1, pickedAt: asOf }),
    make("BETA", "bull", 2, 0.024, "Metals", { kind: "watch", reasons: [{ code: "event", text: "event · results today" }] }),
    make("GAMMA", "bull", 3, 0.018, "Banks", { kind: "watch", reasons: [{ code: "outside_top", text: "Outside the top 3" }] }),
  ];
  const bear = [make("DELTA", "bear", 1, -0.022, "IT", { kind: "watch", reasons: [{ code: "no_zone", text: "No confirmed zone" }] })];
  const dot = (symbol: string, sector: string, movePct: number, side: "bull" | "bear" | null, extra = {}) => ({ symbol, sector, strength: side === "bull" ? 1 : side === "bear" ? -1 : 0, relVolume: null, turnoverCr: null, pick: false, movePct, side, event: false, contender: false, ...extra });
  const screen: FlowBoard = {
    ...board,
    bull,
    bear,
    market: { ...board.market, breadth: { up: 4, down: 2, oneSidedUp: 3, oneSidedDown: 1, total: 6 } },
    sectors: [
      { sector: "Metals", strength: 1.4, up: 2, down: 0, count: 2 },
      { sector: "Banks", strength: 0.3, up: 2, down: 0, count: 2 },
      { sector: "IT", strength: -0.9, up: 0, down: 2, count: 2 },
    ],
    dots: [
      dot("ALPHA", "Metals", 0.031, "bull", { contender: true, pick: true }),
      dot("BETA", "Metals", 0.024, "bull", { contender: true, event: true }),
      dot("GAMMA", "Banks", 0.018, "bull", { contender: true }),
      dot("KAPPA", "Banks", 0.004, null),
      dot("DELTA", "IT", -0.022, "bear", { contender: true }),
      dot("OMEGA", "IT", -0.003, null),
    ],
  };
  // A minute before: GAMMA was first and ALPHA third.
  const previous = { asOf: asOf - 60_000, bull: ["GAMMA", "BETA", "ALPHA"], bear: ["DELTA"] };
  await page.route("**/api/flow/board?*", (route) => route.fulfill({ json: { status: "ready", board: screen, previous } }));
  await page.route("**/api/flow/setup?*", (route) => route.fulfill({ json: { status: "unavailable", reason: "No completed bars" } }));
  await openTerminal(page);
  await openDockTab(page, "Intraday");
  const flow = page.getByRole("region", { name: "Intraday Flow" });

  // The picture: counts, the day's shape, leading and lagging sector, a dot per stock.
  const picture = flow.getByRole("region", { name: "Market picture" });
  await expect(picture).toContainText("3 bullish");
  await expect(picture).toContainText("1 bearish");
  await expect(picture).toContainText("One-sided up");
  await expect(picture).toContainText("Leading Metals");
  await expect(picture).toContainText("Lagging IT");
  await expect(picture.locator("[data-symbol]")).toHaveCount(6);
  await expect(picture).toContainText("4 up · 2 down");

  // Top setups: the pick, labelled and unproven.
  const top = flow.getByRole("region", { name: "Top setups" });
  await expect(top).toContainText("PICK · BULLISH #1");
  await expect(top).toContainText("ALPHA");
  await expect(top).toContainText("Unproven");

  // The boards: places, rank moves since a minute ago, a ring for the pick, amber for the event.
  const bulls = flow.getByRole("list", { name: "Bullish board" });
  await expect(bulls.getByRole("button")).toHaveCount(3);
  await expect(bulls.getByRole("button").first()).toContainText("01");
  await expect(bulls.getByRole("button", { name: /ALPHA/ })).toContainText("▲2");
  await expect(bulls.getByRole("button", { name: /GAMMA/ })).toContainText("▼2");
  await expect(bulls.getByRole("button", { name: /ALPHA/ })).toHaveClass(/is-pick/);
  await expect(bulls.getByRole("button", { name: /BETA/ })).toHaveClass(/is-event/);
  // ↓ moves along the rows.
  await bulls.getByRole("button", { name: /ALPHA/ }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(bulls.getByRole("button", { name: /BETA/ })).toBeFocused();

  // Sectors: a cell per stock; a board stock's cell opens its setup.
  const sectors = flow.getByRole("list", { name: "Sector flow" });
  await expect(sectors.locator(".flow-cell")).toHaveCount(6);
  await sectors.getByRole("button", { name: /DELTA/ }).click();
  await expect(page.getByRole("dialog", { name: "DELTA setup" })).toBeVisible();
  await page.keyboard.press("Escape");
  // A dot on a board opens its setup too.
  await picture.locator('[data-symbol="ALPHA"]').click();
  await expect(page.getByRole("dialog", { name: "ALPHA setup" })).toBeVisible();
});

test("the setup popup reads like order-block's: RANK, RULE, mirrored levels, alignment, ‹ ›; nothing to log (Flow UX)", async ({ page }) => {
  const ist = new Date(FROZEN_NOW.getTime() + 330 * 60_000);
  const today = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
  const at = today + (4 * 60 + 50) * 60_000; // 10:20 IST
  const zone = {
    id: "TCS:bear:1",
    side: "bear" as const,
    top: 3412,
    bottom: 3400,
    candleTime: at - 1_800_000,
    formedAt: at - 1_500_000,
    broke: { kind: "or_low" as const, price: 3405 },
    displacement: "fvg" as const,
    legVolumeRatio: null,
    state: "fresh" as const,
    testedAt: null,
    brokenAt: null,
  };
  const setup = {
    symbol: "TCS",
    asOf: at,
    atr: 6,
    vwap: { value: 3404, upper: 3410, lower: 3398 },
    openingRange: null,
    blocks: [zone],
    active: zone,
    liquidity: [{ kind: "swing_high" as const, price: 3420, touches: 1, since: at - 3_000_000, label: "SH" }],
    sweeps: [],
    ladder: { side: "bear" as const, z: 3400, s1: 3412.6, targets: [{ price: 3370, kind: "prev_low" as const, label: "PDL" }, { price: 3355, kind: "swing_low" as const, label: "SL" }], rr1: 2.1, rr2: 3.2, costPct: 0.001 },
  };
  const bear: FlowRow = {
    ...row,
    symbol: "TCS",
    side: "bear",
    sector: "IT",
    strength: { ...row.strength, symbol: "TCS", side: "bear", movePct: -0.018, percentile: 99.8, rank: 1, of: 130 },
    status: { kind: "watch", reasons: [{ code: "sector_cap", text: "sector cap" }, { code: "low_rr", text: "R:R 1.1" }] },
    setup,
    tags: { ...row.tags, sectorAgrees: true, vwapSide: "below" },
    distToZAtr: 1,
    distToZPct: 0.002,
  };
  const other: FlowRow = { ...bear, symbol: "WIPRO", strength: { ...bear.strength, symbol: "WIPRO", rank: 2 }, status: { kind: "pick", rank: 1, pickedAt: at } };
  const live: FlowBoard = { ...board, asOf: at, day: today, bull: [], bear: [bear, other], market: { ...board.market, breadth: { up: 40, down: 120, oneSidedUp: 10, oneSidedDown: 50, total: 160 } }, freshness: { stale: false, quotesAt: at, missingMinutes: 0 } };
  const bars = [0, 1, 2, 3, 4, 5].map((i) => ({ time: at - (6 - i) * 300_000, open: 3410 - i * 2, high: 3414 - i * 2, low: 3402 - i * 2, close: 3404 - i * 2, volume: 1000 }));
  const reference = [today, "cash", "TCS", zone.id].join("-");
  await page.route("**/api/flow/board?*", (route) => route.fulfill({ json: { status: "ready", board: live } }));
  await page.route("**/api/flow/setup?*", (route) => {
    const symbol = new URL(route.request().url()).searchParams.get("symbol")!;
    return route.fulfill({ json: { status: "ready", symbol, bars, setup: { ...setup, symbol } } });
  });
  // A note kept only in this browser before #131.
  await page.addInitScript(([key]) => localStorage.setItem(key, "Waited for the retest of the opening low"), [`tradex.flow.note.e2e@tradex.test.${reference}`]);
  await openTerminal(page);
  await openDockTab(page, "Intraday");
  const flow = page.getByRole("region", { name: "Intraday Flow" });
  // No Log on the board.
  await expect(flow.getByRole("button", { name: /^Log\b/ })).toHaveCount(0);
  await flow.getByRole("list", { name: "Bearish board" }).getByRole("button", { name: /TCS/ }).click();
  const sheet = page.getByRole("dialog", { name: "TCS setup" });

  // RANK and RULE.
  await expect(sheet).toContainText("p99.8 · #1/130");
  await expect(sheet).toContainText("NOT PICKED · sector cap");
  await expect(sheet).toContainText("Unproven");
  // A bear's stop is R1 and its targets S1, S2; R:R to the second level.
  const stat = (label: string) => sheet.locator(".flow-pop-stat").filter({ has: page.locator("dt", { hasText: new RegExp(`^${label}$`) }) }).locator("dd");
  await expect(stat("R1")).toHaveText("3,412.60");
  await expect(stat("S1")).toHaveText("3,370.00");
  await expect(stat("S2")).toHaveText("3,355.00");
  await expect(stat("R:R")).toHaveText("1 : 3.2");
  await expect(stat("OB")).toHaveText("3,400.00 – 3,412.00");
  // The chart: candles, the zone, the levels, the level met on the way, VWAP.
  await expect(sheet.getByRole("img", { name: /Five-minute candles/ })).toBeVisible();
  await expect(sheet.locator(".flow-chart-passed")).toHaveCount(1);
  // Alignment: 4 of 4 (top of its side, IT agrees, breadth down, below VWAP).
  await expect(sheet.getByRole("img", { name: "4 of 4 align" })).toBeVisible();
  // Nothing to log; the old browser note is shown read-only and can be removed.
  await expect(sheet.getByRole("button", { name: /Log/ })).toHaveCount(0);
  await expect(sheet).toContainText("Waited for the retest of the opening low");
  await sheet.getByRole("button", { name: "Remove" }).click();
  await expect(sheet).not.toContainText("Waited for the retest");
  expect(await page.evaluate((key) => localStorage.getItem(key), `tradex.flow.note.e2e@tradex.test.${reference}`)).toBeNull();

  // ‹ › and ←/→ step through the boards (the dialog is named after the stock shown).
  const popup = page.getByRole("dialog");
  await expect(popup).toContainText("1/2");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("dialog", { name: "WIPRO setup" }).getByRole("heading", { name: "WIPRO" })).toBeVisible();
  await expect(popup).toContainText("PICK · BEARISH #1");
  await popup.getByRole("button", { name: "Previous stock (←)" }).click();
  await expect(page.getByRole("dialog", { name: "TCS setup" }).getByRole("heading", { name: "TCS" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(popup).toBeHidden();
});

test("Flow replays a day without recorded boards from its rebuilt 5-minute boards", async ({ page }) => {
  const replayDay = Date.UTC(2026, 5, 12);
  const boundary = (hhmm: string) => replayDay - 19_800_000 + (Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))) * 60_000;
  const minutes = [boundary("09:20"), boundary("09:25"), boundary("09:30")];
  const requested: string[] = [];
  await page.route("**/api/flow/board?*", (route) => route.fulfill({ json: { status: "closed", board: null, nextOpen: null } }));
  await page.route("**/api/flow/replay?*", (route) => {
    const url = new URL(route.request().url());
    requested.push(url.searchParams.get("day")!);
    const at = Number(url.searchParams.get("at"));
    const asOf = [...minutes].reverse().find((m) => m <= at);
    if (!asOf) return route.fulfill({ json: { status: "unavailable", reason: "A rebuilt day starts at 09:20: no board before this time." } });
    return route.fulfill({
      json: {
        status: "ready",
        board: { ...board, day: replayDay, asOf, freshness: { stale: false, quotesAt: asOf, missingMinutes: 0 } },
        minutes,
        source: "rebuilt",
        note: "Rebuilt from 5-minute bars: a board every 5 minutes, not every minute; NIFTY unknown (no stored 5-minute bars).",
      },
    });
  });
  await openTerminal(page);
  await openDockTab(page, "Intraday");
  const flow = page.getByRole("region", { name: "Intraday Flow" });
  await flow.getByRole("button", { name: "Replay", exact: true }).click();
  await flow.getByLabel("Replay day").fill("2026-06-12");
  await expect(flow).toContainText("12 Jun 2026 · 09:30 IST");
  await expect(flow).toContainText("Rebuilt from 5-minute bars");
  await expect(flow.getByRole("note")).toContainText("a board every 5 minutes");
  expect(requested).toContain("2026-06-12");
  await flow.getByRole("button", { name: "Previous", exact: true }).click();
  await expect(flow).toContainText("09:25 IST");
  await flow.getByRole("button", { name: "Previous", exact: true }).click();
  await expect(flow).toContainText("09:20 IST");
  await expect(flow.getByRole("button", { name: "Previous", exact: true })).toBeDisabled();
  // 300× real time: a 5-minute step every second.
  await flow.getByLabel("Replay speed").selectOption("300");
  await flow.getByRole("button", { name: "Play", exact: true }).click();
  await expect(flow).toContainText("09:25 IST", { timeout: 5000 });
  await expect(flow).toContainText("09:30 IST", { timeout: 5000 });
  await expect(flow.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
});

test("Flow evidence shows the gate verdict and says a small forward record proves nothing", async ({ page }) => {
  const pickDay = Date.UTC(2026, 11, 8);
  const pick = (id: string, r: number | null, twinR: number | null) => ({
    id, day: pickDay, symbol: id, side: "bull", pickedAt: pickDay + 14_400_000, rank: 1, strength: 1, percentile: 100,
    z: 100, s1: 99, t1: 103, t2: null, t3: null, blockId: "b", tags: row.tags, engineVersion: 1, instrument: "cash",
    outcome: { filled: r !== null, filledAt: null, result: r === null ? "no_fill" : "stop", exitPrice: null, exitAt: null, r, twinR },
  });
  const gate = {
    engineVersion: 1, verdict: "inconclusive", summary: "No proven edge — the board stays a watch list.", decidedOn: "2026-12-09",
    report: "docs/research/flow-gate-report.md",
    hypotheses: [{ id: "H1", question: "≥ +0.10R per filled pick", avgR: -0.393, t: -4.14, twinDiff: 0.114, pass: false }],
  };
  await page.route("**/api/flow/board?*", (route) => route.fulfill({ json: { status: "ready", board } }));
  await page.route("**/api/flow/picks?*", (route) =>
    route.fulfill({ json: { status: "ready", picks: [pick("AAA", -1, -0.5), pick("BBB", null, null)], stats: {}, gate } }),
  );
  await openTerminal(page);
  await openDockTab(page, "Intraday");
  const flow = page.getByRole("region", { name: "Intraday Flow" });
  await flow.getByRole("tab", { name: "Evidence" }).click();
  const gateCard = flow.getByRole("region", { name: "Research gate" });
  await expect(gateCard).toContainText("Inconclusive · engine v1 · 2026-12-09");
  await expect(gateCard.getByRole("row", { name: /H1/ })).toContainText("−0.39");
  await expect(gateCard.getByRole("link", { name: "docs/research/flow-gate-report.md" })).toHaveAttribute("href", /tradex-public\/blob\/main\/docs\/research\/flow-gate-report\.md$/);
  const record = flow.getByRole("region", { name: "Forward record" });
  await expect(record).toContainText("Filled1");
  await expect(record).toContainText("50% of 2 scored");
  await expect(record).toContainText("too few to conclude anything");
});
