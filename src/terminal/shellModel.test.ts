import { describe, expect, it } from "vitest";
import type { ApiUsageResponse } from "@/contracts/api";
import { APP_PAGES, TRADING_GROUPS, hrefOf, pageOf, viewOfPath, DOCK_TABS, badgeText, commandScore, feedState, filterCommands, hubState, migrateLastViews, migrateSidePanel, migrateView, quickDays, shortDay, tabOf, type Command } from "./shellModel";

describe("shortDay", () => {
  it("drops the year when it is this year", () => {
    expect(shortDay("2026-11-12", 2026)).toBe("12 Nov");
    expect(shortDay("2025-06-13", 2026)).toBe("13 Jun 2025");
    expect(shortDay("bad", 2026)).toBe("bad");
  });
});

describe("quickDays", () => {
  it("offers yesterday, a week, a month and a year back", () => {
    expect(quickDays("2026-03-31").map((pick) => pick.day)).toEqual(["2026-03-30", "2026-03-24", "2026-03-03", "2025-03-31"]);
  });
});

describe("feedState", () => {
  it("names the feed and colours it", () => {
    expect(feedState("live", false)).toEqual({ label: "Live", tone: "pos" });
    expect(feedState("offline", false).tone).toBe("neg");
    expect(feedState("live", true).label).toBe("End-of-day");
  });
  it("turns a live stream that went quiet amber, with how long", () => {
    expect(feedState("live", false, 59_000)).toEqual({ label: "Live", tone: "pos" });
    expect(feedState("live", false, 75_000)).toEqual({ label: "Quiet 75s", tone: "warn" });
    expect(feedState("live", false, 200_000).label).toBe("Quiet 3m");
    expect(feedState("delayed", false, 200_000).label).toBe("Delayed"); // polled: already amber
  });
});

describe("hubState", () => {
  const usage = (patch: Partial<ApiUsageResponse>, hub: Partial<ApiUsageResponse["hub"]> = {}) =>
    ({ usedToday: 100, dayCap: 1000, strikes: 0, ...patch, hub: { configured: true, reachable: true, healthy: true, brokerConnected: true, endOfDay: false, ...hub } }) as ApiUsageResponse;
  it("is green when the hub is fine", () => expect(hubState(usage({})).tone).toBe("pos"));
  it("is amber past 70 % of the day's budget", () => expect(hubState(usage({ usedToday: 750 })).tone).toBe("warn"));
  it("is red past 90 %, after a 429 or when the hub is down", () => {
    expect(hubState(usage({ usedToday: 950 })).tone).toBe("neg");
    expect(hubState(usage({ strikes: 1 })).tone).toBe("neg");
    expect(hubState(usage({}, { reachable: false })).tone).toBe("neg");
    expect(hubState(usage({}, { configured: false })).label).toMatch(/no hub/);
  });
  it("is neutral before the first answer", () => expect(hubState(null).tone).toBe("neutral"));
});

describe("command matching", () => {
  const commands: Command[] = [
    { id: "a", group: "Pages", label: "Plan" },
    { id: "b", group: "Pages", label: "Explore", keywords: "screener ideas" },
    { id: "c", group: "Pages", label: "Day High/Low" },
    { id: "d", group: "Actions", label: "Replay a day", keywords: "time machine" },
  ];
  it("ranks a label prefix over a word over initials", () => {
    expect(commandScore("pl", commands[0])).toBeGreaterThan(commandScore("screen", commands[1]));
    expect(commandScore("dhl", commands[2])).toBeGreaterThan(0);
    expect(commandScore("zzz", commands[2])).toBe(0);
  });
  it("finds by keyword and keeps every command for an empty query", () => {
    expect(filterCommands(commands, "time").map((command) => command.id)).toEqual(["d"]);
    expect(filterCommands(commands, "").map((command) => command.id)).toEqual(["a", "b", "c", "d"]);
    expect(filterCommands(commands, "screener")[0].id).toBe("b");
  });
});

