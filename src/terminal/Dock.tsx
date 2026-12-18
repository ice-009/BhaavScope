"use client";

import { useMemo } from "react";
import { openSidePanel, useTerminal, type SidePanel } from "./store";
import { openSection, useArrival } from "./navigation";
import { type DockView } from "./shellModel";
import "./shell.css";
import { useScreenerFeed } from "@/client/screenerFeed";
import { Icons } from "./icons";
import { useHighLowFeed } from "@/client/highLowFeed";
import { istParts } from "@/core/market/session";
import { usePlanFeed } from "@/client/planFeed";
import { useDailyPlan } from "./usePlan";
import { useTimeMachine } from "@/client/timeMachine";
import { usePaperFeed } from "@/client/paperFeed";
import { useAlerts } from "@/client/alertsFeed";

/**
 * Each sub-view: its name in the dock, and how ⌘K finds it (the old tab's name
 * among the keywords, so "plan", "explore" or "flow" still find it).
 */
export const DOCK_VIEWS: Record<DockView, { label: string; icon: keyof typeof Icons; keywords: string }> = {
  plan: { label: "Today", icon: "target", keywords: "plan ideas setups take lots coach" },
  positions: { label: "Positions", icon: "ticket", keywords: "open trades paper replay holdings" },
  flow: { label: "Intraday", icon: "trending", keywords: "flow board strongest weakest" },
  ideas: { label: "Ideas", icon: "star", keywords: "notebook thesis track scorecard watch" },
  journal: { label: "Journal", icon: "list", keywords: "closed trades coach review" },
  screener: { label: "Setups", icon: "screener", keywords: "explore screener ideas btst swing" },
  compare: { label: "Compare", icon: "list", keywords: "rank score list" },
  highlow: { label: "Day high/low", icon: "chevronUp", keywords: "breakout new high low hi lo" },
  value: { label: "Value", icon: "star", keywords: "fundamentals long term portfolio" },
  backtest: { label: "Backtest", icon: "patterns", keywords: "equity drawdown" },
  lab: { label: "Lab", icon: "indicators", keywords: "signal research quintile" },
};

/** Open a section (#191): its page, Trading's section or Portfolio. Kept under its old name for its callers. */
export function openDockView(view: DockView) {
  openSection(view);
}

/** The counts behind the dock's badges and sub-tab counts (one place, so they agree). */
export function useDockCounts() {
  const open = useTerminal((state) => state.screener.open);
  const view = useTerminal((state) => state.screener.view);
  const listSize = useTerminal((state) => state.watchlist.length);
  const hlTotals = useHighLowFeed((feed) => feed.totals);
  const hlLive = useHighLowFeed((feed) => feed.status === "live");
  const ideas = useScreenerFeed((feed) => feed.ideas.size);
  const scanError = useScreenerFeed((feed) => feed.data?.status === "error");
  const plan = useDailyPlan();
  const planned = plan?.ideas.filter((idea) => idea.size.status === "ok").length ?? 0;
  const replaying = useTimeMachine((state) => state.asOf !== null);
  const paperOpen = usePaperFeed((feed) => (feed.data ? feed.data.summary.open + feed.data.summary.pending : 0));
  const liveOpen = usePlanFeed((feed) => (feed.trades?.trades ?? []).filter((trade) => trade.status === "open").length);
  const urgent = usePlanFeed((feed) => Object.values(feed.trades?.tracks ?? {}).filter((track) => track.urgent).length);
  // In a replay, Positions shows the replay's paper trades.
  const positions = replaying ? paperOpen : liveOpen;
  const views: Partial<Record<DockView, number | null>> = {
    plan: planned || null,
    positions: positions || null,
    screener: ideas || null,
    compare: listSize,
    highlow: hlTotals.highs + hlTotals.lows || null,
  };
  return { open, view, views, planned, positions, replaying, urgent, ideas, scanError, hlLive: hlLive && open && view === "highlow" };
}

/**
 * The right rail's five side panels (#159), in order. Market holds movers,
 * sectors and the results calendar as sub-tabs; Setup is the charted stock's
 * setup card and its day. Also the command palette's "Panels".
 */
