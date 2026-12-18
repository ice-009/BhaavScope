// Your holdings (Portfolio › Holdings, #191): what you own, what it is worth at
// today's prices, and how it lines up with the model portfolio. Tracking only:
// nothing here places an order. Pure functions; the page and the API use them.

export interface Holding {
  id: string;
  symbol: string;
  name: string;
  sector: string;
  quantity: number;
  avgBuyPrice: number;
  notes: string | null;
}

/** Today's price and the previous close, when the market data has them. */
export interface HoldingPrice {
  price: number;
  prevClose: number | null;
}

export interface HoldingRow extends Holding {
  invested: number;
  /** null without a price (the row is then counted at cost in the totals). */
  price: number | null;
  value: number | null;
  pnl: number | null;
  pnlPct: number | null;
  dayChange: number | null;
  dayPct: number | null;
  /** Share of the portfolio's value (at cost while unpriced). */
  weight: number;
}

export interface HoldingsSummary {
  rows: HoldingRow[];
  invested: number;
  /** Priced rows at their price, the rest at cost. */
  value: number;
  pnl: number;
  pnlPct: number | null;
  dayChange: number;
  dayPct: number | null;
  /** Rows with no price, counted at cost. */
  unpriced: number;
}

const ratio = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : null);

/** Every holding valued at today's prices, with totals; largest position first. */
export function summarizeHoldings(holdings: readonly Holding[], priceOf: (symbol: string) => HoldingPrice | null): HoldingsSummary {
  const priced = holdings.map((holding) => {
    const quote = priceOf(holding.symbol);
    const invested = holding.quantity * holding.avgBuyPrice;
    const price = quote && Number.isFinite(quote.price) && quote.price > 0 ? quote.price : null;
    const value = price === null ? null : holding.quantity * price;
    const prevClose = price !== null && quote?.prevClose && quote.prevClose > 0 ? quote.prevClose : null;
    const dayChange = prevClose === null ? null : holding.quantity * (price! - prevClose);
    return {
      ...holding,
      invested,
      price,
      value,
      pnl: value === null ? null : value - invested,
      pnlPct: value === null ? null : ratio(value - invested, invested),
      dayChange,
      dayPct: prevClose === null ? null : ratio(price! - prevClose, prevClose),
      weight: 0,
    };
  });
  const invested = priced.reduce((sum, row) => sum + row.invested, 0);
  const value = priced.reduce((sum, row) => sum + (row.value ?? row.invested), 0);
  const pnl = priced.reduce((sum, row) => sum + (row.pnl ?? 0), 0);
  const dayChange = priced.reduce((sum, row) => sum + (row.dayChange ?? 0), 0);
  // The day's % is against yesterday's value of the rows that have a previous close.
  const dayBase = priced.reduce((sum, row) => sum + (row.dayChange === null ? 0 : (row.value ?? 0) - row.dayChange), 0);
  const rows = priced
    .map((row) => ({ ...row, weight: value > 0 ? (row.value ?? row.invested) / value : 0 }))
    .sort((a, b) => b.weight - a.weight || a.symbol.localeCompare(b.symbol));
  return {
    rows,
    invested,
    value,
    pnl,
    pnlPct: ratio(pnl, priced.reduce((sum, row) => sum + (row.value === null ? 0 : row.invested), 0)),
    dayChange,
    dayPct: ratio(dayChange, dayBase),
    unpriced: priced.filter((row) => row.price === null).length,
  };
}

/** Value share per sector (blank sectors as "Other"), largest first. */
export function sectorWeights(rows: readonly Pick<HoldingRow, "sector" | "weight">[]): Array<{ sector: string; weight: number }> {
  const bySector = new Map<string, number>();
  for (const row of rows) {
    const sector = row.sector.trim() || "Other";
    bySector.set(sector, (bySector.get(sector) ?? 0) + row.weight);
  }
  return [...bySector].map(([sector, weight]) => ({ sector, weight })).sort((a, b) => b.weight - a.weight || a.sector.localeCompare(b.sector));
}

/** Buying more of a stock you hold: one position, at the weighted average price. */
export function addLot(current: Pick<Holding, "quantity" | "avgBuyPrice">, quantity: number, price: number): Pick<Holding, "quantity" | "avgBuyPrice"> {
  const total = current.quantity + quantity;
  return { quantity: total, avgBuyPrice: (current.quantity * current.avgBuyPrice + quantity * price) / total };
}

export interface ModelComparison {
  /** Σ min(your weight, the model's) per stock: 1 when they hold the same in the same sizes. */
  overlap: number;
  /** In both, by the model's weight. */
  shared: Array<{ symbol: string; yours: number; model: number }>;
  /** The model's holdings you don't own, by weight. */
  missing: Array<{ symbol: string; model: number }>;
  /** Yours that the model doesn't hold, by weight. */
  extra: Array<{ symbol: string; yours: number }>;
}

/** Your weights against the model portfolio's (both as fractions of 1). */
export function compareWithModel(yours: readonly { symbol: string; weight: number }[], model: readonly { symbol: string; weight: number }[]): ModelComparison {
  const mine = new Map<string, number>();
  for (const row of yours) mine.set(row.symbol, (mine.get(row.symbol) ?? 0) + row.weight);
  const theirs = new Map(model.map((row) => [row.symbol, row.weight]));
  const byWeight = <T extends { symbol: string }>(weight: (row: T) => number) => (a: T, b: T) => weight(b) - weight(a) || a.symbol.localeCompare(b.symbol);
  const shared = [...theirs]
    .filter(([symbol]) => mine.has(symbol))
    .map(([symbol, weight]) => ({ symbol, yours: mine.get(symbol)!, model: weight }))
    .sort(byWeight((row) => row.model));
  return {
    overlap: shared.reduce((sum, row) => sum + Math.min(row.yours, row.model), 0),
    shared,
    missing: [...theirs]
      .filter(([symbol]) => !mine.has(symbol))
      .map(([symbol, weight]) => ({ symbol, model: weight }))
      .sort(byWeight((row) => row.model)),
    extra: [...mine]
      .filter(([symbol]) => !theirs.has(symbol))
      .map(([symbol, weight]) => ({ symbol, yours: weight }))
      .sort(byWeight((row) => row.yours)),
  };
}
