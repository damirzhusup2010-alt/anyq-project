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
// Move excess payload into the fragment to stay below web-server request-line limits.
export function worksheetHref(card: Card, origin: string) {
  const encoded = encodeWorksheetToUrl(card);
  const url = new URL("/view", origin);
  url.searchParams.set("d", encoded.slice(0, 2500));
  if (encoded.length > 2500) url.hash = encoded.slice(2500);
  return url.href;
}
