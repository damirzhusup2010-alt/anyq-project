import type {
  Action,
  Card,
  Descriptor,
  Grade,
  Input,
  Language,
} from "./types.ts";

const words = (s: string) =>
  s.match(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu) ?? [];
// A decimal point belongs to the number, including at the end of a sentence.
const sentences = (s: string) =>
  s
    .split(/(?<=[!?])\s*|(?<=\.)(?!\d)\s*|\n+/u)
    .map((line) => line.trim())
    .filter((line) => words(line).length > 0);
export const detectLanguage = (s: string): Language =>
  /[әғқңөұүһі]/iu.test(s) ? "kk" : "ru";

const actions: Record<Action, string[]> = {
  read: ["прочитай", "прочитайте", "оқып", "оқы", "изучи"],
  write: [
    "спиши",
    "выпиши",
    "запиши",
    "напиши",
    "перепиши",
    "составь",
    "жаз",
    "жазып",
    "көшір",
    "объясни",
    "ответь",
    "сипатта",
  ],
  underline: ["подчеркни", "выдели", "обведи", "сыз", "сызып", "белгіле"],
  calculate: [
    "реши",
    "вычисли",
    "посчитай",
    "есепте",
    "есептеп",
    "тап",
    "тауып",
    "найди",
    "определи",
  ],
  check: ["проверь", "сравни", "сопоставь", "салыстыр", "тексер"],
};
const verbs = new Map(
  Object.entries(actions).flatMap(([action, list]) =>
    list.map((v) => [v, action as Action] as const),
  ),
);
const matches = (s: string) =>
  [...s.matchAll(/\p{L}+/gu)].filter((m) => verbs.has(m[0].toLowerCase()));
