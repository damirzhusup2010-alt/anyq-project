import test from "node:test";
import assert from "node:assert/strict";
import {
  analyze,
  cardText,
  detectLanguage,
  fallbackAdapt,
  parseSource,
  validateSor,
} from "./analyzer.ts";
import { demos } from "./demoData.ts";
import type { Input } from "./types.ts";

const input: Input = {
  text: demos[0].text,
  sor: false,
  grade: "5-11",
  profile: "decoding",
  level: 1,
};

test("RU: точные метрики и индекс Оборневой", () => {
  const r = analyze("Мама читает. Математика интересна.");
  assert.equal(r.language, "ru");
  assert.equal(r.wordCount, 4);
  assert.equal(r.sentenceCount, 2);
  assert.equal(r.avgSentenceLength, 2);
  assert.equal(r.maxSentenceLength, 2);
  assert.equal(r.complexWordsRatio, 0.5);
  assert.equal(r.readabilityScore, 0);
  assert.equal(
    analyze("Мама дома.").readabilityScore,
    206.835 - 2.6 - 60.1 * 2,
  );
  assert.equal(analyze("дом").readabilityScore, 100);
});
test("KK: регистр, длина слов, индекс доступности", () => {
  for (const letter of "ӘҒҚҢӨҰҮҺІәғқңөұүһі")
    assert.equal(detectLanguage(letter), "kk");
  const r = analyze("Оқушыларымыз оқыды.");
  assert.equal(r.wordCount, 2);
  assert.equal(r.language, "kk");
  assert.equal(r.complexWordsRatio, 0.5);
  assert.equal(r.readabilityScore, 72);
});
test("Пустой текст и порог перегрузки", () => {
  assert.equal(analyze("  ! ").sentenceCount, 0);
  assert.equal(analyze("").readabilityScore, 0);
  assert.equal(analyze("дом ".repeat(12)).overload, false);
  assert.equal(analyze("дом ".repeat(13)).overload, true);
});
test("Действия на двух языках разделяются на самостоятельные шаги", () => {
  for (const [text, count] of [
    ["Прочитай и выпиши.", 2],
    ["Спиши и подчеркни.", 2],
    ["Найди, выпиши и реши.", 3],
    ["Прочитай, а затем ответь.", 2],
    ["Спиши, после чего проверь.", 2],
    ["Оқып, көшір.", 2],
    ["Тауып, жаз.", 2],
    ["Салыстыр және сыз.", 2],
  ] as const) {
    assert.equal(analyze(text).doubleRequirements.length, 1, text);
    const card = fallbackAdapt({ ...input, text });
    assert.equal(card.steps.length, count, text);
    assert.equal(
      analyze(card.steps.map((s) => s.text).join("\n")).doubleRequirements
        .length,
      0,
    );
  }
  assert.equal(
    analyze("Прочитай про лес и реку.").doubleRequirements.length,
    0,
  );
});
test("СОР: границы нормы и редактирование дескриптора", () => {
  for (const [grade, max] of [
    ["2-4", 15],
    ["5-11", 20],
  ] as const) {
    for (const n of [6, 7, max, max + 1])
      assert.equal(
        validateSor([{ text: "x", points: n }], grade).status,
        n >= 7 && n <= max ? "ok" : "warning",
      );
  }
  const math = demos[1];
  assert.equal(parseSource(math.text).descriptors.length, 2);
  assert.equal(analyze(math.text, true, math.band).sorValidation?.total, 8);
  assert.equal(
    analyze(math.text, true, math.band, []).sorValidation?.status,
    "warning",
  );
  assert.equal(analyze(math.text).sorValidation, null);
});
test("Профили, демо и пересчёт карточки после правки", () => {
  const card = fallbackAdapt(input);
  assert.deepEqual(card, fallbackAdapt(input));
  assert.ok(card.glossary.length);
  assert.ok(analyze(cardText(card)).maxSentenceLength <= 12);
  const tired = fallbackAdapt({ ...input, profile: "fatigue" });
  assert.ok(
    tired.example &&
      analyze(tired.steps.map((s) => s.text).join("\n")).wordCount <
        analyze(card.steps.map((s) => s.text).join("\n")).wordCount,
  );
  const math = fallbackAdapt({
    ...input,
    text: demos[1].text,
    level: 2,
    sor: true,
  });
  assert.ok(math.template && math.example && math.lang === "kk");
  assert.equal(math.descriptors.length, 2);
  assert.equal(analyze(demos[2].text).doubleRequirements.length, 1);
  card.steps[0].text = "Прочитай и выпиши.";
  assert.equal(analyze(cardText(card)).doubleRequirements.length, 1);
});
