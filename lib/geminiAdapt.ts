import { z } from "zod";
import { setTimeout as delay } from "node:timers/promises";
import { validExercise, type Kind } from "./exercises.ts";
import { worksheetSchema } from "./types.ts";

type Code =
  | "configuration"
  | "invalid_input"
  | "quota"
  | "upstream"
  | "timeout"
  | "unread"
  | "invalid_output"
  | "blocked";
export class AdaptFailure extends Error {
  readonly code: Code;
  readonly status: number;
  readonly retry: "never" | "model" | "temporary";
  readonly wait: number;
  readonly upstreamStatus?: number;
  constructor(
    code: Code,
    status: number,
    retry: AdaptFailure["retry"] = "never",
    wait = 0,
    upstreamStatus?: number,
  ) {
    super(code);
    this.code = code;
    this.status = status;
    this.retry = retry;
    this.wait = wait;
    this.upstreamStatus = upstreamStatus;
  }
}

// Gemini accepts a subset of JSON Schema. Keep structural constraints here and validate all constraints again after generation.
const schema = JSON.parse(
  JSON.stringify(z.toJSONSchema(worksheetSchema), (key, value) =>
    [
      "$schema",
      "minLength",
      "maxLength",
      "minimum",
      "maximum",
      "minItems",
      "maxItems",
      "additionalProperties",
    ].includes(key)
      ? undefined
      : value,
  ),
);

function httpFailure(
  status: number,
  details: {
    error?: {
      details?: {
        reason?: string;
        retryDelay?: string;
        violations?: { quotaId?: string }[];
      }[];
      message?: string;
    };
  },
  retryAfter: string | null,
) {
  const reasons = details.error?.details ?? [];
  if (
    [401, 403].includes(status) ||
    reasons.some((d) => d.reason?.startsWith("API_KEY")) ||
    /API key not valid/i.test(details.error?.message ?? "")
  )
    return new AdaptFailure("configuration", 503, "never", 0, status);
  if (status === 404)
    return new AdaptFailure("configuration", 503, "model", 0, status);
  if (status === 429) {
    const seconds =
      Number(retryAfter || 0) ||
      parseFloat(reasons.find((d) => d.retryDelay)?.retryDelay ?? "0");
    const daily = reasons.some((d) =>
      d.violations?.some((v) => /perday/i.test(v.quotaId ?? "")),
    );
    return new AdaptFailure(
      "quota",
      429,
      daily || seconds > 5 ? "model" : "temporary",
      Math.max(0, seconds * 1000) || 0,
      status,
    );
  }
  if (status === 408 || status === 504)
    return new AdaptFailure("timeout", 504, "temporary", 0, status);
  if (status >= 500)
    return new AdaptFailure("upstream", 503, "temporary", 0, status);
  return new AdaptFailure(
    status === 400 ? "invalid_input" : "configuration",
    status === 400 ? 400 : 503,
    "never",
    0,
    status,
  );
}

