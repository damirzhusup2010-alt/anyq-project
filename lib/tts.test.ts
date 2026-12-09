import test from "node:test";
import assert from "node:assert/strict";
import { POST } from "../app/api/tts/route.ts";
import { speechChunks } from "./speechText.ts";

const call = (text: string, lang = "kk") =>
  POST(
    new Request("http://localhost/api/tts", {
      method: "POST",
      body: JSON.stringify({ text, lang, rate: 0.8 }),
    }),
  );

test("TTS retries missing model, wraps PCM and reports unavailable service", async (t) => {
  const previous = { ...process.env };
  t.after(() => {
    process.env = previous;
  });
  delete process.env.GEMINI_API_KEY;
  assert.equal((await call("Сәлем")).status, 503);
  assert.equal((await call("   ")).status, 400);
  process.env.GEMINI_API_KEY = "test";
  process.env.GEMINI_TTS_MODEL = "custom";
  const text = "Бірінші сөйлем. " + "сөз ".repeat(400);
  const calls: string[] = [];
  const fetch = t.mock.method(
    globalThis,
    "fetch",
    async (url: string, init: RequestInit) => {
      calls.push(url);
      if (calls.length === 1) return new Response(null, { status: 404 });
      const payload = JSON.parse(String(init.body));
      assert.ok(payload.input[0].content[0].text.endsWith("Бірінші сөйлем."));
      assert.equal(payload.response_format.type, "audio");
      assert.equal(payload.store, false);
      assert.equal(payload.generation_config.speech_config[0].voice, "Kore");
      return Response.json({
        steps: [
          {
            type: "model_output",
            content: [
              {
                type: "audio",
                mime_type: "audio/L16;codec=pcm;rate=16000",
                data: "AQIDBA==",
              },
            ],
          },
        ],
      });
    },
  );
  const res = await call(text);
  assert.equal(res.headers.get("content-type"), "audio/wav");
  const wav = Buffer.from(await res.arrayBuffer());
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.readUInt32LE(40), 4);
  assert.equal(wav.subarray(44).toString("hex"), "01020304");
  assert.match(calls[0], /custom:generateContent$/);
  assert.match(calls[1], /interactions$/);
  assert.equal(speechChunks([text]).join(" "), text.trim());
  fetch.mock.mockImplementation(
    async () => new Response(null, { status: 429 }),
  );
  assert.equal((await (await call("Прочитай", "ru")).json()).fallback, true);
});
