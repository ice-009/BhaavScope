"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/client/api";
import { useAsOfKey } from "@/client/timeMachine";
import { useFlowRequest } from "@/client/useFlowRequest";
import type { FlowBoard, FlowInstrument, FlowRow } from "@/core/flow/types";
import { DAY_MS, istParts } from "@/core/market/session";
import type { FlowRanks } from "@/core/flow/rankMoves";
import { Button, Callout, EmptyState, Glyph, IconButton, InfoTip, PanelHeader, Pill, Segmented, Select, TabPanel, Tabs, type Tone } from "./kit";
import { DEFAULT_FLOW_FILTERS, dayText, filterRows, freshnessOf, istTime, lastSessionDay, nextOpenText, PHASES, sessionPosition, type FlowFilters } from "./flowModel";
import { FlowRankings } from "./FlowRankings";
import { setFlowInstrument, usePrefs } from "./uiPrefs";
import { FlowSetup } from "./FlowSetup";
import { FlowEvidence } from "./FlowEvidence";
import "./flow.css";

// The Flow tab (#130, on the UI kit since #145; laid out after
// order-block.com's board since the Flow UX rebuild): a PanelHeader with two
// views (the Board and the Evidence), Cash / Futures and Replay on the right;
// a slim status strip (session, time, freshness, Unproven); then the board
// screen (FlowRankings.tsx). Every no-board state is an EmptyState; the replay
// transport is one toolbar.

const today = () => new Date(istParts().day).toISOString().slice(0, 10);
/** Replay reaches back a year: recorded days exactly, earlier ones rebuilt from 5-minute bars. */
const oldestReplayDay = () => new Date(istParts().day - 365 * DAY_MS).toISOString().slice(0, 10);
/** Playback speeds: a recorded day steps a minute, a rebuilt day 5 minutes, at this multiple of real time. */
const SPEEDS = [10, 60, 300] as const;
type Speed = (typeof SPEEDS)[number];
const VIEWS = ["Board", "Evidence"] as const;
type View = (typeof VIEWS)[number];
const TABS_ID = "flow-views";

export function FlowPanel() {
  const historicalDay = useAsOfKey();
  return <FlowSession key={historicalDay} historicalDay={historicalDay} />;
}