describe("the dock's tabs (#159)", () => {
  it("holds every old tab as a sub-view, each in one tab", () => {
    const views = DOCK_TABS.flatMap((tab) => tab.views);
    expect(DOCK_TABS.map((tab) => tab.label)).toEqual(["Trade", "Flow", "Scan", "Research"]);
    expect(new Set(views).size).toBe(views.length);
    for (const old of ["plan", "screener", "compare", "highlow", "flow", "backtest", "lab", "value"]) expect(views).toContain(old);
    expect(tabOf("flow")).toBe("flow");
    expect(tabOf("highlow")).toBe("scan");
    expect(tabOf("lab")).toBe("research");
  });
  it("migrates stored and linked views", () => {
    expect(migrateView("plan")).toBe("plan");
    expect(migrateView("paper")).toBe("positions");
    expect(migrateView("explore")).toBe("screener");
    expect(migrateView("value")).toBe("value");
    expect(migrateView("nonsense")).toBe("plan");
    expect(migrateView(undefined)).toBe("plan");
  });
  it("remembers each tab's last sub-view, dropping ones in the wrong tab", () => {
    expect(migrateLastViews(undefined, "compare")).toEqual({ trade: "plan", flow: "flow", scan: "compare", research: "value" });
    expect(migrateLastViews({ trade: "journal", scan: "lab", research: "backtest" }, "flow")).toEqual({ trade: "journal", flow: "flow", scan: "screener", research: "backtest" });
    expect(migrateLastViews({ trade: "flow" }, "flow").trade).toBe("plan");
  });
  it("writes one badge from the non-zero counts", () => {
    expect(badgeText([[2, "open"], [5, "ideas"]])).toBe("2 open · 5 ideas");
    expect(badgeText([[0, "open"], [5, "ideas"]])).toBe("5 ideas");
    expect(badgeText([[0, "open"]])).toBe("");
  });
});

describe("the side rail's five panels (#159)", () => {
  it("moves movers, sectors and results into Market's sub-tabs", () => {
    expect(migrateSidePanel("sectors", undefined)).toEqual({ sidePanel: "market", marketTab: "sectors" });
    expect(migrateSidePanel("results", "movers")).toEqual({ sidePanel: "market", marketTab: "results" });
    expect(migrateSidePanel("alerts", "sectors")).toEqual({ sidePanel: "alerts", marketTab: "sectors" });
    expect(migrateSidePanel("gone", 3)).toEqual({ sidePanel: "watchlist", marketTab: "movers" });
  });
});

describe("pages (#191)", () => {
  it("knows the page of a path", () => {
    expect(["/", "/brief", "/trading", "/trading/intraday", "/portfolio", "/portfolio/dips"].map(pageOf)).toEqual(["chart", "chart", "trading", "trading", "portfolio", "portfolio"]);
    expect(APP_PAGES.map((page) => page.href)).toEqual(["/", "/portfolio", "/trading"]);
  });
  it("gives every section a path and reads it back", () => {
    for (const view of TRADING_GROUPS.flatMap((group) => group.sections.map((section) => section.view))) expect(viewOfPath(hrefOf(view))).toBe(view);
    expect(hrefOf("plan")).toBe("/trading");
    expect(hrefOf("flow")).toBe("/trading/intraday");
    expect(hrefOf("value")).toBe("/portfolio");
    expect(viewOfPath("/portfolio")).toBe("value");
    expect(viewOfPath("/trading/nope")).toBe("plan");
    expect(viewOfPath("/")).toBeNull();
  });
  it("puts every dock view somewhere", () => {
    const placed = new Set([...TRADING_GROUPS.flatMap((group) => group.sections.map((section) => section.view)), "value"]);
    expect(DOCK_TABS.flatMap((tab) => tab.views).filter((view) => !placed.has(view))).toEqual([]);
  });
});
