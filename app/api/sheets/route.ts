import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { get, put, list } from "@vercel/blob";
import { z } from "zod";
import {
  actionSchema,
  profileSchema,
  levelSchema,
  languageSchema,
  tableSchema,
  visualSchema,
} from "../../../lib/types";
import {
  exerciseSchema,
  validExercise,
  validAnswers,
  tasksFor,
} from "../../../lib/exercises";

const text = z.string().max(80000);
const cardSchema = z
  .object({
    grade: z.number().int().min(1).max(11).optional(),
    subject: z.string().max(100).optional(),
    title: text.optional(),
    adaptedText: text.optional(),
    learningGoal: text.optional(),
    lang: languageSchema,
    profile: profileSchema,
    level: levelSchema,
    steps: z
      .array(z.object({ action: actionSchema, text, hint: text.optional() }))
      .max(200),
    glossary: z.array(z.object({ term: text, meaning: text })).max(150),
    descriptors: z.array(z.object({ text, points: z.number() })).max(100),
    example: text,
    template: text,
    adaptedTable: tableSchema.optional(),
    visualSupport: visualSchema.optional(),
    exercises: z.array(exerciseSchema.refine(validExercise)).max(24).optional(),
  })
  .refine((card) => card.steps.length > 0 || !!card.exercises?.length);
const id = z.string().regex(/^[A-Za-z0-9_-]{22}$/);
const responseBody = z
  .array(z.array(z.string().max(4000)).max(400))
  .min(1)
  .max(24);
const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("publish"), card: cardSchema, review: z.boolean() }),
  z.object({ op: z.literal("read"), id }),
  z.object({
    op: z.literal("submit"),
    id,
    receipt: z.uuid(),
    answers: responseBody,
  }),
  z.object({
    op: z.literal("review"),
    id,
    secret: z.string().regex(/^[A-Za-z0-9_-]{32}$/),
    cursor: z.string().max(1024).optional(),
  }),
]);
type RecordData = {
  card: z.infer<typeof cardSchema>;
  teacherHash: string | null;
};
const digest = (value: string) => createHash("sha256").update(value).digest();
const reply = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const options = {
  access: "private",
  addRandomSuffix: false,
  contentType: "application/json",
  ttlDays: 30,
} as const;
async function read<T>(path: string): Promise<T | null> {
  const blob = await get(path, { access: "private", useCache: false });
  return blob?.statusCode === 200 ? new Response(blob.stream).json() : null;
}
export async function POST(req: Request) {
  const stream = req.body?.getReader();
  if (!stream) return reply({ error: "invalid" }, 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await stream.read();
    if (done) break;
    size += value.length;
    if (size > 240000) {
      await stream.cancel();
      return reply({ error: "too_large" }, 413);
    }
    chunks.push(value);
  }
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return reply({ error: "invalid" }, 400);
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) return reply({ error: "invalid" }, 400);
  const p = parsed.data;
  try {
    if (p.op === "publish") {
      const id = randomBytes(16).toString("base64url");
      const secret = p.review ? randomBytes(24).toString("base64url") : null;
      await put(
        "worksheets/" + id + ".json",
        JSON.stringify({
          card: p.card,
          teacherHash: secret ? digest(secret).toString("hex") : null,
        }),
        options,
      );
      return reply({ id, secret }, 201);
    }
    const sheet = await read<RecordData>("worksheets/" + p.id + ".json");
    if (!sheet) return reply({ error: "missing" }, 404);
    if (p.op === "read")
      return reply({ card: sheet.card, review: !!sheet.teacherHash });
    if (!sheet.teacherHash) return reply({ error: "disabled" }, 403);
    const prefix = "answers/" + p.id + "/";
    if (p.op === "submit") {
      if (!validAnswers(tasksFor(sheet.card), p.answers, sheet.card.lang))
        return reply({ error: "incomplete" }, 400);
      const path = prefix + p.receipt + ".json";
      const record = {
        receipt: p.receipt,
        time: new Date().toISOString(),
        answers: p.answers,
      };
      try {
        await put(path, JSON.stringify(record), {
          ...options,
          allowOverwrite: false,
        });
      } catch (err) {
        const previous = await read<typeof record>(path);
        if (!previous) throw err;
        if (JSON.stringify(previous.answers) !== JSON.stringify(p.answers))
          return reply({ error: "conflict" }, 409);
      }
      return reply({ receipt: p.receipt }, 201);
    }
    if (
      !timingSafeEqual(digest(p.secret), Buffer.from(sheet.teacherHash, "hex"))
    )
      return reply({ error: "denied" }, 403);
    const page = await list({ prefix, limit: 25, cursor: p.cursor });
    const rows = await Promise.all(page.blobs.map((b) => read(b.pathname)));
    return reply({
      card: sheet.card,
      rows: rows.filter(Boolean),
      cursor: page.hasMore ? page.cursor : null,
    });
  } catch {
    return reply({ error: "storage" }, 503);
  }
}