function FlowSession({ historicalDay }: { historicalDay: string }) {
  const instrument = usePrefs((prefs) => prefs.flowInstrument);
  const [replayDay, setReplayDay] = useState(historicalDay);
  const [at, setAt] = useState<number | null>(null);
  const [play, setPlay] = useState(false);
  const [speed, setSpeed] = useState<Speed>(10);
  const [page, setPage] = useState<View>("Board");
  // Kept here so a trip to Evidence and back doesn't reset them.
  const [filters, setFilters] = useState<FlowFilters>(DEFAULT_FLOW_FILTERS);
  const [selected, setSelected] = useState<{ row: FlowRow; board: FlowBoard } | null>(null);
  const [retry, setRetry] = useState(0);
  const request = useCallback(
    (signal: AbortSignal) => {
      void retry;
      return replayDay ? api.flowReplay(replayDay, at ?? Date.parse(replayDay + "T15:30:00+05:30"), instrument, signal) : api.flowBoard(instrument, signal);
    },
    [at, instrument, replayDay, retry],
  );
  const { data, error } = useFlowRequest<Awaited<ReturnType<typeof api.flowBoard>> | Awaited<ReturnType<typeof api.flowReplay>>>(request, replayDay ? 0 : 60000);
  const board = data?.status === "ready" || data?.status === "closed" ? data.board : null;
  const previous: FlowRanks | null = data && (data.status === "ready" || data.status === "closed") ? (data.previous ?? null) : null;
  const minutes = data?.status === "ready" && "minutes" in data ? data.minutes : [];
  const replay = data?.status === "ready" && "source" in data ? data : null;
  const index = board ? minutes.indexOf(board.asOf) : -1;
  const next = index >= 0 ? minutes[index + 1] : undefined;
  const delay = board && next ? (next - board.asOf) / speed : 0;
  useEffect(() => {
    if (!play || !next) return;
    const timer = setTimeout(() => setAt(next), delay);
    return () => clearTimeout(timer);
  }, [next, play, delay]);
  function changeDay(day: string) {
    setReplayDay(day);
    setPlay(false);
    setAt(null);
    setSelected(null);
  }
  const refresh = () => setRetry((n) => n + 1);
  const rowCount = board ? board.bull.length + board.bear.length : null;
  // The popup follows the latest board (a new one each minute live, or as a replay steps);
  // a stock that has left the boards keeps the last board it was on.
  const shown = board ? [...filterRows(board.bull, filters), ...filterRows(board.bear, filters)] : [];
  const live = selected && board ? (board[selected.row.side].find((row) => row.symbol === selected.row.symbol) ?? null) : null;
  const popup = selected ? (live && board ? { row: live, board } : selected) : null;
  const place = popup ? shown.findIndex((row) => row.symbol === popup.row.symbol && row.side === popup.row.side) : -1;
  const step = (delta: 1 | -1) => {
    if (!board || !shown.length) return;
    const next = shown[(Math.max(place, delta === 1 ? -1 : 0) + delta + shown.length) % shown.length];
    setSelected({ row: next, board });
  };

  return (
    <section className="tx-scr tx-flow" aria-label="Intraday Flow">
      <PanelHeader
        title="Flow"
        tabs={<Tabs id={TABS_ID} label="Flow views" items={VIEWS.map((value) => ({ value, label: value, count: value === "Board" ? rowCount : null }))} value={page} onChange={setPage} />}
        actions={
          <>
            <Segmented
              label="Instrument"
              size="sm"
              options={[
                { value: "cash", label: "Cash" },
                { value: "futures", label: "Futures" },
              ]}
              value={instrument}
              onChange={(value: FlowInstrument) => {
                setFlowInstrument(value);
                setSelected(null);
              }}
            />
            {historicalDay ? (
              <Pill tone="accent" icon={<Glyph.clock size={12} />}>
                Time Machine · {historicalDay}
              </Pill>
            ) : replayDay ? (
              <Button size="sm" icon={<Glyph.live size={14} />} onClick={() => changeDay("")}>
                Return to live
              </Button>
            ) : (
              <Button size="sm" icon={<Glyph.replay size={14} />} onClick={() => changeDay(today())}>
                Replay
              </Button>
            )}
          </>
        }
      />
      {replayDay && (
        <div className="flow-replay tx-toolbar" role="group" aria-label="Replay controls">
          <input
            className="tx-input flow-replay-day"
            aria-label="Replay day"
            type="date"
            min={oldestReplayDay()}
            max={today()}
            value={replayDay}
            disabled={!!historicalDay}
            onChange={(e) => {
              if (e.target.value) changeDay(e.target.value);
            }}
          />
          <div className="flow-transport">
            <IconButton
              label="Previous"
              size="sm"
              icon={<Glyph.stepBack size={14} />}
              disabled={index <= 0}
              onClick={() => {
                setPlay(false);
                setAt(minutes[index - 1]);
              }}
            />
            <IconButton label={play ? "Pause" : "Play"} variant="secondary" icon={play ? <Glyph.pause size={14} /> : <Glyph.play size={14} />} disabled={!next && !play} onClick={() => setPlay(!play)} />
            <IconButton
              label="Next"
              size="sm"
              icon={<Glyph.stepForward size={14} />}
              disabled={!next}
              onClick={() => {
                setPlay(false);
                setAt(next!);
              }}
            />
          </div>
          {minutes.length > 0 && (
            <div className="flow-scrub">
              <span>{istTime(minutes[0])}</span>
              <input
                aria-label="Replay minute"
                type="range"
                value={Math.max(index, 0)}
                min={0}
                max={minutes.length - 1}
                onChange={(e) => {
                  setAt(minutes[Number(e.target.value)]);
                  setPlay(false);
                }}
              />
              <span>{istTime(minutes[minutes.length - 1])}</span>
            </div>
          )}
          <Select label="Replay speed" shortLabel="Speed" size="sm" options={SPEEDS.map((value) => ({ value, label: `${value}×` }))} value={speed} onChange={setSpeed} />
        </div>
      )}
      <TabPanel tabsId={TABS_ID} value={page} className="flow-scroll">
        {page === "Evidence" ? (
          replayDay ? (
            <EmptyState
              icon={<Glyph.chart size={22} />}
              title="Evidence is live only"
              action={
                historicalDay ? undefined : (
                  <Button variant="primary" icon={<Glyph.live size={14} />} onClick={() => changeDay("")}>
                    Return to live
                  </Button>
                )
              }
            >
              Forward evidence is available in the live view.
            </EmptyState>
          ) : (
            <FlowEvidence instrument={instrument} />
          )
        ) : board ? (
          <div className="flow-body tx-stack">
            <FlowStrip board={board} live={!replayDay} closed={data?.status === "closed"} nextOpen={data?.status === "closed" ? data.nextOpen : null} source={replay?.source ?? null} />
            {replay?.source === "rebuilt" && <Callout kind="info">{replay.note ?? "Rebuilt from 5-minute bars."}</Callout>}
            <FlowRankings
              board={board}
              previous={previous}
              filters={filters}
              onFilters={setFilters}
              onSelect={(row) => {
                setSelected({ row, board });
                setPlay(false);
              }}
            />
          </div>
        ) : error || data?.status === "error" ? (
          <EmptyState kind="error" title="Couldn’t load the board" onRetry={refresh}>
            {error ?? (data?.status === "error" ? data.error : "")}
          </EmptyState>
        ) : data?.status === "unavailable" ? (
          <EmptyState
            title={replayDay ? "No board at this time" : "Board unavailable"}
            action={
              <Button size="sm" icon={<Glyph.refresh size={14} />} onClick={refresh}>
                Refresh
              </Button>
            }
          >
            {data.reason}
          </EmptyState>
        ) : data?.status === "closed" ? (
          <EmptyState
            kind="closed"
            title="Market closed"
            action={
              <Button variant="primary" icon={<Glyph.replay size={14} />} onClick={() => changeDay(lastSessionDay())}>
                Replay last session
              </Button>
            }
            secondary={
              <Button variant="ghost" icon={<Glyph.refresh size={14} />} onClick={refresh}>
                Refresh
              </Button>
            }
          >
            Next board {nextOpenText(data.nextOpen)}
          </EmptyState>
        ) : (
          <EmptyState kind="loading" title={replayDay ? "Loading replay" : "Loading board"}>
            {replayDay ? "A day without a recording is rebuilt: up to a minute." : undefined}
          </EmptyState>
        )}
      </TabPanel>
      {popup && (
        <FlowSetup
          row={popup.row}
          board={popup.board}
          historical={!!replayDay}
          onClose={() => setSelected(null)}
          onStep={shown.length > 1 ? step : undefined}
          position={place >= 0 ? { index: place, total: shown.length } : undefined}
        />
      )}
    </section>
  );
}

