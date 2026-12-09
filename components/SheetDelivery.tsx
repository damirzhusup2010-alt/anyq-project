"use client";
import { useEffect, useState } from "react";
import type { Card, Language } from "../lib/types";
import { validExercise } from "../lib/exercises";
import { classroom, sheetRequest } from "../lib/classroom";

type Saved = { url: string; title: string; until: number };
const historyKey = "anyq-review-links";
function getHistory(): Saved[] {
  try {
    return (
      JSON.parse(localStorage.getItem(historyKey) || "[]") as Saved[]
    ).filter(
      (v) =>
        v.until > Date.now() &&
        /^\/review#[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{32}$/.test(v.url),
    );
  } catch {
    return [];
  }
}
export type Publication = {
  source: Card;
  mode: string;
  url: string;
  reviewUrl?: string;
};
export function SheetDelivery({
  card,
  lang,
  mode,
  setMode,
  published,
  onPublish,
}: {
  card: Card;
  lang: Language;
  mode: string;
  setMode: (v: string) => void;
  published?: Publication;
  onPublish: (v: Publication) => void;
}) {
  const t = classroom[lang];
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [history, setHistory] = useState<Saved[]>([]);
  useEffect(() => setHistory(getHistory()), []);
  async function publish() {
    if (card.exercises?.some((q) => !validExercise(q))) {
      setError(t.invalid);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { id, secret } = await sheetRequest({
        op: "publish",
        card,
        review: mode === "review",
      });
      const url = new URL("/view#s." + id, window.location.origin).href;
      const reviewUrl = secret ? "/review#" + id + "." + secret : undefined;
      if (reviewUrl) {
        const next = [
          {
            url: reviewUrl,
            title: card.title || t.untitled,
            until: Date.now() + 30 * 86400000,
          },
          ...getHistory(),
        ].slice(0, 150);
        setHistory(next);
        try {
          localStorage.setItem(historyKey, JSON.stringify(next));
        } catch {
          /* The teacher link is also shown directly. */
        }
      }
      onPublish({ mode, source: card, url, reviewUrl });
    } catch {
      setError(t.error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="delivery no-print">
      <label>
        {t.output}
        <select
          value={mode}
          onChange={(e) => {
            setMode(e.target.value);
            setError("");
          }}
        >
          <option value="paper">{t.paper}</option>
          <option value="read">{t.read}</option>
          <option value="review">{t.review}</option>
        </select>
      </label>
      {mode !== "paper" && (
        <>
          <p>{t.expires}</p>
          {!published && (
            <button
              type="button"
              disabled={busy || (!card.steps.length && !card.exercises?.length)}
              onClick={publish}
            >
              {busy ? t.busy : t.publish}
            </button>
          )}
        </>
      )}
      {published?.reviewUrl && (
        <p>
          {t.save} ·{" "}
          <a href={published.reviewUrl} target="_blank" rel="noreferrer">
            {t.inbox}
          </a>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {!!history.length && (
        <details>
          <summary>{t.previous}</summary>
          {history.map((h) => (
            <p key={h.url}>
              <a href={h.url} target="_blank" rel="noreferrer">
                {h.title} · {h.url.slice(8, 14)}
              </a>
            </p>
          ))}
        </details>
      )}
    </section>
  );
}
