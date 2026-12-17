"use client";

import { useState } from "react";
import { rankMoves, type FlowRanks } from "@/core/flow/rankMoves";
import type { FlowBoard, FlowPickRecord, FlowRow } from "@/core/flow/types";
import { Button, DataTable, Disclosure, EmptyState, Select } from "./kit";
import { TradeCard, TradeDetail } from "./trade/TradeCard";
import { flowOutcomeStatus, plannedRR, rCell } from "./trade/tradeModel";
import {
  BUILTIN_VIEWS,
  DEFAULT_FLOW_FILTERS,
  RR_STEPS,
  TAG_FILTERS,
  boardSectors,
  currentView,
  filterRows,
  filtersActive,
  istTime,
  lastPrice,
  num,
  outcomePill,
  price,
  sanitizeViews,
  strengthMax,
  times,
  upsertView,
  type FlowFilters,
  type FlowView,
} from "./flowModel";
import { FlowBoardList } from "./FlowBoardList";
import { FlowPicture } from "./FlowPicture";
import { FlowSectors } from "./FlowSectors";
import { FlowTopSetups } from "./FlowTopSetups";

// The Flow board screen (Flow UX, after order-block.com's board; earlier #130,
// #145): the market picture across the top, today's top setups, then the
// Bullish and Bearish boards beside the sector flow. The filters (views,
// sector, minimum R:R, event risk, context tags, saved views) sit behind one
// Filter button; the Market X-ray and today's logged setups behind closed
// disclosures at the foot. Every stock opens its setup.

