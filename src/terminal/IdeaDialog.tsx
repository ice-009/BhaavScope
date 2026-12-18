"use client";

import { useState, type FormEvent } from "react";
import { api } from "@/client/api";
import { closeIdeaDialog, refreshIdeas, useIdeaDialog, useIdeas, type IdeaPrefill } from "@/client/ideas";
import type { IdeaSide } from "@/core/ideas/score";
import { formatPrice } from "@/core/format";
import { Button, Field, Segmented } from "./kit";
import { Modal } from "./ui";
import { knownTags } from "./ideaModel";
import { notifyLayout } from "./LayoutsMenu";
import "./ideas.css";

// "Save idea" (the idea notebook): which way you think a stock goes, why, and
// optional levels. Opened from Trade › Ideas, the chart's trade bar and ⌘K
// (openIdeaDialog); mounted once by the terminal (IdeaDialogHost).

export function IdeaDialogHost() {
  const prefill = useIdeaDialog();
  // A new key per opening: the form starts from its prefill each time.
  return prefill ? <IdeaDialog key={`${prefill.symbol}:${prefill.source}:${prefill.price}`} prefill={prefill} /> : null;
}

const SIDES = [
  { value: "up" as const, label: "↑ Up", title: "You think it goes up" },
  { value: "down" as const, label: "↓ Down", title: "You think it goes down" },
  { value: "watch" as const, label: "◎ Watch", title: "No direction yet: just track it" },
];

const toNumber = (text: string) => {
  const value = Number(text.replace(/,/g, ""));
  return text.trim() && Number.isFinite(value) && value > 0 ? value : null;
};
const priceText = (value: number | null | undefined) => (value ? String(value) : "");

function IdeaDialog({ prefill }: { prefill: IdeaPrefill }) {
  const { data } = useIdeas();
  const tags = data?.status === "ready" ? knownTags(data.ideas) : [];
  const [symbol, setSymbol] = useState(prefill.symbol);
  const [side, setSide] = useState<IdeaSide>(prefill.side ?? "up");
  const [thesis, setThesis] = useState("");
  const [tag, setTag] = useState("");
  const [entry, setEntry] = useState(priceText(prefill.entry));
  const [stop, setStop] = useState(priceText(prefill.stop));
  const [target, setTarget] = useState(priceText(prefill.target));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const price = toNumber(entry) ?? prefill.price;

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!thesis.trim() || !symbol.trim() || busy) return;
    if (!price) {
      setError("No price for this stock yet: type an entry.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.createIdea({ symbol: symbol.trim().toUpperCase(), side, thesis, tag, refPrice: price, entry: toNumber(entry), stop: side === "watch" ? null : toNumber(stop), target: side === "watch" ? null : toNumber(target), source: prefill.source });
      refreshIdeas();
      notifyLayout(`Idea saved: ${symbol.trim().toUpperCase()}`);
      closeIdeaDialog();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn't save the idea.");
      setBusy(false);
    }
  };

  return (
    <Modal title="Save idea" onClose={closeIdeaDialog} width={420}>
      <form onSubmit={(event) => void submit(event)} className="tx-idea-form">
        <div className="tx-modal-body tx-idea-fields">
          <div className="tx-idea-row">
            <Field label="Stock">
              <input className="tx-input" value={symbol} onChange={(event) => setSymbol(event.target.value.toUpperCase())} maxLength={40} autoComplete="off" spellCheck={false} />
            </Field>
            <Segmented label="Which way" options={SIDES} value={side} onChange={setSide} />
          </div>
          <Field label="The idea" hint="One line: what you expect and why.">
            <textarea autoFocus className="tx-input" value={thesis} maxLength={500} rows={2} placeholder="e.g. Base breakout on volume; sector turning up" onChange={(event) => setThesis(event.target.value)} />
          </Field>
          <Field label="Tag" hint="Groups your record, e.g. breakout, earnings.">
            <input className="tx-input" value={tag} maxLength={24} list="tx-idea-tags" placeholder="optional" onChange={(event) => setTag(event.target.value)} />
          </Field>
          <datalist id="tx-idea-tags">
            {tags.map((known) => (
              <option key={known} value={known} />
            ))}
          </datalist>
          <div className="tx-idea-row tx-idea-levels">
            <Field label="Entry">
              <input className="tx-input" inputMode="decimal" value={entry} placeholder={prefill.price ? formatPrice(prefill.price) : "price"} onChange={(event) => setEntry(event.target.value)} />
            </Field>
            {side !== "watch" && (
              <>
                <Field label="Stop">
                  <input className="tx-input" inputMode="decimal" value={stop} placeholder="optional" onChange={(event) => setStop(event.target.value)} />
                </Field>
                <Field label="Target">
                  <input className="tx-input" inputMode="decimal" value={target} placeholder="optional" onChange={(event) => setTarget(event.target.value)} />
                </Field>
              </>
            )}
          </div>
          <p className="tx-idea-note">Tracked, not traded: BhaavScope scores it from the next sessions&rsquo; prices.</p>
          {error && (
            <p className="tx-idea-error" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="tx-modal-foot">
          <span style={{ flex: 1 }} />
          <Button onClick={closeIdeaDialog}>Cancel</Button>
          <Button type="submit" variant="primary" busy={busy} disabled={!thesis.trim() || !symbol.trim()}>
            Save idea
          </Button>
        </div>
      </form>
    </Modal>
  );
}
