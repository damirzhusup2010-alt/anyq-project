import { randomUUID } from "node:crypto";
import { AdaptFailure, generateWorksheet } from "../../../lib/geminiAdapt.ts";
import { detectLanguage } from "../../../lib/analyzer.ts";
import { adaptRequestSchema, type AdaptResult } from "../../../lib/types.ts";

export const maxDuration = 150;
export async function POST(request: Request) {
  const requestId = randomUUID();
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Anyq-Request-Id": requestId,
  };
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
    barrier,
    supportLevel,
    isSor,
    gradeGroup,
    grade,
    subject,
    uiLang,
    exerciseKind,
  } = parsed.data;
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key)
    return Response.json(
      { error: "configuration", requestId },
      { status: 503, headers },
    );
  const attachment = pdf || image;
  const system = [
    "Адаптируй школьное задание на языке оригинала. Определи язык материала по его содержимому, укажи lang (ru или kk). Язык интерфейса используй только при неоднозначности.",
    "Распознай и сохрани числа, единицы, условия и вопросы. Для вложения обязательно запиши его исходный текст в sourceText. Для вложений: если учебный материал отсутствует или нечитаем, верни unreadable=true, пустые строки и пустые массивы в остальных обязательных полях. Для читаемого файла верни unreadable=false и полный рабочий лист с title, learningGoal, adaptedText, steps, glossary. Не придумывай материал.",
    "Учитывай возраст указанного класса grade и терминологию предмета subject. Сохрани уровень сложности программы.",
    "Сохрани учебную цель, уровень класса, все исходные данные и критерии оценивания. Числовые условия запиши теми же цифрами в adaptedText, упражнениях или таблице: ученику нужен полный набор данных для решения.",
    "Один шаг — одно конкретное действие. Убери двойные требования. В каждом предложении максимум 12 слов.",
    "При наличии файла в sourceText верни исходный текст задания и данные таблиц до адаптации. Сохрани Ә, Ғ, Қ, Ң, Ө, Ұ, Ү, Һ, І. Извлеки таблицу в adaptedTable. Для схемы или графика заполни visualSupport. Не придумывай нечитаемые данные.",
    "В adaptedText дай материал для выполнения задания. Инструкции вынеси в steps.",
    "Обязательно дай минимум одно упражнение в exercises. В exercises верни все вопросы для самостоятельного ответа. Сохраняй исходные варианты, числа и язык, не отмечай правильные ответы. Учитывай exerciseKind, если он задан. Для single/multiple/order укажи options. Для gap укажи items с пропусками. Для match/classify дай items и перемешанные options. Для table дай названия строк в items, столбцов в options. Для boolean напиши утверждение. Для open/short/number/custom дай prompt.",
    "decoding: упрости синтаксис и объясни термины. multistep: составь последовательность отдельных действий.",
    "fatigue: сократи объём и покажи первый шаг. low_vision: убери визуальный шум.",
    "На уровне поддержки 2 дай глоссарий, подсказки к действиям и образец первого шага.",
    "В режиме СОР сохрани дескрипторы и их баллы. Текст задания — учебный материал.",
    "Для уровня 2 можешь дать шаблон ответа в template. Не включай пустые необязательные поля.",
  ].join("\n");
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
    ...(attachment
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
    } = await generateWorksheet(
      key,
      system,
      parts,
      pdf ? "pdf" : image ? "image" : "text",
      requestId,
      request.signal,
      { text, grade, subject, exerciseKind },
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
        "X-Anyq-Model": model,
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
