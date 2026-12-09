export type Language = "ru" | "kk";
export type Profile = "decoding" | "multistep" | "fatigue" | "low_vision";
export type Action = "read" | "write" | "underline" | "calculate" | "check";
export type Grade = "2-4" | "5-11";
export type Descriptor = { text: string; points: number };
export type Input = {
  text: string;
  profile: Profile;
  level: 1 | 2;
  sor: boolean;
  grade: Grade;
};
export type Step = { text: string; action: Action; hint?: string };
export type Card = {
  exercises?: import("./exercises.ts").Exercise[];
  grade?: number;
  subject?: string;
  adaptedTable?: z.infer<typeof tableSchema>;
  visualSupport?: z.infer<typeof visualSchema>;
  demoAudioUrl?: string;
  title?: string;
  learningGoal?: string;
  adaptedText?: string;
  lang: Language;
  profile: Profile;
  level: 1 | 2;
  steps: Step[];
  glossary: { term: string; meaning: string }[];
  example: string;
  template: string;
  descriptors: Descriptor[];
};

import { z } from "zod";
import { exerciseSchema, kinds } from "./exercises.ts";
export const actionSchema = z.enum([
  "read",
  "write",
  "underline",
  "calculate",
  "check",
]);
export const profileSchema = z.enum([
  "decoding",
  "multistep",
  "fatigue",
  "low_vision",
]);
export const languageSchema = z.enum(["kk", "ru"]);
export const levelSchema = z.union([z.literal(1), z.literal(2)]);
const nonempty = z.string().trim().min(1);
export const tableSchema = z
  .object({
    title: nonempty.optional(),
    headers: z.array(nonempty).min(1),
    rows: z.array(z.array(z.string())).min(1),
  })
  .refine((t) => t.rows.every((row) => row.length === t.headers.length));
export const visualSchema = z.object({
  description: nonempty,
  keyPoints: z.array(nonempty),
});
export const audioPath = z.string().regex(/^\/audio\/[A-Za-z0-9_-]+\.mp3$/);
export const adaptRequestSchema = z
  .strictObject({
    text: z.string().trim().max(80000),
    image: z
      .string()
      .max(3400000)
      .regex(/^\/9j\/[A-Za-z0-9+/]*={0,2}$/)
      .optional(),
    pages: z.array(z.string().max(3400000).regex(/^\/9j\/[A-Za-z0-9+/]*={0,2}$/)).min(1).max(8).optional(),
    pdf: z.string().max(3400000).regex(/^JVBERi0[A-Za-z0-9+/]*={0,2}$/).optional(),
    barrier: profileSchema,
    supportLevel: levelSchema,
    isSor: z.boolean(),
    grade: z.number().int().min(1).max(11).optional(),
    subject: z.string().trim().max(100).optional(),
    gradeGroup: z.enum(["2-4", "5-11"]),
    uiLang: languageSchema,
    exerciseKind: z.enum(kinds).optional(),
  })
  .refine((v) => (!!v.text || !!v.image || !!v.pdf || !!v.pages) && [v.image,v.pdf,v.pages].filter(Boolean).length <= 1 && (v.pages?.reduce((n,p)=>n+p.length,0) ?? 0) <= 3400000);
export const worksheetSchema = z.strictObject({
  lang: languageSchema.optional(),
  template: nonempty.optional(),
  exercises: z.array(exerciseSchema).max(24).optional(),
  sourceText: nonempty.optional(),
  adaptedTable: tableSchema.optional(),
  visualSupport: visualSchema.optional(),
  title: nonempty,
  learningGoal: nonempty,
  adaptedText: nonempty,
  steps: z
    .array(
      z.strictObject({
        icon: actionSchema,
        text: nonempty,
        hint: nonempty.optional(),
      }),
    )
    .min(1),
  glossary: z.array(
    z.strictObject({ term: nonempty, simpleExplanation: nonempty }),
  ),
  workedExample: nonempty.optional(),
  sorDescriptors: z
    .array(
      z.strictObject({
        criterion: nonempty,
        points: z.number().int().nonnegative(),
      }),
    )
    .optional(),
});
export type AdaptResult = {
  mode: "ai";
  card: Card;
  sourceText?: string;
};
