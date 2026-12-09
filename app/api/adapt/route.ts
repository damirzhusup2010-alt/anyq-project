import { adaptPrompt } from "../../../lib/adaptPrompt.ts";
import { reserveInference } from "../../../lib/aiBudget.ts";
import { randomUUID } from "node:crypto";
import { AdaptFailure, generateWorksheet } from "../../../lib/geminiAdapt.ts";
import { detectLanguage } from "../../../lib/analyzer.ts";
import { adaptRequestSchema, type AdaptResult } from "../../../lib/types.ts";

export const maxDuration = 105;
export async function POST(request: Request) {
  const requestId = randomUUID();
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Anyq-Request-Id": requestId,
  };
  if (Number(request.headers.get("content-length")) > 4000000)
    return Response.json(
      { error: "tooLarge", requestId },
      { status: 413, headers },
    );
  const parsed = adaptRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return Response.json(
      { error: "invalid_input", requestId },
      { status: 400, headers },
    );
  const {
    text,
    image,
    pdf,
    pages,
    barrier,
    supportLevel,
    isSor,
    gradeGroup,
    grade,
    subject,
    uiLang,
    exerciseKind,
  } = parsed.data;
  const budgetStart = Date.now();
  const limited = await reserveInference(request, "adapt", requestId);
  if (limited) return limited;
  const budgetMs = Date.now() - budgetStart;
  const aiStart = Date.now();
  const key = process.env.GEMINI_API_KEY?.trim() ?? "";
  const attachment = pdf || image || pages?.[0];
  const system = adaptPrompt;
  const parts = [
    {
      text: JSON.stringify({
        text,
        barrier,
        supportLevel,
        isSor,
        gradeGroup,
        grade,
        subject,
        uiLang,
        exerciseKind,
      }),
    },
    ...(pages
      ? pages.map((data) => ({ inlineData: { mimeType: "image/jpeg", data } }))
      : attachment
        ? [
            {
              inlineData: {
                mimeType: pdf ? "application/pdf" : "image/jpeg",
                data: attachment,
              },
            },
          ]
        : []),
  ];
  try {
    const {
      worksheet: w,
      model,
      attempts,
      provider,
    } = await generateWorksheet(
      key,
      system,
      parts,
      pdf || pages ? "pdf" : image ? "image" : "text",
      requestId,
      request.signal,
      { text, grade, subject, exerciseKind, isSor },
    );
    const original = [text, attachment ? w.sourceText : ""]
      .filter(Boolean)
      .join("\n");
    const result: AdaptResult = {
      mode: "ai",
      sourceText: original,
      card: {
        lang: w.lang ?? detectLanguage(original),
        profile: barrier,
        level: supportLevel,
        grade,
        subject,
        title: w.title,
        learningGoal: w.learningGoal,
        adaptedText: w.adaptedText,
        adaptedTable: w.adaptedTable,
        visualSupport: w.visualSupport,
        exercises: w.exercises,
        steps: w.steps.map(({ icon, ...s }) => ({ ...s, action: icon })),
        glossary: w.glossary.map((g) => ({
          term: g.term,
          meaning: g.simpleExplanation,
        })),
        example: w.workedExample ?? "",
        template: w.template ?? "",
        descriptors: isSor
          ? (w.sorDescriptors ?? []).map((d) => ({
              text: d.criterion,
              points: d.points,
            }))
          : [],
      },
    };
    return Response.json(result, {
      headers: {
        ...headers,
        "Server-Timing":
          "budget;dur=" + budgetMs + ", ai;dur=" + (Date.now() - aiStart),
        "X-Anyq-Model": model,
        "X-Anyq-Provider": provider,
        "X-Anyq-Attempts": String(attempts),
      },
    });
  } catch (err) {
    const failure =
      err instanceof AdaptFailure
        ? err
        : new AdaptFailure(
            request.signal.aborted ? "timeout" : "upstream",
            request.signal.aborted ? 408 : 503,
          );
    return Response.json(
      { error: failure.code, requestId },
      { status: failure.status, headers },
    );
  }
}
