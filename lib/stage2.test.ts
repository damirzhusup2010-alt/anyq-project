import assert from "node:assert/strict";
import test from "node:test";
import { POST as adapt } from "../app/api/adapt/route.ts";
import { fallbackAdapt } from "./analyzer.ts";
import {
  decodeWorksheetFromUrl,
  encodeWorksheetToUrl,
  worksheetHref,
} from "./shareUrl.ts";

const letters = "Ә, Ғ, Қ, Ң, Ө, Ұ, Ү, Һ, І";
const input = {
  text: letters,
  barrier: "decoding",
  supportLevel: 2,
  isSor: true,
  gradeGroup: "5-11",
  uiLang: "ru",
};
const request = (value: unknown) =>
  new Request("http://localhost/api/adapt", {
    method: "POST",
    body: JSON.stringify(value),
  });
const example = {
  title: "Суреттер",
  learningGoal: "Санау",
  adaptedText: letters,
  steps: [
    { icon: "calculate", text: "Санын есепте.", hint: "Бөліктерін сана." },
  ],
  glossary: [{ term: "Бөлік", simpleExplanation: "Бүтіннің бөлшегі." }],
  workedExample: "Екі бөлік.",
  sorDescriptors: [{ criterion: "Санын табады", points: 8 }],
};

test("Сжатая ссылка переносит всю отредактированную карточку и девять букв", () => {
  const card = {
    ...fallbackAdapt({
      text: letters,
      profile: "decoding",
      level: 2,
      sor: true,
      grade: "5-11",
    }),
    title: "Тақырып",
    learningGoal: "Мақсат",
    adaptedText: letters,
  };
  card.steps[0].hint = "Көмек";
  card.descriptors = [{ text: "Сипаттау", points: 7 }];
  const check = () => {
    const url = new URL(worksheetHref(card, "https://example.test"));
    const result = decodeWorksheetFromUrl(
      url.searchParams.get("d")! + url.hash.slice(1),
    );
    assert.deepEqual(JSON.parse(JSON.stringify(result)), card);
    assert.ok(result?.adaptedText?.startsWith(letters));
    return url;
  };
  check();
  card.adaptedText += Array.from({ length: 3000 }, (_, i) =>
    i.toString(36),
  ).join(" ");
  assert.ok(check().hash.length > 0);
  assert.ok(encodeWorksheetToUrl(card).length > 0);
  for (const invalid of [null, "", "broken", "?"])
    assert.equal(decodeWorksheetFromUrl(invalid), null);
});
test("Маршрут адаптации: Gemini, офлайн, 429, таймаут и некорректный ответ", async (t) => {
  const original = { ...process.env };
  t.after(() => {
    process.env = original;
  });
  delete process.env.GEMINI_API_KEY;
  const call = async () => {
    const res = await adapt(request(input));
    assert.equal(res.status, 200);
    return res.json();
  };
  const fallback = await call();
  assert.equal(fallback.mode, "offline_fallback");
  assert.deepEqual(
    fallback.card,
    fallbackAdapt({
      text: letters,
      profile: "decoding",
      level: 2,
      sor: true,
      grade: "5-11",
    }),
  );

  const mocked = t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      const body = JSON.parse(options.body as string);
      {
        assert.match(url, /generativelanguage.googleapis.com/);
        assert.equal(
          body.generationConfig.responseMimeType,
          "application/json",
        );
        return Response.json({
          candidates: [
            { content: { parts: [{ text: JSON.stringify(example) }] } },
          ],
        });
      }
    },
  );
  process.env.GEMINI_API_KEY = "test";
  {
    const result = await call();
    assert.equal(result.mode, "ai");
    assert.equal(result.card.lang, "kk");
    assert.equal(result.card.steps[0].hint, example.steps[0].hint);
    assert.equal(result.card.descriptors[0].points, 8);
  }
  for (const res of [
    new Response(null, { status: 429 }),
    Response.json({
      candidates: [{ content: { parts: [{ text: "broken" }] } }],
    }),
    Response.json({ candidates: [{ content: { parts: [{ text: "{}" }] } }] }),
  ]) {
    mocked.mock.mockImplementation(async () => res);
    assert.deepEqual(await call(), fallback);
  }
  mocked.mock.mockImplementation(async () => {
    throw new DOMException("timeout", "TimeoutError");
  });
  assert.deepEqual(await call(), fallback);
  assert.equal((await adapt(request({}))).status, 400);
});

test("Фото без текста: оригинал, таблица и схема переходят в QR", async (t) => {
  const old = process.env.GEMINI_API_KEY;
  t.after(() => {
    if (old === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = old;
  });
  const image = "/9j/AA==",
    photo = { ...input, text: "", image };
  delete process.env.GEMINI_API_KEY;
  assert.equal((await (await adapt(request(photo))).json()).photoUnread, true);
  process.env.GEMINI_API_KEY = "test";
  const w = {
    ...example,
    sourceText: letters,
    adaptedTable: { headers: ["А", "Б"], rows: [["1", "2"]] },
    visualSupport: { description: "Сызба", keyPoints: ["Бағыт"] },
  };
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, options: RequestInit) => {
      const body = JSON.parse(String(options.body));
      assert.deepEqual(body.contents[0].parts[1].inlineData, {
        data: image,
        mimeType: "image/jpeg",
      });
      return Response.json({
        candidates: [{ content: { parts: [{ text: JSON.stringify(w) }] } }],
      });
    },
  );
  const result = await (await adapt(request(photo))).json();
  assert.equal(result.mode, "ai");
  assert.equal(result.sourceText, letters);
  assert.equal(result.card.lang, "kk");
  const shared = decodeWorksheetFromUrl(encodeWorksheetToUrl(result.card));
  assert.deepEqual(shared?.adaptedTable, w.adaptedTable);
  assert.deepEqual(shared?.visualSupport, w.visualSupport);
  assert.ok(!JSON.stringify(shared).includes(image));
});
