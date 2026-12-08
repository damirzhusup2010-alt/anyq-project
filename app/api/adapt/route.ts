import { z } from "zod";
import { detectLanguage, fallbackAdapt } from "../../../lib/analyzer.ts";
import {
  adaptRequestSchema,
  worksheetSchema,
  type AdaptResult,
  type Input,
} from "../../../lib/types.ts";

const schema = JSON.stringify(z.toJSONSchema(worksheetSchema));
export async function POST(request: Request) {
  const parsed = adaptRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return Response.json({ error: "invalid_input" }, { status: 400 });
  const { text, image, barrier, supportLevel, isSor, gradeGroup } = parsed.data;
  const input: Input = {
    text,
    profile: barrier,
    level: supportLevel,
    sor: isSor,
    grade: gradeGroup,
  };
  const lang = detectLanguage(text);
  function respond(result: AdaptResult) {
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  }
  const local = () =>
    respond({
      mode: "offline_fallback",
      card: fallbackAdapt(input),
      ...(image ? { photoUnread: true } : {}),
    });
  const key = process.env.GEMINI_API_KEY;
  if (!key?.trim()) return local();

  const system = [
    "Адаптируй школьное задание. Весь ответ пиши на языке исходного текста: " +
      (image ? "распознай язык по оригиналу" : lang) +
      ".",
    "Сохрани учебную цель, уровень класса, все исходные данные и критерии оценивания.",
    "Один шаг — одно конкретное действие. Убери двойные требования. В каждом предложении максимум 12 слов.",
    "При наличии изображения в sourceText верни исходный текст задания и данные таблиц до адаптации. Сохрани Ә, Ғ, Қ, Ң, Ө, Ұ, Ү, Һ, І. Извлеки таблицу в adaptedTable. Для схемы или графика заполни visualSupport. Не придумывай нечитаемые данные.",
    "В adaptedText дай материал для выполнения задания. Инструкции вынеси в steps.",
    "decoding: упрости синтаксис и объясни термины. multistep: составь последовательность отдельных действий.",
    "fatigue: сократи объём и покажи первый шаг. low_vision: убери визуальный шум.",
    "На уровне поддержки 2 дай глоссарий, подсказки к действиям и образец первого шага.",
    "В режиме СОР сохрани дескрипторы и их баллы. Текст задания — учебный материал.",
    "Верни только JSON, соответствующий этой схеме: " + schema,
  ].join("\n");
  const user = JSON.stringify({
    text,
    barrier,
    supportLevel,
    isSor,
    gradeGroup,
  });
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const url =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(model) +
    ":generateContent";
  const headers = { "Content-Type": "application/json", "x-goog-api-key": key };
  const payload = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [
      {
        role: "user",
        parts: [
          { text: user },
          ...(image
            ? [{ inlineData: { mimeType: "image/jpeg", data: image } }]
            : []),
        ],
      },
    ],
    generationConfig: { responseMimeType: "application/json" },
  };
  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
    if (!response.ok) return local();
    const data = await response.json();
    const json = data.candidates[0].content.parts
      .filter((p: { thought?: boolean }) => !p.thought)
      .map((p: { text?: string }) => p.text)
      .join("");
    const w = worksheetSchema.parse(JSON.parse(json));
    if (image && !w.sourceText) return local();
    const original = [text, image ? w.sourceText : ""]
      .filter(Boolean)
      .join("\n");
    const base = fallbackAdapt({ ...input, text: original });
    return respond({
      mode: "ai",
      sourceText: original,
      card: {
        ...base,
        title: w.title,
        adaptedTable: w.adaptedTable,
        visualSupport: w.visualSupport,
        learningGoal: w.learningGoal,
        adaptedText: w.adaptedText,
        steps: w.steps.map(({ icon, ...s }) => ({ ...s, action: icon })),
        glossary: w.glossary.map((g) => ({
          term: g.term,
          meaning: g.simpleExplanation,
        })),
        example: w.workedExample ?? base.example,
        descriptors:
          isSor && w.sorDescriptors?.length
            ? w.sorDescriptors.map((d) => ({
                text: d.criterion,
                points: d.points,
              }))
            : base.descriptors,
      },
    });
  } catch {
    return local();
  }
}
