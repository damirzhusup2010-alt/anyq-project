"use client";
import { useEffect, useState } from "react";
import type { Card } from "../../lib/types";
import { classroom, sheetRequest } from "../../lib/classroom";
import { tasksFor, slots } from "../../lib/exercises";
import { useLanguage } from "../../components/Navbar";

type Row = { receipt: string; time: string; answers: string[][] };
export default function Review() {
  const { lang } = useLanguage(),
    t = classroom[lang];
  const [data, setData] = useState<{
    card: Card;
    rows: Row[];
    cursor?: string;
  } | null>(null);
  const [busy, setBusy] = useState(true),
    [error, setError] = useState(false);
  async function refresh(cursor?: string) {
    const [id, secret] = location.hash.slice(1).split(".");
    setBusy(true);
    setError(false);
    try {
      const page = await sheetRequest({ op: "review", id, secret, cursor });
      setData((old) => ({
        ...page,
        rows: cursor ? [...(old?.rows ?? []), ...page.rows] : page.rows,
      }));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <main className="wrap review-page">
      <h1>{t.inbox}</h1>
      {data && <h2>{data.card.title || t.untitled}</h2>}
      <button disabled={busy} onClick={() => refresh()}>
        {busy ? t.busy : t.refresh}
      </button>
      <p role="status">
        {error ? t.error : data && !data.rows.length ? t.empty : ""}
      </p>
      {data?.rows.map((r) => (
        <section key={r.receipt}>
          <h2>
            {t.anonymous} {r.receipt.slice(0, 8)}
          </h2>
          <time>{new Date(r.time).toLocaleString(lang)}</time>
          {tasksFor(data.card).map((q, i) => (
            <div key={i}>
              <h3>
                {i + 1}. {q.prompt}
              </h3>
              {r.answers[i]?.map((v, j) => (
                <p key={j}>
                  {slots(q)[j] && <strong>{slots(q)[j]} · </strong>}
                  {v}
                </p>
              ))}
            </div>
          ))}
        </section>
      ))}
      {data?.cursor && (
        <button disabled={busy} onClick={() => refresh(data.cursor)}>
          {t.more}
        </button>
      )}
    </main>
  );
}
