"use client";

import { useState } from "react";
import { api } from "@/client/api";
import { openIdeaDialog, refreshIdeas, useIdeas } from "@/client/ideas";
import type { IdeaDto } from "@/contracts/api";
import { formatPrice } from "@/core/format";
import { Button, DataTable, EmptyState, IconButton, InfoTip, Glyph, PanelHeader, Pill, Section, Segmented, cx, toneOf } from "./kit";
import { Icons } from "./icons";
import { SIDE_VIEW, levelsText, moveAt, pctText, recordLine, verdictView } from "./ideaModel";
import { chartedIdea } from "./ideaPrefill";
import { updateActiveCell } from "./store";
import "./ideas.css";

// Trade › Ideas: the idea notebook. Ideas you saved (from here, the chart's
// trade bar or ⌘K) with how each played out (src/core/ideas/score.ts), and your
// record per tag. Tracking only: nothing here places or logs a trade.

type Shown = "open" | "archived";

export function IdeasPanel() {
  const { data, loading } = useIdeas();
  const [picked, setPicked] = useState<Shown>("open");
  const ready = data?.status === "ready" ? data : null;
  const archivedCount = ready?.ideas.filter((idea) => idea.archived).length ?? 0;
  // The switch only shows while something is archived: with nothing left there, back to the list.
  const shown: Shown = archivedCount ? picked : "open";
  const ideas = ready?.ideas.filter((idea) => idea.archived === (shown === "archived")) ?? [];
  const record = ready ? recordLine(ready.stats) : null;
  const tagRows = ready?.stats.filter((row) => row.tag !== "All" && row.decided > 0) ?? [];

  const newIdea = <Button variant="primary" size="sm" icon={<Icons.plus size={14} />} onClick={() => openIdeaDialog(chartedIdea("manual"))}>New idea</Button>;

  return (
    <section className="tx-ideas" aria-label="Ideas">
      <PanelHeader
        title="Ideas"
        subtitle={record ?? "Track what you expect; BhaavScope scores it"}
        actions={
          <>
            {archivedCount > 0 && <Segmented size="sm" label="Show" options={[{ value: "open", label: "Tracking" }, { value: "archived", label: `Archived ${archivedCount}` }]} value={shown} onChange={setPicked} />}
            {newIdea}
          </>
        }
      />
      {data?.status === "error" ? (
        <EmptyState kind="error" title="Couldn't load your ideas" onRetry={refreshIdeas}>
          {data.error}
        </EmptyState>
      ) : !ready && loading ? (
        <EmptyState kind="loading" title="Loading your ideas" compact />
      ) : !ideas.length ? (
        <EmptyState title={shown === "archived" ? "Nothing archived" : "No ideas yet"} action={shown === "open" ? newIdea : undefined}>
          {shown === "open" ? "Save what you think a stock will do; see if you were right." : null}
        </EmptyState>
      ) : (
        <div className="tx-ideas-body">
          {ready?.note && <p className="tx-ideas-note">{ready.note}</p>}
          <DataTable caption="Your ideas" dense>
            <thead>
              <tr>
                <th>Stock</th>
                <th>Idea</th>
                <th className="is-num">Saved at</th>
                <th className="is-num">Now</th>
                <th className="is-num">5 sessions</th>
                <th className="is-num">20 sessions</th>
                <th>Levels</th>
                <th>
                  Verdict <InfoTip label="How ideas are scored">Moves are from the price when you saved the idea, signed by its direction (a down idea gains when price falls). A session counts once all of it came after the save. With a stop or target, the one reached first decides; without, the move after 20 sessions does (±1 % is flat).</InfoTip>
                </th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {ideas.map((idea) => (
                <IdeaRow key={idea.id} idea={idea} />
              ))}
            </tbody>
          </DataTable>
          {tagRows.length > 0 && (
            <Section title="Your record by tag" variant="plain" level={3}>
              <DataTable caption="Record by tag" dense>
                <thead>
                  <tr>
                    <th>Tag</th>
                    <th className="is-num">Ideas</th>
                    <th className="is-num">Right</th>
                    <th className="is-num">Avg 5 sessions</th>
                    <th className="is-num">Avg 20 sessions</th>
                  </tr>
                </thead>
                <tbody>
                  {tagRows.map((row) => (
                    <tr key={row.tag || "untagged"}>
                      <td>{row.tag || "untagged"}</td>
                      <td className="is-num">{row.ideas}</td>
                      <td className="is-num">{row.hitRate === null ? "—" : `${row.right}/${row.decided} · ${Math.round(row.hitRate)} %`}</td>
                      <td className={cx("is-num", `tone-${toneOf(row.avg5)}`)}>{pctText(row.avg5)}</td>
                      <td className={cx("is-num", `tone-${toneOf(row.avg20)}`)}>{pctText(row.avg20)}</td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </Section>
          )}
        </div>
      )}
    </section>
  );
}

function IdeaRow({ idea }: { idea: IdeaDto }) {
  const side = SIDE_VIEW[idea.side];
  const verdict = verdictView(idea.score);
  const five = moveAt(idea.score, 5);
  const twenty = moveAt(idea.score, 20);
  const levels = levelsText(idea);
  const saved = new Date(idea.createdAt);
  const act = async (run: () => Promise<unknown>) => {
    await run().catch(() => null);
    refreshIdeas();
  };
  return (
    <tr className={cx("tx-idea", idea.archived && "is-archived")} data-testid="idea-row">
      <td>
        <button type="button" className="tx-idea-symbol" onClick={() => updateActiveCell({ symbol: idea.symbol })} title={`Open ${idea.symbol} on the chart`}>
          <span className={`tone-${side.tone}`} aria-label={side.label}>
            {side.glyph}
          </span>{" "}
          {idea.symbol}
        </button>
      </td>
      <td className="tx-idea-thesis" title={idea.thesis}>
        {idea.thesis}
        {idea.tag && <Pill className="tx-idea-tag">{idea.tag}</Pill>}
      </td>
      <td className="is-num" title={saved.toLocaleString("en-IN")}>
        {formatPrice(idea.refPrice)}
        <small>{saved.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</small>
      </td>
      <td className={cx("is-num", `tone-${toneOf(idea.score?.nowPct)}`)} title={idea.score ? `${idea.score.sessions} session${idea.score.sessions === 1 ? "" : "s"} since you saved it` : undefined}>
        {pctText(idea.score?.nowPct)}
      </td>
      <td className={cx("is-num", `tone-${toneOf(five.value)}`)} title={five.title}>
        {five.text}
      </td>
      <td className={cx("is-num", `tone-${toneOf(twenty.value)}`)} title={twenty.title}>
        {twenty.text}
      </td>
      <td title={[idea.entry && `Entry ${formatPrice(idea.entry)}`, idea.stop && `Stop ${formatPrice(idea.stop)}`, idea.target && `Target ${formatPrice(idea.target)}`].filter(Boolean).join(" · ") || undefined}>{levels}</td>
      <td>
        <Pill tone={verdict.tone} title={verdict.title}>
          {verdict.label}
        </Pill>
      </td>
      <td className="tx-idea-actions">
        <IconButton size="sm" variant="ghost" label={idea.archived ? "Track again" : "Archive (kept in your record)"} icon={idea.archived ? <Icons.undo size={14} /> : <Icons.check size={14} />} onClick={() => void act(() => api.updateIdea(idea.id, { archived: !idea.archived }))} />
        <IconButton
          size="sm"
          variant="ghost"
          label="Delete (leaves your record)"
          icon={<Glyph.close size={14} />}
          onClick={() => {
            if (window.confirm(`Delete the ${idea.symbol} idea? It leaves your record.`)) void act(() => api.deleteIdea(idea.id));
          }}
        />
      </td>
    </tr>
  );
}
