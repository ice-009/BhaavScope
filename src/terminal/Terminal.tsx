"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import type { Tool } from "@/chart/types";
import { ChartCell } from "./ChartCell";
import { DrawingToolbar } from "./DrawingToolbar";
import { IndicatorsDialog } from "./IndicatorsDialog";
import { LayoutNameDialog, LayoutToast, type LayoutDialogState } from "./LayoutsMenu";
import { IdeaDialogHost } from "./IdeaDialog";
import { SymbolSearch } from "./SymbolSearch";
import { CommandPalette, ShortcutsDialog } from "./CommandPalette";
import { TopBar } from "./TopBar";
import { HubBanner } from "./HubBanner";
import { ReplayBar, TimeMachineBanner } from "./TimeMachine";
import { useTimeMachine } from "@/client/timeMachine";
import { AlertWatcher } from "./Alerts";
import { QualityAlertWatcher } from "./QualityAlerts";
import { BtstAlertWatcher } from "./ScreenerAlerts";
import { usePlanPolling } from "@/client/planFeed";
import { useHighLowPolling } from "@/client/highLowFeed";
import { SmcGuide } from "./SmcGuide";
import { LayoutGuide } from "./LayoutGuide";
import { RangeBar } from "./RangeBar";
import { Watchlist } from "./Watchlist";
import { clearChartTrade } from "./chartTradeStore";
import { LAYOUTS, addToWatchlist, engines, getState, setTool, toggleWatchlist, updateActiveCell, updateCell, useTerminal } from "./store";
import { TerminalUIContext, type TerminalUI } from "./ui";
import { useScreenerPolling } from "@/client/screenerFeed";
import { stepIdea } from "./ideaActions";
import { WidgetBar } from "./Dock";
import { pageOf, viewOfPath, type AppPage } from "./shellModel";
import { markArrival, openOnChartPage, setNavigator, takeChartRequest } from "./navigation";
import { Icons } from "./icons";
import "./workspace.css";
import { Splitter } from "./Splitter";
import { NARROW_MAX_WIDTH, PREVIEW_MIN_WIDTH } from "./breakpoints";
import { api } from "@/client/api";
import { DEFAULT_SIZES, addPresetList, setSizes, setState, type LayoutId } from "./store";

const TOOL_SHORTCUTS: Record<string, Tool> = { KeyT: "trendline", KeyH: "hline", KeyF: "fib", KeyR: "rect" };

interface SearchState {
  query: string;
  mode: "chart" | "watchlist" | "compare";
}

/**
 * The app shell (#191): every page sits under one top bar, and the charts stay mounted in the
 * same place on every page so they keep their state and live prices: the whole page on the
 * Chart page, a preview pane beside Trading (`children`) on wide screens, hidden on Portfolio.
 */
export function Terminal({ children }: { children?: ReactNode }) {
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "unauthenticated") router.push("/auth/signin");
  }, [router, status]);

  if (status !== "authenticated" || !session) {
    return (
      <div className="tx-boot">
        <span className="tx-spinner" />
      </div>
    );
  }
  return <Workspace>{children}</Workspace>;
}

