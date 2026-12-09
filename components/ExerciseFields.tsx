"use client";
import {
  type Exercise,
  type Kind,
  kinds,
  labels,
  needsItems,
  needsOptions,
  choices,
  slots,
} from "../lib/exercises";
import { classroom } from "../lib/classroom";
import type { Language } from "../lib/types";

export function ExerciseEditor({
  qs,
  lang,
  change,
}: {
  qs: Exercise[];
  lang: Language;
  change: (value: Exercise[]) => void;
}) {
  const t = classroom[lang];
  function update(i: number, patch: Partial<Exercise>) {
    change(qs.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  }
  return (
    <details className="exercise-editor">
      <summary>
        {t.manual} ({qs.length})
      </summary>
      {qs.map((q, i) => (
        <fieldset key={i}>
          <legend>{i + 1}</legend>
          <label>
            {t.format}
            <select
              value={q.kind}
              onChange={(e) =>
                update(i, {
                  kind: e.target.value as Kind,
                  items: undefined,
                  options: undefined,
                })
              }
            >
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {labels[lang][k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t.prompt}
            <textarea
              value={q.prompt}
              maxLength={3000}
              onChange={(e) => update(i, { prompt: e.target.value })}
            />
          </label>
          {(["items", "options"] as const)
            .filter((k) =>
              k === "items" ? needsItems(q.kind) : needsOptions(q.kind),
            )
            .map((k) => (
              <label key={k}>
                {t[k]}
                <textarea
                  value={q[k]?.join("\n") ?? ""}
                  onChange={(e) =>
                    update(i, { [k]: e.target.value.split("\n") })
                  }
                />
              </label>
            ))}
          <button
            type="button"
            onClick={() => change(qs.filter((_, j) => i !== j))}
          >
            {t.remove}
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        disabled={qs.length >= 24}
        onClick={() => change([...qs, { kind: "open", prompt: "" }])}
      >
        {t.add}
      </button>
    </details>
  );
}
export function ExerciseFields({
  q,
  lang,
  index,
  answer = [],
  change,
}: {
  q: Exercise;
  lang: Language;
  index: number;
  answer?: string[];
  change?: (a: string[]) => void;
}) {
  const t = classroom[lang],
    opts = choices(q, lang);
  function slotValue(i: number, v: string) {
    const next = slots(q).map((_, j) => (i === j ? v : (answer[j] ?? "")));
    change?.(next);
  }
  return (
    <fieldset className="exercise">
      <legend>
        {index + 1}. {q.prompt}
      </legend>
      {["single", "multiple", "boolean"].includes(q.kind)
        ? opts.map((v, i) => (
            <label className="answer-choice" key={i}>
              {change ? (
                <input
                  type={q.kind === "multiple" ? "checkbox" : "radio"}
                  name={"exercise-" + index}
                  checked={answer.includes(v)}
                  onChange={() =>
                    change(
                      q.kind === "multiple"
                        ? answer.includes(v)
                          ? answer.filter((s) => s !== v)
                          : [...answer, v]
                        : [v],
                    )
                  }
                />
              ) : (
                <span aria-hidden="true">□</span>
              )}
              {q.kind !== "boolean" && <b>{String.fromCharCode(65 + i)}.</b>}{" "}
              {v}
            </label>
          ))
        : slots(q).map((label, i) => (
            <label key={i} className="answer-slot">
              {label || t.answer}
              {change ? (
                ["match", "classify", "order"].includes(q.kind) ? (
                  <select
                    value={answer[i] ?? ""}
                    onChange={(e) => slotValue(i, e.target.value)}
                  >
                    <option value="">{t.choose}</option>
                    {opts.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                ) : ["open", "custom"].includes(q.kind) ? (
                  <textarea
                    maxLength={4000}
                    value={answer[i] ?? ""}
                    onChange={(e) => slotValue(i, e.target.value)}
                  />
                ) : (
                  <input
                    inputMode={q.kind === "number" ? "decimal" : "text"}
                    maxLength={4000}
                    value={answer[i] ?? ""}
                    onChange={(e) => slotValue(i, e.target.value)}
                  />
                )
              ) : (
                <span className="write-line" />
              )}
            </label>
          ))}
      {!change && ["match", "classify", "order"].includes(q.kind) && (
        <p>{opts.join(" · ")}</p>
      )}
    </fieldset>
  );
}
