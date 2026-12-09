import type { Card } from "./types";

export function worksheetReading(card: Card, sheet: string) {
  return [
    card.title || sheet,
    card.learningGoal,
    card.adaptedText,
    card.adaptedTable?.title,
    ...(card.adaptedTable?.headers ?? []),
    ...(card.adaptedTable?.rows.map((row) => row.join(", ")) ?? []),
    card.visualSupport?.description,
    ...(card.visualSupport?.keyPoints ?? []),
    ...card.steps.flatMap((s) => [s.text, s.hint]),
    ...(card.exercises ?? []).flatMap(q=>[q.prompt,...(q.items??[]),...(q.options??[])]),
    ...card.glossary.map((g) => g.term + ". " + g.meaning),
    card.example,
    card.template,
    ...card.descriptors.map((d) => d.text + " " + d.points),
  ].filter((s): s is string => !!s);
}