type Parts = (
  { text: string } | { inlineData: { mimeType: string; data: string } }
)[];
export async function generateWorksheet(
  key: string,
  system: string,
  parts: Parts,
  kind: "pdf" | "image" | "text",
  requestId: string,
  signal: AbortSignal,
  material: {
    text: string;
    grade?: number;
    subject?: string;
    exerciseKind?: Kind;
  },
) {
  const { text: source, grade, subject, exerciseKind } = material;
  const primary = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  const backup =
    process.env.GEMINI_FALLBACK_MODEL?.trim() ||
    (primary === "gemini-3.8-flash"
      ? "gemini-3.5-flash-lite"
      : "gemini-3.8-flash");
  const pending = [primary, primary, backup, primary];
  const deadline = Date.now() + 128000;
  const outputSchema = structuredClone(schema);
  outputSchema.required.push("lang", "exercises");
  if (kind !== "text") {
    outputSchema.properties.unreadable = { type: "boolean" };
    outputSchema.required.push("sourceText", "unreadable");
  }
  if (exerciseKind)
    outputSchema.properties.exercises.items.properties.kind.enum = [
      exerciseKind,
    ];
  const payload = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts }],
    generationConfig: {
      responseMimeType: "application/json",
      responseJsonSchema: outputSchema,
      thinkingConfig: { thinkingLevel: "LOW" },
    },
  });
  let attempts = 0;
  while (pending.length) {
    signal.throwIfAborted();
    const model = pending.shift()!,
      started = Date.now();
    const remaining = deadline - started;
    if (remaining < 1500) throw new AdaptFailure("timeout", 504);
    const timeout = AbortSignal.timeout(
      Math.min(
        remaining,
        model === backup ? 28000 : kind === "text" ? 30000 : 40000,
      ),
    );
    attempts++;
    try {
      const res = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" +
          encodeURIComponent(model) +
          ":generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": key,
          },
          body: payload,
          cache: "no-store",
          signal: AbortSignal.any([signal, timeout]),
        },
      );
      if (!res.ok)
        throw httpFailure(
          res.status,
          await res.json().catch(() => ({})),
          res.headers.get("retry-after"),
        );
      const data = await res.json();
      const candidate = data.candidates?.[0];
      if (
        data.promptFeedback?.blockReason ||
        ["SAFETY", "PROHIBITED_CONTENT", "RECITATION", "BLOCKLIST"].includes(
          candidate?.finishReason,
        )
      )
        throw new AdaptFailure("blocked", 422);
      const json = candidate?.content?.parts
        ?.filter((p: { thought?: boolean }) => !p.thought)
        .map((p: { text?: string }) => p.text ?? "")
        .join("");
      let parsed: unknown;
      try {
        parsed = JSON.parse(json, (name, value) =>
          typeof value === "string" &&
          !value.trim() &&
          ["hint", "workedExample", "template", "subject"].includes(name)
            ? undefined
            : value,
        );
      } catch {
        throw new AdaptFailure("invalid_output", 502, "model");
      }
      if (
        kind !== "text" &&
        parsed &&
        typeof parsed === "object" &&
        "unreadable" in parsed
      ) {
        if (parsed.unreadable === true) throw new AdaptFailure("unread", 422);
        delete parsed.unreadable;
      }
      const checked = worksheetSchema.safeParse(parsed);
      if (
        !checked.success ||
        !checked.data.exercises?.length ||
        checked.data.exercises.some(
          (q) => !validExercise(q) || (exerciseKind && q.kind !== exerciseKind),
        )
      ) {
        const field = checked.success
          ? "exercises"
          : String(checked.error.issues[0]?.path[0] ?? "root");
        console.warn(
          JSON.stringify({
            event: "adapt_validation",
            requestId,
            field: field in schema.properties ? field : "root",
          }),
        );
        throw new AdaptFailure("invalid_output", 502, "temporary");
      }
      if (kind !== "text" && !checked.data.sourceText?.trim())
        throw new AdaptFailure("unread", 422);
      // Numbered instructions and page numbers are layout, while quantities in the material must survive adaptation.
      const original = (
        kind === "text"
          ? source
          : [source, checked.data.sourceText].filter(Boolean).join("\n")
      ).replace(/^\s*\d+[.)]\s+|^\s*\d+\s*$/gm, "");
      const quantities = (value: string) =>
        value
          .replace(/(\d)[\u00a0\u202f](?=\d{3}\b)/gu, "$1")
          .replace(/(\d),(?=\d)/g, "$1.")
          .match(/\d+(?:\.\d+)?/g) ?? [];
      const printed = new Set(
        quantities(
          JSON.stringify([
            grade,
            subject,
            checked.data.title,
            checked.data.adaptedText,
            checked.data.steps,
            checked.data.exercises,
            checked.data.adaptedTable,
            checked.data.visualSupport,
            checked.data.sorDescriptors,
            checked.data.learningGoal,
          ]),
        ),
      );
      if (quantities(original).some((n) => !printed.has(n))) {
        console.warn(
          JSON.stringify({
            event: "adapt_validation",
            requestId,
            field: "source_numbers",
          }),
        );
        throw new AdaptFailure("invalid_output", 502, "temporary");
      }
      console.info(
        JSON.stringify({
          event: "adapt",
          requestId,
          kind,
          model,
          attempt: attempts,
          status: 200,
          ms: Date.now() - started,
        }),
      );
      return { worksheet: checked.data, model, attempts };
    } catch (err) {
      if (signal.aborted) throw err;
      const failure =
        err instanceof AdaptFailure
          ? err
          : timeout.aborted ||
              (err instanceof Error && err.name === "TimeoutError")
            ? new AdaptFailure("timeout", 504, "temporary")
            : new AdaptFailure("upstream", 503, "temporary");
      console.warn(
        JSON.stringify({
          event: "adapt",
          requestId,
          kind,
          model,
          attempt: attempts,
          code: failure.code,
          status: failure.status,
          upstreamStatus: failure.upstreamStatus,
          ms: Date.now() - started,
        }),
      );
      if (failure.retry === "never") throw failure;
      if (failure.retry === "model") {
        for (let i = pending.length - 1; i >= 0; i--)
          if (pending[i] === model) pending.splice(i, 1);
      } else if (
        failure.code === "timeout" &&
        pending[0] === model &&
        pending.length > 1
      )
        pending.shift();
      if (!pending.length) throw failure;
      const backoff =
        Math.min(3500, 800 * 2 ** (attempts - 1)) + Math.random() * 400;
      const pause =
        pending[0] === model ? Math.max(failure.wait, backoff) : backoff;
      if (pause >= deadline - Date.now()) throw failure;
      await delay(pause, undefined, { signal });
    }
  }
  throw new AdaptFailure("upstream", 503);
}