export const PANELS: Array<{ id: SidePanel; label: string; title: string; icon: keyof typeof Icons; keywords: string }> = [
  { id: "watchlist", label: "Watchlist", title: "Watchlist and details", icon: "watchlist", keywords: "lists symbols" },
  { id: "alerts", label: "Alerts", title: "Alerts: price levels, % moves, plan and trade alerts (checked on the server)", icon: "alarm", keywords: "price level notify telegram push" },
  { id: "market", label: "Market", title: "Hotlists: movers, sectors and the results calendar", icon: "flame", keywords: "movers gainers losers sectors breadth results earnings hotlists" },
  { id: "options", label: "Options", title: "Options: implied volatility, skew, put–call ratio, max pain and the move the straddle prices (NSE F&O archive)", icon: "options", keywords: "iv implied volatility pcr max pain straddle" },
  { id: "setup", label: "Details", title: "Details: the charted stock's day, and its setup when you opened it from Trading", icon: "info", keywords: "details setup day range" },
];

/** How many of your stocks (the open list and the screener's ideas) report results within three days. */
export function useResultsSoon(): number {
  const watchlist = useTerminal((state) => state.watchlist);
  const events = useScreenerFeed((feed) => feed.results?.events);
  const ideaMap = useScreenerFeed((feed) => feed.ideas);
  return useMemo(() => {
    if (!events?.length) return 0;
    const mine = new Set([...watchlist, ...ideaMap.keys()]);
    const today = istParts().day;
    return new Set(events.filter((event) => mine.has(event.symbol) && event.date >= today && event.date <= today + 3 * 86_400_000).map((event) => event.symbol)).size;
  }, [events, watchlist, ideaMap]);
}

/** Narrow icon strip on the far right of the Chart page: the five side panels. */
export function WidgetBar() {
  const open = useTerminal((state) => state.watchlistOpen);
  const panel = useTerminal((state) => state.sidePanel);
  const symbol = useTerminal((state) => state.cells[state.activeCell].symbol);
  const arrived = useArrival() !== null;
  // Setups are Trading's: the rail counts them only for a stock opened from there.
  const setups = useScreenerFeed((feed) => (arrived ? (feed.ideas.get(symbol)?.hits.length ?? 0) : 0));
  const alertRules = useAlerts((state) => state.rules);
  const armedAlerts = useMemo(() => alertRules.filter((rule) => rule.kind === "move" || rule.triggeredAt === null).length, [alertRules]);
  const firedAlerts = useAlerts((state) => state.firedLastDay);
  const resultsSoon = useResultsSoon();

  return (
    <nav className="tx-widgetbar" aria-label="Side panels">
      {PANELS.map((entry) => {
        const Icon = Icons[entry.icon] as (props: { size?: number }) => React.ReactElement;
        return (
          <button
            type="button"
            key={entry.id}
            className={`tx-widget-btn ${open && panel === entry.id ? "is-active" : ""}`}
            title={entry.title}
            aria-label={`${entry.label} panel`}
            aria-pressed={open && panel === entry.id}
            onClick={() => openSidePanel(entry.id)}
          >
            <Icon size={22} />
            {entry.id === "alerts" && (firedAlerts > 0 || armedAlerts > 0) && (
              <span className={`tx-widget-badge ${firedAlerts ? "is-fired" : "is-muted"}`} title={`${armedAlerts} armed · ${firedAlerts} fired today`}>
                {firedAlerts || armedAlerts}
              </span>
            )}
            {entry.id === "market" && resultsSoon > 0 && (
              <span className="tx-widget-badge is-muted" title={`${resultsSoon} of your stocks report results within 3 days`}>
                {resultsSoon > 99 ? "99+" : resultsSoon}
              </span>
            )}
            {entry.id === "setup" && setups > 0 && (
              <span className="tx-widget-badge" title={`${symbol}: ${setups} setup${setups === 1 ? "" : "s"} today`}>
                {setups}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
