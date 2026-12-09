import { reserveInference } from "../../../lib/aiBudget.ts";
import { z } from "zod";
import { firstChunk } from "../../../lib/speechText.ts";
import { pcmToWav } from "../../../lib/pcmToWav.ts";

export const maxDuration = 60;
const input = z.object({
  text: z.string().trim().min(1),
  lang: z.enum(["kk", "ru"]),
  rate: z.number().positive().optional(),
});
const unavailable = () =>
  Response.json({ error: "tts_unavailable", fallback: true }, { status: 503 });

export async function POST(request: Request) {
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json({ error: "invalid_input" }, { status: 400 });
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return unavailable();
  const limited = await reserveInference(request,"tts");
  if(limited) return limited;
  const { text, lang } = parsed.data;
  const instruction =
    lang === "kk"
      ? "Оқып бер, анық, баяу, сабырлы мұғалім дауысымен (қазақ тілінде): "
      : "Прочитай чётко, спокойно, в учебном темпе на русском языке: ";
  const models = new Set([
    process.env.GEMINI_TTS_MODEL?.trim(),
    "gemini-3.8-flash-tts",
    "gemini-3.8-flash-lite-tts",
    "gemini-3.1-flash-tts-preview",
  ]);
  const deadline = AbortSignal.timeout(50000);
  for (const model of models) {
    if (!model) continue;
    try {
      const modern = model.startsWith("gemini-3.8-");
      const base = "https://generativelanguage.googleapis.com/v1beta/";
      const endpoint = modern
        ? "interactions"
        : "models/" + encodeURIComponent(model) + ":generateContent";
      const response = await fetch(base + endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.any([
          request.signal,
          deadline,
          AbortSignal.timeout(20000),
        ]),
        cache: "no-store",
        body: JSON.stringify(
          modern
            ? {
                model,
                store: false,
                input: [
                  {
                    type: "user_input",
                    content: [
                      {
                        type: "text",
                        text: firstChunk(text),
                        annotations: [
                          { type: "speech_metadata", style: instruction },
                        ],
                      },
                    ],
                  },
                ],
                response_format: { type: "audio" },
                generation_config: { speech_config: [{ voice: "Kore" }] },
              }
            : {
                contents: [
                  { parts: [{ text: instruction + firstChunk(text) }] },
                ],
                generationConfig: {
                  responseModalities: ["AUDIO"],
                  speechConfig: {
                    voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } },
                  },
                },
              },
        ),
      });
      if (response.status === 401) return unavailable();
      if (!response.ok) continue;
      const data = await response.json();
      const audio = modern
        ? data.steps
            ?.filter((step: { type: string }) => step.type === "model_output")
            .flatMap(
              (step: {
                content: { type: string; data?: string; mime_type?: string }[];
              }) => step.content,
            )
            .find((part: { type: string }) => part.type === "audio")
        : null;
      const clip = audio
        ? { data: audio.data, mimeType: audio.mime_type || "audio/wav" }
        : data.candidates?.[0]?.content?.parts?.find(
            (p: { inlineData?: { mimeType?: string } }) =>
              p.inlineData?.mimeType?.startsWith("audio/"),
          )?.inlineData;
      if (!clip?.data) continue;
      const bytes = Buffer.from(clip.data, "base64");
      if (!bytes.length) continue;
      const pcm = /^audio\/(l16|pcm)(;|$)/i.test(clip.mimeType);
      const rate = Number(/rate=(\d+)/i.exec(clip.mimeType)?.[1] ?? 24000);
      const body = pcm ? pcmToWav(bytes, rate) : new Uint8Array(bytes);
      return new Response(body, {
        headers: {
          "Content-Type": pcm ? "audio/wav" : clip.mimeType,
          "Cache-Control": "private, no-store",
        },
      });
    } catch {
      if (request.signal.aborted || deadline.aborted) break;
    }
  }
  return unavailable();
}
