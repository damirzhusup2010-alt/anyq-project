import { needsItems, needsOptions, type Kind } from "./exercises.ts";
import { worksheetSchema } from "./types.ts";
import type { z } from "zod";
type Worksheet = z.infer<typeof worksheetSchema>;

// Accept absent optional fields even when a model spells them as null or an empty value.
// Required fields and exercise semantics are still checked by the normal validators.
export function normalizeWorksheet(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const data = { ...raw } as Record<string, unknown>;
  for (const key of Object.keys(data)) {
    if (
      !Object.hasOwn(worksheetSchema.shape, key) ||
      (worksheetSchema.shape[
        key as keyof typeof worksheetSchema.shape
      ].isOptional() &&
        (data[key] === null || data[key] === ""))
    )
      delete data[key];
  }
  if (Array.isArray(data.exercises))
    data.exercises = data.exercises.map((q) => {
      if (!q || typeof q !== "object") return q;
      const clean = { ...q };
      for (const key of ["items", "options"] as const) {
        if (clean[key] === null || clean[key] === "") delete clean[key];
        if (
          Array.isArray(clean[key]) &&
          !(key === "items"
            ? needsItems(clean.kind as Kind)
            : needsOptions(clean.kind as Kind))
        ) {
          if (
            clean[key].every(
              (x: unknown) =>
                x === null || (typeof x === "string" && !x.trim()),
            )
          )
            delete clean[key];
        }
      }
      return clean;
    });
  return data;
}

const quantityTokens = (text: string) =>
  text
    .replace(/(\d)[\u00a0\u202f](?=\d{3}\b)/gu, "$1")
    .replace(/(\d),(?=\d)/g, "$1.")
    .match(/\d+(?:\.\d+)?/g) ?? [];
export function retainSourceGivens(sheet: Worksheet, source: string) {
  // Only count student-visible material. A number in a metadata field cannot supply a missing measurement.
  const printed = new Set(
    quantityTokens(
      JSON.stringify([
        sheet.title,
        sheet.adaptedText,
        sheet.learningGoal,
        sheet.steps,
        sheet.exercises,
        sheet.adaptedTable,
        sheet.visualSupport,
        sheet.sorDescriptors,
        sheet.workedExample,
        sheet.glossary,
        sheet.template,
      ]),
    ),
  );
  const missing = (text: string) =>
    quantityTokens(
      text
        .replace(
          /\d{1,2}\s*[-–]?\s*(?:сынып|класс)(?!\p{L})|(?:класс|сынып)\s*[:№]?\s*\d{1,2}(?!\d)/giu,
          "",
        )
        .replace(/^\s*\d+[.)]\s+/gm, ""),
    ).some((n) => !printed.has(n));
  if (!missing(source)) return 0;
  const segmenter = new Intl.Segmenter(sheet.lang === "kk" ? "kk" : "ru", {
    granularity: "sentence",
  });
  const snippets = new Set<string>();
  // Keep the exact original sentence (or table row), including units and operation signs.
  for (const line of source.split(/\r?\n/)) {
    const sentences = line.includes("\t")
      ? [line]
      : Array.from(segmenter.segment(line), (s) => s.segment);
    for (const sentence of sentences)
      if (missing(sentence)) snippets.add(sentence.trim());
  }
  if (snippets.size)
    sheet.adaptedText +=
      "\n\n" +
      (sheet.lang === "kk" ? "Берілген мәліметтер" : "Данные из условия") +
      "\n" +
      [...snippets].join("\n");
  return snippets.size;
}