const VIEW_KEY = "tradex.flow.views.v1";
function loadViews() {
  try {
    return sanitizeViews(JSON.parse(localStorage.getItem(VIEW_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

export function FlowRankings({
  board,
  previous,
  filters,
  onFilters,
  onSelect,
}: {
  board: FlowBoard;
  previous: FlowRanks | null;
  filters: FlowFilters;
  onFilters: (filters: FlowFilters) => void;
  onSelect: (row: FlowRow) => void;
}) {
  const [filtering, setFiltering] = useState(false);
  const moves = rankMoves(previous, board);
  const scale = strengthMax(board);
  const active = filtersActive(filters);
  const activeCount = (filters.sector ? 1 : 0) + (filters.minRr ? 1 : 0) + (filters.hideEvents ? 1 : 0) + filters.tags.length;
  const clear = () => onFilters(DEFAULT_FLOW_FILTERS);
  return (
    <>
      <FlowPicture board={board} onSelect={onSelect} />
      <FlowTopSetups board={board} onSelect={onSelect} />
      <div className="flow-boards-bar">
        <Button size="sm" pressed={filtering} aria-expanded={filtering} onClick={() => setFiltering(!filtering)}>
          Filter{activeCount > 0 && <span className="tx-tab-count flow-filter-count">{activeCount}</span>}
        </Button>
        {active && (
          <Button size="sm" variant="ghost" onClick={clear}>
            Clear
          </Button>
        )}
      </div>
      {filtering && <FilterPanel board={board} filters={filters} onFilters={onFilters} />}
      <div className="flow-grid">
        {(["bull", "bear"] as const).map((side) => (
          <FlowBoardList
            key={side}
            side={side}
            rows={filterRows(board[side], filters)}
            ordered={board[side]}
            mode={board.mode}
            moves={moves[side]}
            scale={scale}
            stamp={board.asOf}
            filtered={active}
            onSelect={onSelect}
            onClear={clear}
          />
        ))}
        <FlowSectors board={board} onSelect={onSelect} />
      </div>
      <Disclosure summary="Market X-ray" className="flow-foot">
        <FlowXray board={board} />
      </Disclosure>
      <Disclosure summary={`Today’s logged setups (${board.picksToday.length})`} className="flow-foot">
        <p className="flow-lede">Every setup the rules logged today (top three per side, first time each), scored after 15:35 for the forward record.</p>
        {board.picksToday.length ? (
          <ul className="tx-trade-list" aria-label="Today’s setups">
            {board.picksToday.map((p) => (
              <FlowPickCard key={p.id} pick={p} board={board} onSelect={onSelect} />
            ))}
          </ul>
        ) : (
          <p className="flow-dim flow-none">None yet today.</p>
        )}
      </Disclosure>
    </>
  );
}

/** The board's filters: a view, sector, minimum R:R and event risk on one row; the context tags and saved views under it. */
function FilterPanel({ board, filters, onFilters }: { board: FlowBoard; filters: FlowFilters; onFilters: (filters: FlowFilters) => void }) {
  const [views, setViews] = useState<FlowView[]>(loadViews);
  const [name, setName] = useState("");
  const [notice, setNotice] = useState("");
  function save() {
    const next = upsertView(views, { name, filters });
    if (next === views) {
      setNotice("Choose a name distinct from the built-in views.");
      return;
    }
    try {
      localStorage.setItem(VIEW_KEY, JSON.stringify(next));
      setViews(next);
      setName("");
      setNotice("View saved.");
    } catch {
      setNotice("This browser could not save the view.");
    }
  }
  const allViews = [...BUILTIN_VIEWS, ...views];
  return (
    <div className="flow-filters" role="group" aria-label="Board filters">
      <div className="tx-toolbar">
        <Select
          label="View"
          size="sm"
          placeholder="Custom"
          options={allViews.map((v) => ({ value: v.name, label: v.name }))}
          value={currentView(filters, views)?.name ?? ""}
          onChange={(value) => {
            const picked = allViews.find((v) => v.name === value);
            if (picked) onFilters(picked.filters);
          }}
        />
        <Select label="Sector" size="sm" options={[{ value: "", label: "All" }, ...boardSectors(board).map((s) => ({ value: s, label: s }))]} value={filters.sector} onChange={(sector) => onFilters({ ...filters, sector })} />
        <Select
          label="Minimum R:R"
          shortLabel="Min R:R"
          size="sm"
          options={RR_STEPS.map((n) => ({ value: n, label: n ? `≥ ${n}` : "Any" }))}
          value={filters.minRr}
          onChange={(minRr) => onFilters({ ...filters, minRr })}
        />
        <Button size="sm" pressed={filters.hideEvents} onClick={() => onFilters({ ...filters, hideEvents: !filters.hideEvents })}>
          Hide event risks
        </Button>
      </div>
      <div className="tx-toolbar">
        {TAG_FILTERS.map((t) => (
          <Button
            key={t.id}
            size="sm"
            title={t.title}
            pressed={filters.tags.includes(t.id)}
            onClick={() => onFilters({ ...filters, tags: filters.tags.includes(t.id) ? filters.tags.filter((id) => id !== t.id) : [...filters.tags, t.id] })}
          >
            {t.label}
          </Button>
        ))}
      </div>
      <div className="tx-toolbar flow-save">
        <input className="tx-input" aria-label="View name" placeholder="View name" value={name} maxLength={48} onChange={(e) => setName(e.target.value)} />
        <Button size="sm" disabled={!name.trim()} onClick={save}>
          Save view
        </Button>
        <span role="status" className="flow-notice">
          {notice}
        </span>
      </div>
    </div>
  );
}

/** The Market X-ray: signed strength across, volume against its usual up; with the market data behind it. */
function FlowXray({ board }: { board: FlowBoard }) {
  const maxStrength = Math.max(1, ...board.dots.map((d) => Math.abs(d.strength)));
  const plotted = board.dots.filter((d) => d.relVolume !== null);
  const maxVolume = Math.max(1, ...plotted.map((d) => d.relVolume!));
  return (
    <div className="flow-xray-wrap">
      {plotted.length ? (
        <svg className="flow-xray" viewBox="0 0 420 214" role="img" aria-label="Strength versus relative volume by stock">
          <rect x="214" y="12" width="188" height="166" className="flow-xray-bull" />
          <rect x="25" y="12" width="189" height="166" className="flow-xray-bear" />
          <path d="M 25 12 V 178 H 402 M 214 12 V 178" fill="none" className="flow-xray-axis" />
          {plotted.map((d) => (
            <circle key={d.symbol} cx={214 + (182 * d.strength) / maxStrength} cy={176 - (160 * d.relVolume!) / maxVolume} r={d.pick ? 5 : 3} className={d.strength >= 0 ? "flow-dot-bull" : "flow-dot-bear"}>
              <title>
                {d.symbol} · {num(d.strength)} strength · {times(d.relVolume)} volume
              </title>
            </circle>
          ))}
          <g className="flow-xray-text">
            <text x="1" y="14">
              {num(maxVolume, 1)}×
            </text>
            <text x="25" y="195">
              −{num(maxStrength, 1)}
            </text>
            <text x="210" y="195">
              0
            </text>
            <text x="402" y="195" textAnchor="end">
              +{num(maxStrength, 1)}
            </text>
            <text x="32" y="210">
              ← Bearish
            </text>
            <text x="396" y="210" textAnchor="end">
              Bullish →
            </text>
          </g>
        </svg>
      ) : (
        <EmptyState compact title="No volume readings yet" />
      )}
      <Disclosure summary={`Market data (${board.dots.length})`}>
        <DataTable dense maxHeight={320} caption="Market data">
          <thead>
            <tr>
              <th>Symbol</th>
              <th>Sector</th>
              <th className="is-num">Strength</th>
              <th className="is-num">Rel. volume</th>
              <th className="is-num">Turnover ₹ cr</th>
            </tr>
          </thead>
          <tbody>
            {board.dots.map((d) => (
              <tr key={d.symbol}>
                <td className="flow-strong">{d.symbol}</td>
                <td>{d.sector}</td>
                <td className={`is-num tx-tone tone-${d.strength > 0 ? "pos" : d.strength < 0 ? "neg" : "neutral"}`}>{num(d.strength)}</td>
                <td className="is-num">{times(d.relVolume)}</td>
                <td className="is-num">{num(d.turnoverCr, 1)}</td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </Disclosure>
    </div>
  );
}

/**
 * One of today's logged setups as a TradeCard (#162): the side, the board it
 * came from, its 15:35 score as the status, Z, the stop and the first target
 * on the bar, the R it made or the R:R it planned. Opening it shows the setup.
 */
function FlowPickCard({ pick, board, onSelect }: { pick: FlowPickRecord; board: FlowBoard; onSelect: (row: FlowRow) => void }) {
  const row = board[pick.side].find((r) => r.symbol === pick.symbol) ?? null;
  const outcome = outcomePill(pick.outcome);
  const status = flowOutcomeStatus(pick.outcome);
  const rr = plannedRR(pick.z, pick.s1, pick.t1);
  return (
    <TradeCard
      symbol={pick.symbol}
      side={pick.side === "bull" ? "long" : "short"}
      instrument={pick.instrument}
      status={status}
      statusText={pick.outcome ? undefined : "Awaiting 15:35"}
      statusTitle={outcome.label}
      meta={`${istTime(pick.pickedAt)} · #${pick.rank}`}
      onOpen={row ? () => onSelect(row) : undefined}
      openTitle={`Open the ${pick.symbol} setup`}
      levels={{ stop: pick.s1, entry: pick.z, target: pick.t1, last: pick.outcome?.exitPrice ?? (row ? lastPrice(row) : null), entryName: "Z", lastName: pick.outcome?.exitPrice ? "exit" : "now", exitText: "3:15 PM" }}
      r={pick.outcome?.r !== null && pick.outcome?.r !== undefined ? rCell("final", pick.outcome.r, 2) : rCell("planned", rr)}
      size={null}
      details={
        <>
          <TradeDetail label="Logged">
            {istTime(pick.pickedAt)} IST · rank {pick.rank} · strength {num(pick.strength)}
          </TradeDetail>
          {(pick.t2 !== null || pick.t3 !== null) && (
            <TradeDetail label="Targets">
              {[pick.t1, pick.t2, pick.t3].map((t, i) => (t === null ? null : `T${i + 1} ${price(t)}`)).filter(Boolean).join(" · ")}
            </TradeDetail>
          )}
          <TradeDetail label="Result">{outcome.label}</TradeDetail>
        </>
      }
    />
  );
}
