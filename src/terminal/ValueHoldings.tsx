"use client";

import { Fragment, useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "@/client/api";
import { refreshHoldings, useHoldings } from "@/client/holdings";
import { fetchQuotes, type Quote } from "@/client/marketData";
import { useAsOfKey, useTimeMachine } from "@/client/timeMachine";
import { compareWithModel, sectorWeights, summarizeHoldings, type HoldingRow } from "@/core/portfolio/holdings";
import type { ValueRow, ValueScreen } from "@/core/value/types";
import { Button, DataTable, Disclosure, EmptyState, Glyph, IconButton, InfoTip, Section, Stat, StatRow, cx, toneOf } from "./kit";
import { Icons } from "./icons";
import { useLivePrices } from "./LivePrice";
import { openOnChartPage } from "./navigation";
import { SymbolLogo } from "./SymbolLogo";
import { usePrefs } from "./uiPrefs";
import { onRowKey, type OpenStock } from "./ValueTable";
import { inr, pct, price } from "./valueModel";

// Portfolio › Holdings (#191): the stocks you own, valued at today's prices, with
// the P&L, the day's move, sector weights and how they line up with the model
// portfolio (the Plan tab's risk profile). Tracking only: nothing here places an
// order. Holdings: /api/portfolio; the maths: src/core/portfolio/holdings.ts.

const signedInr = (value: number) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${inr(Math.abs(value))}`;
const signedPct = (value: number | null) => (value === null ? "—" : `${value > 0 ? "+" : ""}${value.toFixed(2)}%`);

/** Today's quotes for the symbols (Time Machine aware), with live ticks on top on a live day. */
function usePrices(symbols: string[]): (symbol: string) => { price: number; prevClose: number | null } | null {
  const key = [...new Set(symbols)].sort().join(",");
  const asOf = useAsOfKey();
  const pastDay = useTimeMachine((state) => state.asOf !== null);
  const [quotes, setQuotes] = useState<{ key: string; bySymbol: Map<string, Quote> }>({ key: "", bySymbol: new Map() });
  useEffect(() => {
    if (!key) return;
    let live = true;
    const load = () => fetchQuotes(key.split(",")).then((list) => live && setQuotes({ key: `${key}|${asOf}`, bySymbol: new Map(list.map((quote) => [quote.symbol, quote])) }));
    void load();
    // A past day's closes don't move; today's previous close and price are refreshed each minute.
    const timer = pastDay ? null : setInterval(load, 60_000);
    return () => {
      live = false;
      if (timer) clearInterval(timer);
    };
  }, [key, asOf, pastDay]);
  const ticks = useLivePrices(pastDay ? [] : symbols);
  const bySymbol = quotes.bySymbol;
  return (symbol) => {
    const quote = bySymbol.get(symbol);
    const tick = ticks[symbol];
    const current = tick ?? quote?.ltp;
    return current ? { price: current, prevClose: quote?.prevClose ?? null } : null;
  };
}

export function ValueHoldings({ screen, rows, onOpen, selected }: { screen: ValueScreen | null; rows: Map<string, ValueRow>; onOpen: OpenStock; selected: string | null }) {
  const { data, loading } = useHoldings();
  const holdings = useMemo(() => (data?.status === "ready" ? data.holdings : []), [data]);
  const priceOf = usePrices(holdings.map((holding) => holding.symbol));
  const summary = summarizeHoldings(holdings, priceOf);

  if (data?.status === "error")
    return (
      <EmptyState kind="error" title="Couldn't load your holdings" onRetry={refreshHoldings}>
        {data.error}
      </EmptyState>
    );
  if (!data && loading) return <EmptyState kind="loading" title="Loading your holdings" compact />;

  return (
    <div className="tx-val-page tx-hold" data-testid="holdings">
      <Section
        title="Your holdings"
        info="What you own, valued at today's prices. Tracking only: Tradex places no orders. Buying more of a stock you hold adds to its position at the average price."
        meta={holdings.length ? `${holdings.length} stock${holdings.length === 1 ? "" : "s"}` : undefined}
      >
        <AddHolding symbols={screen ? [...rows.keys()] : []} />
        {holdings.length > 0 && (
          <StatRow label="Totals" className="tx-hold-totals">
            <Stat label="Current value" value={inr(summary.value)} size="lg" sub={summary.unpriced ? `${summary.unpriced} without a price, at cost` : undefined} />
            <Stat label="Invested" value={inr(summary.invested)} />
            <Stat label="Total P&L" value={signedInr(summary.pnl)} tone={toneOf(summary.pnl)} change={summary.pnlPct} changeText={signedPct(summary.pnlPct)} />
            <Stat label="Today" value={signedInr(summary.dayChange)} tone={toneOf(summary.dayChange)} change={summary.dayPct} changeText={signedPct(summary.dayPct)} />
          </StatRow>
        )}
      </Section>

      {holdings.length === 0 ? (
        <EmptyState title="No holdings yet">Add what you own to see its value, the P&amp;L and how it lines up with the model portfolio.</EmptyState>
      ) : (
        <>
          <Section title="Positions" variant="plain">
            <DataTable caption="Your holdings" className="tx-val-tablewrap">
              <thead>
                <tr>
                  <th className="is-left">Stock</th>
                  <th className="is-num">Qty</th>
                  <th className="is-num is-p2">Avg price</th>
                  <th className="is-num is-p2">Price</th>
                  <th className="is-num">Value</th>
                  <th className="is-num">P&amp;L</th>
                  <th className="is-num is-p3">Today</th>
                  <th className="is-num is-p3">Weight</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {summary.rows.map((row) => (
                  <HoldingLine key={row.id} row={row} known={rows.has(row.symbol)} selected={selected === row.symbol} onOpen={onOpen} />
                ))}
              </tbody>
            </DataTable>
          </Section>
          <div className="tx-val-two">
            <Sectors rows={summary.rows} />
            <AgainstModel rows={summary.rows} screen={screen} onOpen={onOpen} known={rows} />
          </div>
        </>
      )}
    </div>
  );
}

function AddHolding({ symbols }: { symbols: string[] }) {
  const [symbol, setSymbol] = useState("");
  const [quantity, setQuantity] = useState("");
  const [avg, setAvg] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const qty = Number(quantity);
  const cost = Number(avg.replace(/,/g, ""));
  const ready = symbol.trim() !== "" && Number.isInteger(qty) && qty > 0 && cost > 0;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.createHolding({ symbol: symbol.trim().toUpperCase(), quantity: qty, avgBuyPrice: cost });
      setSymbol("");
      setQuantity("");
      setAvg("");
      refreshHoldings();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn't add the holding.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="tx-hold-add" onSubmit={submit} aria-label="Add a holding">
      <label className="tx-val-field">
        <span>Stock</span>
        <input className="tx-input" value={symbol} onChange={(event) => setSymbol(event.target.value.toUpperCase())} list={symbols.length ? "tx-hold-symbols" : undefined} placeholder="Symbol" maxLength={40} autoComplete="off" spellCheck={false} />
      </label>
      {symbols.length > 0 && (
        <datalist id="tx-hold-symbols">
          {symbols.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
      )}
      <label className="tx-val-field">
        <span>Quantity</span>
        <input className="tx-input tx-input-num" inputMode="numeric" value={quantity} onChange={(event) => setQuantity(event.target.value.replace(/[^\d]/g, ""))} placeholder="Shares" />
      </label>
      <label className="tx-val-field">
        <span>Average price (₹)</span>
        <input className="tx-input tx-input-num" inputMode="decimal" value={avg} onChange={(event) => setAvg(event.target.value.replace(/[^\d.,]/g, ""))} placeholder="Per share" />
      </label>
      <Button type="submit" variant="primary" icon={<Icons.plus size={14} />} busy={busy} disabled={!ready}>
        Add
      </Button>
      {error && (
        <p className="tx-hold-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function HoldingLine({ row, known, selected, onOpen }: { row: HoldingRow; known: boolean; selected: boolean; onOpen: OpenStock }) {
  const [editing, setEditing] = useState(false);
  const [quantity, setQuantity] = useState(String(row.quantity));
  const [avg, setAvg] = useState(String(row.avgBuyPrice));
  const [error, setError] = useState<string | null>(null);
  const act = async (run: () => Promise<unknown>) => {
    setError(null);
    try {
      await run();
      setEditing(false);
      refreshHoldings();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn't save.");
    }
  };
  const save = () => void act(() => api.updateHolding(row.id, { quantity: Number(quantity), avgBuyPrice: Number(avg.replace(/,/g, "")) }));
  const open = () => known && onOpen(row.symbol);

  return (
    <tr
      data-symbol={row.symbol}
      data-testid="holding-row"
      tabIndex={known ? 0 : undefined}
      className={cx(selected && "is-active", known && "is-openable")}
      aria-selected={known ? selected : undefined}
      onClick={editing ? undefined : open}
      onKeyDown={(event) => !editing && known && event.target === event.currentTarget && onRowKey(event, row.symbol, onOpen, selected)}
    >
      <td className="is-left">
        <span className="tx-hold-stock">
          <SymbolLogo symbol={row.symbol} />
          <span className="tx-val-name" title={row.notes ?? row.name}>
            <b>{row.symbol}</b>
            <span>{row.name}</span>
          </span>
        </span>
      </td>
      {editing ? (
        <>
          <td className="is-num">
            <input className="tx-input tx-input-num tx-hold-edit" aria-label={`${row.symbol} quantity`} inputMode="numeric" value={quantity} onChange={(event) => setQuantity(event.target.value.replace(/[^\d]/g, ""))} />
          </td>
          <td className="is-num is-p2">
            <input
              className="tx-input tx-input-num tx-hold-edit"
              aria-label={`${row.symbol} average price`}
              inputMode="decimal"
              value={avg}
              onChange={(event) => setAvg(event.target.value.replace(/[^\d.,]/g, ""))}
              onKeyDown={(event) => event.key === "Enter" && save()}
            />
          </td>
        </>
      ) : (
        <>
          <td className="is-num">{row.quantity.toLocaleString("en-IN")}</td>
          <td className="is-num is-p2">{price(row.avgBuyPrice)}</td>
        </>
      )}
      <td className="is-num is-p2">{row.price === null ? <span className="tx-dim">—</span> : price(row.price)}</td>
      <td className="is-num">{inr(row.value ?? row.invested)}</td>
      <td className={cx("is-num", `tone-${toneOf(row.pnl)}`)}>
        {row.pnl === null ? (
          <span className="tx-dim">—</span>
        ) : (
          <>
            {signedInr(row.pnl)}
            <small>{signedPct(row.pnlPct)}</small>
          </>
        )}
      </td>
      <td className={cx("is-num is-p3", `tone-${toneOf(row.dayPct)}`)}>{signedPct(row.dayPct)}</td>
      <td className="is-num is-p3">{pct(row.weight, 1)}</td>
      <td className="tx-hold-actions" onClick={(event) => event.stopPropagation()}>
        {editing ? (
          <>
            <IconButton size="sm" variant="ghost" label={`Save ${row.symbol}`} icon={<Icons.check size={14} />} onClick={save} />
            <IconButton size="sm" variant="ghost" label="Cancel" icon={<Glyph.close size={14} />} onClick={() => (setEditing(false), setError(null))} />
          </>
        ) : (
          <>
            <IconButton size="sm" variant="ghost" label={`Open ${row.symbol} on the chart`} icon={<Glyph.chart size={14} />} onClick={() => openOnChartPage(row.symbol, { interval: "1d" })} />
            <IconButton
              size="sm"
              variant="ghost"
              label={`Edit ${row.symbol}`}
              icon={<Icons.gear size={14} />}
              onClick={() => {
                setQuantity(String(row.quantity));
                setAvg(String(row.avgBuyPrice));
                setEditing(true);
              }}
            />
            <IconButton
              size="sm"
              variant="ghost"
              label={`Remove ${row.symbol}`}
              icon={<Icons.trash size={14} />}
              onClick={() => {
                if (window.confirm(`Remove ${row.symbol} from your holdings?`)) void act(() => api.deleteHolding(row.id));
              }}
            />
          </>
        )}
        {error && (
          <span className="tx-hold-error" role="alert">
            {error}
          </span>
        )}
      </td>
    </tr>
  );
}

function Sectors({ rows }: { rows: HoldingRow[] }) {
  const sectors = sectorWeights(rows);
  const max = Math.max(...sectors.map((sector) => sector.weight), 0.0001);
  return (
    <Section title="Sector exposure">
      <div className="tx-val-hbars">
        {sectors.map((sector) => (
          <Fragment key={sector.sector}>
            <span className="tx-val-hbar-name" title={sector.sector}>
              {sector.sector}
            </span>
            <span className="tx-val-hbar-track" title={`${sector.sector}: ${pct(sector.weight, 1)}`}>
              <b style={{ width: `${(sector.weight / max) * 100}%` }} />
            </span>
            <span className="tx-val-hbar-value">{pct(sector.weight, 1)}</span>
          </Fragment>
        ))}
      </div>
    </Section>
  );
}

function AgainstModel({ rows, screen, onOpen, known }: { rows: HoldingRow[]; screen: ValueScreen | null; onOpen: OpenStock; known: Map<string, ValueRow> }) {
  const profileId = usePrefs((prefs) => prefs.valueProfile);
  const profile = screen?.profiles.find((p) => p.id === profileId) ?? screen?.profiles.find((p) => p.id === "balanced") ?? screen?.profiles[0];
  if (!profile)
    return (
      <Section title="Against the model portfolio">
        <p className="tx-dim">The comparison needs the value screen, which isn&apos;t ready.</p>
      </Section>
    );
  const comparison = compareWithModel(rows, profile.holdings);
  const chip = (symbol: string, weight: number) => (
    <li key={symbol}>
      <button type="button" className="tx-hold-chip" onClick={() => known.has(symbol) && onOpen(symbol)} disabled={!known.has(symbol)} title={known.get(symbol)?.name}>
        <b>{symbol}</b> {pct(weight, 1)}
      </button>
    </li>
  );
  return (
    <Section
      title="Against the model portfolio"
      meta={profile.label}
      info="Overlap adds up, stock by stock, the smaller of your weight and the model's: 100% when you hold the model's stocks in its sizes. The profile is the one picked on the Plan tab."
    >
      <StatRow>
        <Stat label="Overlap" value={pct(comparison.overlap)} />
        <Stat label="Shared" value={String(comparison.shared.length)} sub={`of the model's ${profile.holdings.length}`} />
        <Stat label="Outside the model" value={String(comparison.extra.length)} sub={pct(comparison.extra.reduce((sum, row) => sum + row.yours, 0)) + " of yours"} />
      </StatRow>
      {comparison.missing.length > 0 && (
        <>
          <h4 className="tx-hold-sub">In the model, not held</h4>
          <ul className="tx-hold-chips">{comparison.missing.slice(0, 8).map((row) => chip(row.symbol, row.model))}</ul>
        </>
      )}
      {comparison.extra.length > 0 && (
        <Disclosure summary="Yours, not in the model">
          <ul className="tx-hold-chips">{comparison.extra.map((row) => chip(row.symbol, row.yours))}</ul>
        </Disclosure>
      )}
      <p className="tx-dim tx-hold-note">
        A research model, not advice. <InfoTip label="About the model">The model portfolio is picked by rule from the shortlists (the Plan tab). Being different from it is not a mistake.</InfoTip>
      </p>
    </Section>
  );
}