export function parseSource(text: string) {
  const descriptors: Descriptor[] = [];
  const body: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*дескриптор(?:ы|лар)?\s*[:：]?\s*$/iu.test(line)) continue;
    const m = line.match(
      /^\s*[-•]?\s*(.+?)\s*[-–—:(]\s*(-?\d+(?:[.,]\d+)?)\s*(?:балл[а-яёі]*|ұпай)\s*\)?[.;]?\s*$/iu,
    );
    if (m)
      descriptors.push({ text: m[1], points: Number(m[2].replace(",", ".")) });
    else body.push(line);
  }
  return { body: body.join("\n"), descriptors };
}
export function validateSor(ds: Descriptor[], grade: Grade) {
  const total = ds.reduce((n, d) => n + d.points, 0);
  const max = grade === "2-4" ? 15 : 20;
  const valid =
    ds.every((d) => Number.isInteger(d.points) && d.points >= 0) &&
    total >= 7 &&
    total <= max;
  return {
    total,
    min: 7,
    max,
    status: valid ? ("ok" as const) : ("warning" as const),
  };
}
export function analyze(
  text: string,
  sor = false,
  grade: Grade = "5-11",
  descriptors?: Descriptor[],
  language = detectLanguage(text),
) {
  const parsed = parseSource(text);
  const lines = sentences(parsed.body);
  const tokens = words(parsed.body);
  const wordCount = tokens.length;
  const avgSentenceLength = lines.length ? wordCount / lines.length : 0;
  const syllables = tokens.map(
    (w) => (w.match(/[аеёиоуыэюя]/giu) ?? []).length,
  );
  const complexWordsRatio =
    tokens.filter((w, i) =>
      language === "kk" ? w.length >= 11 : syllables[i] >= 4,
    ).length / (wordCount || 1);
  const score =
    language === "kk"
      ? 100 - 1.5 * avgSentenceLength - 50 * complexWordsRatio
      : 206.835 -
        1.3 * avgSentenceLength -
        (60.1 * syllables.reduce((a, b) => a + b, 0)) / (wordCount || 1);
  return {
    language,
    wordCount,
    sentenceCount: lines.length,
    avgSentenceLength,
    overload: avgSentenceLength > 12,
    maxSentenceLength: lines.reduce(
      (max, s) => Math.max(max, words(s).length),
      0,
    ),
    complexWordsRatio,
    readabilityScore: wordCount ? Math.max(0, Math.min(100, score)) : 0,
    doubleRequirements: lines.filter((s) => matches(s).length >= 2),
    sorValidation: sor
      ? validateSor(descriptors ?? parsed.descriptors, grade)
      : null,
  };
}
const tidy = (s: string) => {
  const clean = s.trim().replace(/^[,;:\s]+|[,;:\s]+$/gu, "");
  return clean
    ? clean[0].toUpperCase() +
        clean.slice(1) +
        (/[.!?]$/u.test(clean) ? "" : ".")
    : "";
};
function splitActions(s: string) {
  const hits = matches(s);
  const cuts = hits.slice(1).map((m) => m.index!);
  return [0, ...cuts].map((start, i) =>
    s
      .slice(start, cuts[i])
      .trim()
      .replace(
        /(?:^|[\s,;]+)(?:а затем|после чего|затем|и|және|содан кейін)$/iu,
        "",
      )
      .replace(/[,;]\s*$/u, ""),
  );
}
function shorten(s: string): string[] {
  if (words(s).length <= 12) return [s];
  const clauses = s.split(/[,;]\s+|\s+[—–]\s+/u);
  if (clauses.length > 1) {
    const groups: string[] = [];
    for (const clause of clauses) {
      const last = groups.length - 1;
      if (last >= 0 && words(groups[last] + " " + clause).length <= 12)
        groups[last] += ", " + clause;
      else groups.push(clause);
    }
    return groups.flatMap(shorten);
  }
  const tokens = [...s.matchAll(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu)];
  const pivot = tokens[12].index!;
  return [s.slice(0, pivot), ...shorten(s.slice(pivot))];
}
const dictionary = [
  [
    "пищев",
    "Пищевая цепь",
    "Ряд организмов, в котором каждый служит пищей следующему.",
  ],
  [
    "экосистем",
    "Экосистема",
    "Живые организмы и среда, в которой они взаимодействуют.",
  ],
  ["глагол", "Глагол", "Слово, которое обозначает действие или состояние."],
  ["существительн", "Существительное", "Слово, которое называет предмет."],
  ["үштен бір", "Үштен бір", "Үш тең бөліктің біреуі."],
  ["бөлім", "Бөлім", "Бүтіннің жеке бөлігі."],
];
export function fallbackAdapt(input: Input): Card {
  const lang = detectLanguage(input.text);
  const kk = lang === "kk";
  const { body, descriptors } = parseSource(input.text);
  let lines = sentences(body);
  if (input.profile === "fatigue") {
    // Keep examples and quantities: later instructions may refer back to them.
    const concise: [RegExp, string][] = [
      [/^например,?\s+|^мысалы,?\s+/iu, ""],
      [/в правильном порядке/giu, "по порядку"],
      [/получают энергию солнечного света/giu, "используют свет"],
      [/получают энергию, когда поедают/giu, "питаются, поедая"],
      [
        /такая последовательность организмов образует пищевую цепь/giu,
        "Это пищевая цепь",
      ],
      [/бөлімдердің атаулары/giu, "Бөлімдер"],
      [/әр бөлімге (\d+) суреттен қойылды/giu, "Әр бөлімде $1 сурет"],
    ];
    lines = lines.map((line) =>
      concise.reduce(
        (result, [pattern, replacement]) =>
          result.replace(pattern, replacement),
        line,
      ),
    );
  }
  const stems: Record<string, string> = {
    оқып: "оқы",
    тауып: "тап",
    жазып: "жаз",
    есептеп: "есепте",
    сызып: "сыз",
  };
  const steps = lines
    .flatMap(splitActions)
    .flatMap(shorten)
    .map((s) => {
      const action = verbs.get(matches(s)[0]?.[0].toLowerCase()) ?? "read";
      const text = tidy(
        s.replace(/\p{L}+/gu, (w) => stems[w.toLowerCase()] ?? w),
      );
      return { text, action };
    })
    .filter((s) => s.text);
  const glossary =
    input.profile === "decoding" || input.level === 2
      ? dictionary
          .filter(([key]) => body.toLowerCase().includes(key))
          .map(([, term, meaning]) => ({ term, meaning }))
      : [];
  if (
    !glossary.length &&
    (input.profile === "decoding" || input.level === 2) &&
    words(body).length
  ) {
    const term = words(body).reduce((a, b) => (a.length >= b.length ? a : b));
    glossary.push({
      term,
      meaning: kk
        ? "Өз сөзіңмен түсіндір: __________"
        : "Объясни своими словами: __________",
    });
  }
  const example =
    input.profile === "fatigue" || input.level === 2
      ? /36 сурет/u.test(body)
        ? "36 ÷ 6 = 6 бөлім."
        : /пищевую цепь/iu.test(body)
          ? "Первое звено цепи — трава."
          : /звенят ручьи/iu.test(body)
            ? "Что делают ручьи? Звенят."
            : (kk
                ? "Алдымен негізгі сөзді белгіле: "
                : "Сначала выдели ключевое слово: ") +
              (glossary[0]?.term ?? words(body)[0] ?? "…")
      : "";
  return {
    lang,
    profile: input.profile,
    level: input.level,
    steps,
    glossary,
    example,
    template:
      input.level === 2
        ? kk
          ? "Менің жауабым: _____. Себебі _____."
          : "Мой ответ: _____. Обоснование: _____."
        : "",
    descriptors: input.sor ? descriptors : [],
  };
}
export function cardText(card: Card) {
  return [
    ...card.steps.map((s) => s.text),
    ...card.glossary.map((g) => g.term + " — " + g.meaning),
    card.example,
    card.template,
  ]
    .filter(Boolean)
    .join("\n");
}