const PHASE_TONE: Record<FlowBoard["market"]["phase"], Tone> = { pre: "neutral", opening_range: "warn", prime: "pos", midday: "info", last_hour: "warn", closed: "neutral" };
const FRESH_TONE = { live: "pos", gaps: "warn", stale: "neg" } as const;

/** The board's clock and mode at a glance: session, time, freshness and the research verdict. The market itself is the picture below. */
function FlowStrip({ board, live, closed, nextOpen, source }: { board: FlowBoard; live: boolean; closed: boolean; nextOpen: number | null; source: "recorded" | "rebuilt" | null }) {
  const fresh = freshnessOf(board);
  const phase = PHASES[board.market.phase];
  const position = sessionPosition(board.asOf);
  return (
    <div className="flow-strip">
      <div className="flow-clock">
        {live ? (
          <Pill tone={closed ? "neutral" : PHASE_TONE[board.market.phase]} dot title={phase.title}>
            {closed ? "Closed" : phase.label}
          </Pill>
        ) : (
          <Pill tone="accent" icon={<Glyph.replay size={12} />}>
            Replay
          </Pill>
        )}
        <strong className="flow-when">
          {dayText(board.day)} · {istTime(board.asOf)} IST
        </strong>
        {live && !closed ? (
          <Pill tone={FRESH_TONE[fresh.level]} title={fresh.title}>
            {fresh.label}
          </Pill>
        ) : (
          <span className="flow-source">{source === "rebuilt" ? "Rebuilt from 5-minute bars" : live ? `Last session's board · next ${nextOpenText(nextOpen)}` : "Recorded board"}</span>
        )}
        <span className="flow-session" role="img" aria-label={`Session ${Math.round(position * 100)}% through`} title="09:15 – 15:30 IST">
          <span style={{ width: `${position * 100}%` }} />
        </span>
      </div>
      {board.mode === "watch" && (
        <span className="flow-mode">
          <Pill tone="warn">Unproven</Pill>
          <InfoTip label="Why the board is unproven">
            Watch list · No proven edge. The research gate has not passed for engine v{board.engineVersion}, so the top rows are logged as setups, not picks. See Evidence.
          </InfoTip>
        </span>
      )}
    </div>
  );
}
