import LZString from "lz-string";
import { z } from "zod";
import {
  tableSchema,
  visualSchema,
  audioPath,
  actionSchema,
  profileSchema,
  levelSchema,
  languageSchema,
  type Card,
} from "./types.ts";

const actions = actionSchema.options;
const step = z.union([
  z.tuple([
    z
      .number()
      .int()
      .min(0)
      .max(actions.length - 1),
    z.string(),
  ]),
  z.tuple([
    z
      .number()
      .int()
      .min(0)
      .max(actions.length - 1),
    z.string(),
    z.string(),
  ]),
]);
const packed = z.object({
  c: z.number().int().min(1).max(11).optional(),
  j: z.string().max(100).optional(),
  u: tableSchema.optional(),
  v: visualSchema.optional(),
  m: audioPath.optional(),
  t: z.string().optional(),
  s: z.array(step).min(1),
  g: z.array(z.tuple([z.string(), z.string()])).optional(),
  b: profileSchema,
  l: languageSchema,
  n: levelSchema.optional(),
  a: z.string().optional(),
  o: z.string().optional(),
  e: z.string().optional(),
  r: z.string().optional(),
  d: z.array(z.tuple([z.string(), z.number()])).optional(),
});
export function encodeWorksheetToUrl(card: Card): string {
  return LZString.compressToEncodedURIComponent(
    JSON.stringify({
      c: card.grade,
      j: card.subject,
      u: card.adaptedTable,
      v: card.visualSupport,
      m: card.demoAudioUrl,
      t: card.title,
      s: card.steps.map((s) =>
        s.hint
          ? [actions.indexOf(s.action), s.text, s.hint]
          : [actions.indexOf(s.action), s.text],
      ),
      g: card.glossary.length
        ? card.glossary.map((g) => [g.term, g.meaning])
        : undefined,
      b: card.profile,
      l: card.lang,
      n: card.level === 2 ? 2 : undefined,
      a: card.adaptedText,
      o: card.learningGoal,
      e: card.example || undefined,
      r: card.template || undefined,
      d: card.descriptors.length
        ? card.descriptors.map((d) => [d.text, d.points])
        : undefined,
    }),
  );
}
export function decodeWorksheetFromUrl(encoded: string | null): Card | null {
  if (!encoded || !/^[a-z0-9+$ -]+$/i.test(encoded)) return null;
  try {
    const json = LZString.decompressFromEncodedURIComponent(encoded);
    const w = packed.parse(JSON.parse(json));
    return {
      grade: w.c,
      subject: w.j,
      adaptedTable: w.u,
      visualSupport: w.v,
      demoAudioUrl: w.m,
      title: w.t,
      steps: w.s.map(([i, text, hint]) => ({ action: actions[i], text, hint })),
      glossary: (w.g ?? []).map(([term, meaning]) => ({ term, meaning })),
      profile: w.b,
      lang: w.l,
      level: w.n ?? 1,
      adaptedText: w.a,
      learningGoal: w.o,
      example: w.e ?? "",
      template: w.r ?? "",
      descriptors: (w.d ?? []).map(([text, points]) => ({ text, points })),
    };
  } catch {
    return null;
  }
}
// Fragments stay in the browser and are omitted from HTTP access logs.
export function worksheetHref(card: Card, origin: string) {
  const encoded = encodeWorksheetToUrl(card);
  const url = new URL("/view", origin);
  url.hash = encoded;
  return url.href;
}
