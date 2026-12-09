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
  lang: "kk",
  exercises: [{ kind: "number", prompt: "Санын есепте." }],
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
    assert.equal(url.search, "");
    const result = decodeWorksheetFromUrl(url.hash.slice(1));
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
test("Адаптация сообщает об ошибках и повторяет только допустимые запросы", async (t) => {
  const previous = { ...process.env };
  t.after(() => {
    process.env = previous;
  });
  delete process.env.GEMINI_API_KEY;
  const call = () => adapt(request(input));
  assert.equal((await call()).status, 503);
  process.env.GEMINI_API_KEY = "test";
  process.env.GEMINI_MODEL = "gemini-3.5-flash-lite";
  process.env.GEMINI_FALLBACK_MODEL = "gemini-3.8-flash";
  const urls: string[] = [];
  let statuses: number[] = [];
  const fetchMock = t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      urls.push(url);
      const status = statuses.shift() ?? 200;
      if (status !== 200)
        return Response.json({ error: { status: "failure" } }, { status });
      assert.ok(
        JSON.parse(String(options.body)).generationConfig.responseJsonSchema
          .properties.steps,
      );
      return Response.json({
        candidates: [
          { content: { parts: [{ text: JSON.stringify(example) }] } },
        ],
      });
    },
  );
  for (const status of [400, 401, 403]) {
    urls.length = 0;
    statuses = [status];
    const res = await call();
    assert.equal(res.status, status === 400 ? 400 : 503);
    assert.equal(urls.length, 1);
    assert.ok(!(await res.json()).card);
  }
  for (const status of [404, 429, 503]) {
    urls.length = 0;
    statuses = [status, 200];
    const res = await call();
    assert.equal(res.status, 200);
    assert.match(urls.at(-1)!, /gemini-3\.8-flash:generateContent/);
    assert.equal((await res.json()).card.descriptors[0].points, 8);
  }
  statuses = [429, 429, 429, 429];
  const throttled = await call();
  assert.equal(throttled.status, 429);
  assert.equal((await throttled.json()).error, "provider_busy");
  fetchMock.mock.mockImplementation(async () =>
    Response.json({ candidates: [{ content: { parts: [{ text: "{}" }] } }] }),
  );
  assert.equal((await (await call()).json()).error, "invalid_output");
  fetchMock.mock.mockImplementation(async () => {
    throw new DOMException("time", "TimeoutError");
  });
  assert.equal((await call()).status, 504);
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
  assert.equal(
    (await (await adapt(request(photo))).json()).error,
    "configuration",
  );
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

test("Пропущенное условие возвращается в лист без повторного вызова ИИ", async (t) => {
  const old = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "test";
  t.after(() => {
    if (old === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = old;
  });
  let calls = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, options: RequestInit) => {
      const schema = JSON.parse(String(options.body)).generationConfig
        .responseJsonSchema;
      assert.ok(schema.required.includes("exercises"));
      assert.ok(!schema.properties.sourceText && !schema.properties.unreadable);
      assert.deepEqual(schema.properties.exercises.items.properties.kind.enum, [
        "number",
      ]);
      calls++;
      const worksheet = {
        ...example,
        adaptedText: calls === 1 ? "17" : "17 и 9",
      };
      return Response.json({
        candidates: [
          { content: { parts: [{ text: JSON.stringify(worksheet) }] } },
        ],
      });
    },
  );
  const res = await adapt(
    request({ ...input, text: "Сравни 17 и 9.", exerciseKind: "number" }),
  );
  assert.equal(res.status, 200);
  assert.equal(calls, 1);
  assert.match((await res.json()).card.adaptedText,/Сравни 17 и 9\./);
});
test("An upstream 429 passes the same image through Cloudflare and OpenRouter; mixed errors are not reported as exhausted quota", async (t) => {
  const previous = { ...process.env };
  t.after(() => {
    process.env = previous;
  });
  Object.assign(process.env, {
    GEMINI_API_KEY: "test",
    CLOUDFLARE_ACCOUNT_ID: "a".repeat(32),
    CLOUDFLARE_API_TOKEN: "test",
    OPENROUTER_API_KEY: "test",
  });
  const photo = { ...input, text: "", image: "/9j/AA==" };
  const urls: string[] = [];
  const testFetch = t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      urls.push(new URL(url).hostname);
      if (url.includes("googleapis")) return Response.json({}, { status: 429 });
      const payload = JSON.parse(String(options.body));
      assert.equal(
        payload.messages[1].content[1].image_url.url,
        "data:image/jpeg;base64," + photo.image,
      );
      if (url.includes("cloudflare")) return Response.json({}, { status: 503 });
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                ...example,
                sourceText: letters,
                unreadable: false,
              }),
            },
          },
        ],
      });
    },
  );
  const res = await adapt(request(photo));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-anyq-provider"), "openrouter");
  assert.deepEqual(urls, [
    "generativelanguage.googleapis.com",
    "api.cloudflare.com",
    "openrouter.ai",
  ]);
  testFetch.mock.mockImplementation(async (url: string) =>
    Response.json(
      {},
      { status: String(url).includes("cloudflare") ? 503 : 429 },
    ),
  );
  const mixed = await adapt(request(photo));
  assert.equal(mixed.status, 503);
  assert.equal((await mixed.json()).error, "upstream");
});