function Workspace({ children }: { children?: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const page: AppPage = pageOf(pathname);
  const onChart = page === "chart";
  const layout = useTerminal((state) => state.layout);
  const activeCell = useTerminal((state) => state.activeCell);
  const symbol = useTerminal((state) => state.cells[state.activeCell]?.symbol ?? "");
  const watchlistOpen = useTerminal((state) => state.watchlistOpen);
  const [search, setSearch] = useState<SearchState | null>(null);
  const [indicatorsOpen, setIndicatorsOpen] = useState(false);
  const [guide, setGuide] = useState<"smc" | null>(null);
  const [layoutDialog, setLayoutDialog] = useState<LayoutDialogState | null>(null);
  const [palette, setPalette] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  useScreenerPolling(useTerminal((state) => state.screener.universe));
  // The Time Machine shows a past day: live-only panels and watchers are off.
  const pastDay = useTimeMachine((state) => state.asOf !== null);
  useHighLowPolling(viewOfPath(pathname) === "highlow" && !pastDay);
  usePlanPolling();

  // Helpers outside React (openDockView, openOnChartPage…) move between pages through this.
  useEffect(() => {
    setNavigator((href) => router.push(href), page);
  }, [router, page]);

  // Where a page shows no chart preview (Portfolio, whose Value screens have their own company
  // drawer; Trading on phones and iPad portrait), picking a stock there opens it on the Chart
  // page, with the way back.
  const shownSymbol = useRef(symbol);
  useEffect(() => {
    if (symbol === shownSymbol.current) return;
    shownSymbol.current = symbol;
    if (takeChartRequest()) return; // openOnChartPage already went there
    const preview = page === "trading" && window.matchMedia(`(min-width: ${PREVIEW_MIN_WIDTH}px)`).matches;
    if (!onChart && !preview) {
      markArrival(page, symbol);
      router.push("/");
    }
  }, [symbol, onChart, page, router]);

  // First run after this update: make the full F&O list the default watchlist (once — later changes stick).
  useEffect(() => {
    if (getState().fnoSeeded) return;
    let cancelled = false;
    api
      .presets()
      .then((presets) => {
        const all = presets.find((preset) => preset.id === "preset-fno-all");
        if (cancelled || !all?.symbols.length) return;
        const { watchlistOpen, sidePanel } = getState();
        addPresetList(all.name, all.symbols);
        // Seeding shouldn't pop the sidebar open (e.g. over the chart on iPad portrait).
        setState((current) => ({ ...current, fnoSeeded: true, watchlistOpen, sidePanel }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Where the sidebar is a drawer over the chart (iPad portrait), start with the chart visible.
  useEffect(() => {
    if (window.innerWidth <= NARROW_MAX_WIDTH && getState().watchlistOpen) toggleWatchlist();
  }, []);

  const cellCount = LAYOUTS.find((entry) => entry.id === layout)?.cells ?? 1;
  const modalOpen = Boolean(search) || indicatorsOpen || Boolean(layoutDialog) || Boolean(guide) || palette || shortcuts;

  const ui = useMemo<TerminalUI>(
    () => ({
      openSearch: (options) => setSearch({ query: options?.query ?? "", mode: options?.mode ?? "chart" }),
      openIndicators: () => setIndicatorsOpen(true),
      openGuide: (name) => setGuide(name),
      openPalette: () => setPalette(true),
      openShortcuts: () => setShortcuts(true),
    }),
    [],
  );

  const onKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (modalOpen) return;
      // ⌘K / Ctrl+K: the command palette, also from inside a field (#146).
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPalette(true);
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      if (event.key === "?" && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        setShortcuts(true);
        return;
      }
      // Step through the screener's trade ideas (the chart, or Trading's preview).
      if ((event.key === "]" || event.key === "[") && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        stepIdea(event.key === "]" ? 1 : -1);
        return;
      }
      const engine = engines.get(getState().activeCell);
      if (event.key === "Escape") {
        // A pending drawing, a tool or a selection goes first; then a trade drawn from a card (#163),
        // also in Trading's chart preview.
        if (!engine?.cancel()) clearChartTrade();
        return;
      }
      // The rest act on the chart: only on the Chart page.
      if (!onChart) return;
      if (event.key === "Delete" || event.key === "Backspace") {
        if (engine?.deleteSelected()) event.preventDefault();
        return;
      }
      if (event.altKey && !event.metaKey && !event.ctrlKey && TOOL_SHORTCUTS[event.code]) {
        event.preventDefault();
        setTool(TOOL_SHORTCUTS[event.code]);
        return;
      }
      if (event.key === "/" && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        setIndicatorsOpen(true);
        return;
      }
      // Typing a ticker anywhere opens symbol search pre-filled, like TradingView.
      if (!event.metaKey && !event.ctrlKey && !event.altKey && /^[a-z0-9]$/i.test(event.key)) {
        event.preventDefault();
        setSearch({ query: event.key.toUpperCase(), mode: "chart" });
      }
    },
    [modalOpen, onChart],
  );

  useEffect(() => {
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onKeyDown]);

  return (
    <TerminalUIContext.Provider value={ui}>
      <div className="tx-root" data-page={page}>
        <TopBar page={page} onLayoutDialog={setLayoutDialog} />
        <HubBanner />
        <TimeMachineBanner />
        <ReplayBar />
        <div className="tx-body">
          {/* Trading and Portfolio (empty on the Chart page). */}
          <div className="tx-pageview" hidden={onChart}>
            {children}
          </div>
          {/* The charts: always mounted here, so they keep their state across pages. */}
          <div className="tx-chartws" data-testid="chart-workspace">
            {onChart && <DrawingToolbar />}
            <div className="tx-center">
              {!onChart && <PreviewBar symbol={symbol} />}
              <ChartGrid layout={layout} cellCount={cellCount} activeCell={activeCell} />
              {onChart && <RangeBar />}
              {onChart && <LayoutGuide />}
            </div>
            {onChart && watchlistOpen && <Watchlist />}
            {onChart && <WidgetBar />}
          </div>
        </div>
      </div>

      {search && (
        <SymbolSearch
          initialQuery={search.query}
          title={search.mode === "watchlist" ? "Add to watchlist" : search.mode === "compare" ? "Compare with symbol" : "Symbol search"}
          onSelect={(symbol) =>
            search.mode === "watchlist" ? addToWatchlist(symbol) : search.mode === "compare" ? updateCell(getState().activeCell, { compare: symbol }) : updateActiveCell({ symbol })
          }
          onClose={() => setSearch(null)}
        />
      )}
      {indicatorsOpen && <IndicatorsDialog onClose={() => setIndicatorsOpen(false)} />}
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
      {shortcuts && <ShortcutsDialog onClose={() => setShortcuts(false)} />}
      {guide === "smc" && <SmcGuide onClose={() => setGuide(null)} />}
      {layoutDialog && <LayoutNameDialog dialog={layoutDialog} onClose={() => setLayoutDialog(null)} />}
      <LayoutToast />
      <IdeaDialogHost />
      {!pastDay && <AlertWatcher />}
      {!pastDay && <BtstAlertWatcher />}
      <QualityAlertWatcher />
    </TerminalUIContext.Provider>
  );
}

/** The chart preview's header beside Trading and Portfolio: the stock, and the way to the full chart. */
function PreviewBar({ symbol }: { symbol: string }) {
  return (
    <div className="tx-preview-bar">
      <span className="tx-preview-label">Chart</span>
      <button type="button" className="tx-preview-open" onClick={() => openOnChartPage(symbol)} title={`Open ${symbol} on the Chart page`}>
        Open {symbol} in Chart <Icons.maximize size={13} />
      </button>
    </div>
  );
}

const MIN_SHARE = 0.2;
const clampShare = (value: number) => Math.min(1 - MIN_SHARE, Math.max(MIN_SHARE, value));

/** The chart cells, with draggable dividers between them in multi-chart layouts. */
function ChartGrid({ layout, cellCount, activeCell }: { layout: LayoutId; cellCount: number; activeCell: number }) {
  const sizes = useTerminal((state) => state.sizes);
  const ref = useRef<HTMLElement>(null);
  const startRef = useRef({ col: sizes.gridCol, row: sizes.gridRow, width: 1, height: 1 });

  const hasCol = layout === "2v" || layout === "3" || layout === "4";
  const hasRow = layout === "2h" || layout === "3" || layout === "4";
  const col = `${sizes.gridCol}fr ${1 - sizes.gridCol}fr`;
  const row = `${sizes.gridRow}fr ${1 - sizes.gridRow}fr`;
  const template =
    layout === "2v" ? `1fr / ${col}` : layout === "2h" ? `${row} / 1fr` : layout === "3" || layout === "4" ? `${row} / ${col}` : undefined;

  const begin = () => {
    const box = ref.current?.getBoundingClientRect();
    startRef.current = { col: sizes.gridCol, row: sizes.gridRow, width: box?.width ?? 1, height: box?.height ?? 1 };
  };

  return (
    <main ref={ref} className={`tx-grid tx-grid-${layout}`} style={template ? { gridTemplate: template } : undefined}>
      {Array.from({ length: cellCount }, (_, index) => (
        <ChartCell key={index} index={index} active={index === activeCell} multi={cellCount > 1} />
      ))}
      {hasCol && (
        <Splitter
          axis="x"
          label="Resize charts"
          className="tx-grid-split"
          style={{ left: `calc(${sizes.gridCol * 100}% - 3px)` }}
          onStart={begin}
          onDrag={(dx) => setSizes({ gridCol: clampShare(startRef.current.col + dx / startRef.current.width) })}
          onReset={() => setSizes({ gridCol: DEFAULT_SIZES.gridCol })}
        />
      )}
      {hasRow && (
        <Splitter
          axis="y"
          label="Resize charts"
          className="tx-grid-split"
          // In "1 large + 2 small" the row divider only splits the right column.
          style={{ top: `calc(${sizes.gridRow * 100}% - 3px)`, left: layout === "3" ? `${sizes.gridCol * 100}%` : 0 }}
          onStart={begin}
          onDrag={(dy) => setSizes({ gridRow: clampShare(startRef.current.row + dy / startRef.current.height) })}
          onReset={() => setSizes({ gridRow: DEFAULT_SIZES.gridRow })}
        />
      )}
    </main>
  );
}
