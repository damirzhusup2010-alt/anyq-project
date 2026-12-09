"use client";
import { useState } from "react";
import type { Card, Language } from "../lib/types";
import { tasksFor, validAnswers } from "../lib/exercises";
import { classroom, sheetRequest } from "../lib/classroom";
import { ExerciseFields } from "./ExerciseFields";

export function StudentAnswers({
  card,
  lang,
  id,
  review,
}: {
  card: Card;
  lang: Language;
  id?: string;
  review: boolean;
}) {
  const qs = tasksFor(card),
    t = classroom[lang];
  const [answers, setAnswers] = useState<string[][]>(() => qs.map(() => []));
  const [receipt] = useState(() => crypto.randomUUID());
  const [status, setStatus] = useState<
    "idle" | "busy" | "sent" | "error" | "complete"
  >("idle");
  async function submit() {
    if (!validAnswers(qs, answers, card.lang)) {
      setStatus("complete");
      return;
    }
    setStatus("busy");
    try {
      await sheetRequest({ op: "submit", id, receipt, answers });
      setStatus("sent");
    } catch {
      setStatus("error");
    }
  }
  return (
    <section>
      <h2>{t.work}</h2>
      <fieldset disabled={status === "busy" || status === "sent"}>
        {qs.map((q, i) => (
          <ExerciseFields
            key={i}
            q={q}
            index={i}
            lang={card.lang}
            answer={answers[i]}
            change={(a) => {
              setAnswers((old) => old.map((v, j) => (i === j ? a : v)));
              setStatus("idle");
            }}
          />
        ))}
        {review && (
          <button type="button" onClick={submit}>
            {status === "busy" ? t.busy : t.send}
          </button>
        )}
      </fieldset>
      <p role="status">
        {status === "sent"
          ? t.sent + " " + receipt.slice(0, 8)
          : status === "error"
            ? t.error
            : status === "complete"
              ? t.complete
              : ""}
      </p>
    </section>
  );
}
