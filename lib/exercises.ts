import { z } from "zod";
import type { Card, Language } from "./types.ts";

export const kinds = [
  "open",
  "short",
  "number",
  "single",
  "multiple",
  "boolean",
  "gap",
  "match",
  "order",
  "classify",
  "table",
  "custom",
] as const;
export type Kind = (typeof kinds)[number];
export const exerciseSchema = z.object({
  kind: z.enum(kinds),
  prompt: z.string().trim().min(1).max(3000),
  items: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
  options: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
});
export type Exercise = z.infer<typeof exerciseSchema>;
export const labels = {
  ru: {
    open: "Развёрнутый ответ",
    short: "Краткий ответ",
    number: "Числовой ответ",
    single: "Один вариант",
    multiple: "Несколько вариантов",
    boolean: "Верно или неверно",
    gap: "Заполнить пропуски",
    match: "Соответствие",
    order: "Последовательность",
    classify: "Распределение по группам",
    table: "Заполнение таблицы",
    custom: "Свой формат",
  },
  kk: {
    open: "Толық жауап",
    short: "Қысқа жауап",
    number: "Санмен жауап",
    single: "Бір нұсқа",
    multiple: "Бірнеше нұсқа",
    boolean: "Ақиқат немесе жалған",
    gap: "Бос орынды толтыру",
    match: "Сәйкестендіру",
    order: "Ретін анықтау",
    classify: "Топтарға бөлу",
    table: "Кестені толтыру",
    custom: "Өз форматыңыз",
  },
};
export const needsItems = (k: Kind) =>
  ["gap", "match", "classify", "table"].includes(k);
export const needsOptions = (k: Kind) =>
  ["single", "multiple", "match", "order", "classify", "table"].includes(k);
export function validExercise(q: Exercise) {
  return (
    exerciseSchema.safeParse(q).success &&
    (!needsItems(q.kind) || !!q.items?.length) &&
    (!needsOptions(q.kind) ||
      (q.options?.length ?? 0) >= (q.kind === "table" ? 1 : 2)) &&
    new Set(q.options).size === (q.options?.length ?? 0)
  );
}
export function choices(q: Exercise, lang: Language) {
  return q.kind === "boolean"
    ? lang === "kk"
      ? ["Ақиқат", "Жалған"]
      : ["Верно", "Неверно"]
    : (q.options ?? []);
}
export function slots(q: Exercise): string[] {
  if (q.kind === "table")
    return (q.items ?? []).flatMap((row) =>
      (q.options ?? []).map((col) => row + " · " + col),
    );
  if (needsItems(q.kind)) return q.items ?? [];
  if (q.kind === "order") return (q.options ?? []).map((_, i) => String(i + 1));
  return [""];
}
export function tasksFor(card: Card): Exercise[] {
  return card.exercises?.length
    ? card.exercises
    : [
        {
          kind: "open",
          prompt:
            card.lang === "kk"
              ? "Тапсырмаға жауабыңды жаз."
              : "Запиши ответ на задание.",
        },
      ];
}
export function validAnswers(
  qs: Exercise[],
  answers: string[][],
  lang: Language,
) {
  return (
    answers.length === qs.length &&
    qs.every((q, i) => {
      const a = answers[i],
        opts = choices(q, lang);
      if (!a.length || a.some((s) => !s.trim())) return false;
      if (q.kind === "multiple")
        return new Set(a).size === a.length && a.every((v) => opts.includes(v));
      if (a.length !== slots(q).length) return false;
      if (q.kind === "number")
        return /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:\s*\/\s*\d+)?$/.test(
          a[0].trim(),
        );
      if (["single", "boolean", "match", "classify", "order"].includes(q.kind))
        return (
          a.every((v) => opts.includes(v)) &&
          (q.kind !== "order" || new Set(a).size === a.length)
        );
      return true;
    })
  );
}
