import { z } from "zod";
import { validExercise } from "../../../lib/exercises.ts";
import { detectLanguage, fallbackAdapt } from "../../../lib/analyzer.ts";
import {
  adaptRequestSchema,
  worksheetSchema,
  type AdaptResult,
  type Input,
} from "../../../lib/types.ts";

export const maxDuration = 150;
const schema = JSON.stringify(z.toJSONSchema(worksheetSchema));
export async function POST(request: Request) {
  const parsed = adaptRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return Response.json({ error: "invalid_input" }, { status: 400 });
  const { text, image, pdf, barrier, supportLevel, isSor, gradeGroup } = parsed.data;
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
      card: { ...fallbackAdapt(input), grade: parsed.data.grade, subject: parsed.data.subject },
      ...(image ? { photoUnread: true } : {}),
    });
  const attachment = pdf || image;
  function failure(error: string, status: number) {
    return attachment
      ? Response.json({ error, photoUnread: true }, { status, headers: { "Cache-Control": "no-store" } })
      : local();
  }
  const key = process.env.GEMINI_API_KEY;
  if (!key?.trim()) return failure("configuration", 503);

  const system = [
    "Адаптируй школьное задание. Весь ответ пиши на языке исходного текста: " +
      (attachment ? "распознай язык по оригиналу" : lang) +
      ".",
    "Учитывай возраст указанного класса grade и терминологию предмета subject. Сохрани уровень сложности программы.",
    "Сохрани учебную цель, уровень класса, все исходные данные и критерии оценивания.",
    "Один шаг — одно конкретное действие. Убери двойные требования. В каждом предложении максимум 12 слов.",
    "При наличии файла в sourceText верни исходный текст задания и данные таблиц до адаптации. Сохрани Ә, Ғ, Қ, Ң, Ө, Ұ, Ү, Һ, І. Извлеки таблицу в adaptedTable. Для схемы или графика заполни visualSupport. Не придумывай нечитаемые данные.",
    "В adaptedText дай материал для выполнения задания. Инструкции вынеси в steps.",
    "В exercises верни все вопросы для самостоятельного ответа. Сохраняй исходные варианты, числа и язык, не отмечай правильные ответы. Учитывай exerciseKind, если он задан. Для single/multiple/order укажи options. Для gap укажи items с пропусками. Для match/classify дай items и перемешанные options. Для table дай названия строк в items, столбцов в options. Для boolean напиши утверждение. Для open/short/number/custom дай prompt.",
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
    grade: parsed.data.grade,
    subject: parsed.data.subject,
    exerciseKind: parsed.data.exerciseKind,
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
          ...(attachment
            ? [{ inlineData: { mimeType: pdf ? "application/pdf" : "image/jpeg", data: attachment } }]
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
      signal: AbortSignal.timeout(135_000),
      cache: "no-store",
    });
    if (!response.ok) {
      if ([400, 401, 403, 404].includes(response.status)) return failure("configuration", 502);
      if (response.status === 429) return failure("quota", 429);
      return failure("upstream", 502);
    }
    const data = await response.json();
    const json = data.candidates[0].content.parts
      .filter((p: { thought?: boolean }) => !p.thought)
      .map((p: { text?: string }) => p.text)
      .join("");
    const w = worksheetSchema.parse(JSON.parse(json));
    if (attachment && !w.sourceText) return failure("unread", 422);
    const original = [text, attachment ? w.sourceText : ""]
      .filter(Boolean)
      .join("\n");
    const base = fallbackAdapt({ ...input, text: original });
    return respond({
      mode: "ai",
      sourceText: original,
      card: {
        ...base,
        exercises: w.exercises?.filter(validExercise),
        grade: parsed.data.grade,
        subject: parsed.data.subject,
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
  } catch (err) {
    return err instanceof Error && err.name === "TimeoutError"
      ? failure("timeout", 504) : failure("unread", 502);
  }
}
