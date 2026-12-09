import { adaptPrompt } from "../lib/adaptPrompt.ts";
// Explicit production-target smoke test. The attachment is a generated classroom exercise.
import { generateWorksheet } from "../lib/geminiAdapt.ts";
import type { Provider } from "../lib/chatVision.ts";
import { readFile } from "node:fs/promises";
import { put, get, del } from "@vercel/blob";
const scope = process.env.ANYQ_TEST_PROVIDERS;
if (scope === "1" || scope === "cloudflare") {
  const image = (
    await readFile(new URL("./fixture.jpg", import.meta.url))
  ).toString("base64");
  await Promise.all(
    (["gemini", "openrouter", "cloudflare"] as Provider[])
      .filter((p) => scope === "1" || p === "cloudflare")
      .map(async (provider) => {
        const start = Date.now();
        if (provider === "cloudflare")
          console.log(
            "ANYQ_BENCH cloudflare account_id_format",
            /^[a-f0-9]{32}$/i.test(
              process.env.CLOUDFLARE_ACCOUNT_ID?.trim() ?? "",
            ),
          );
        try {
          const result = await generateWorksheet(
            process.env.GEMINI_API_KEY || "",
            adaptPrompt,
            [
              { text: "Адаптируй прикреплённое задание." },
              { inlineData: { data: image, mimeType: "image/jpeg" } },
            ],
            "image",
            "benchmark-" + provider,
            AbortSignal.timeout(95000),
            { text: "" },
            provider,
          );
          const recognized = result.worksheet.sourceText || "";
          console.log(
            "ANYQ_BENCH",
            provider,
            result.model,
            /17/.test(recognized) && /9/.test(recognized)
              ? "grounded"
              : "verify",
            Date.now() - start,
          );
        } catch (e) {
          console.log(
            "ANYQ_BENCH",
            provider,
            "failed",
            e instanceof Error ? e.message : "unknown",
            Date.now() - start,
          );
        }
      }),
  );
  if (scope === "1") {
    try {
      const r = await generateWorksheet(
        process.env.GEMINI_API_KEY || "",
        adaptPrompt,
        [
          {
            text: JSON.stringify({
              text: "Сложи 37 и 24. Объясни решение.",
              barrier: "multistep",
              uiLang: "ru",
            }),
          },
        ],
        "text",
        "benchmark-failover",
        AbortSignal.timeout(120000),
        { text: "Сложи 37 и 24." },
        undefined,
        "cloudflare",
      );
      console.log("ANYQ_BENCH failover", r.provider, r.model, r.attempts);
    } catch (e) {
      console.log(
        "ANYQ_BENCH failover failed",
        e instanceof Error ? e.message : "unknown",
      );
    }
    const path = "health/" + crypto.randomUUID() + ".txt";
    try {
      await put(path, "anyq-blob-check", {
        access: "private",
        addRandomSuffix: false,
      });
      try {
        const res = await get(path, { access: "private", useCache: false });
        console.log(
          "ANYQ_BENCH blob",
          res?.statusCode === 200 &&
            (await new Response(res.stream).text()) === "anyq-blob-check"
            ? "read_write_ok"
            : "failed",
        );
      } finally {
        await del(path);
      }
    } catch (e) {
      console.log(
        "ANYQ_BENCH blob failed",
        e instanceof Error ? e.name : "unknown",
      );
    }
  }
}
