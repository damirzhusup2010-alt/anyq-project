import { z } from "zod";
import { firstChunk } from "../../../lib/speechText.ts";
import { pcmToWav } from "../../../lib/pcmToWav.ts";

export const maxDuration = 60;
const input = z.object({
  text: z.string().trim().min(1),
  lang: z.enum(["kk", "ru"]),
  rate: z.number().positive().optional(),
});
const unavailable = () => Response.json({ error: "tts_unavailable", fallback: true }, { status: 503 });

export async function POST(request: Request) {
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid_input" }, { status: 400 });
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return unavailable();
  const { text, lang } = parsed.data;
  const instruction = lang === "kk" ? "Оқып бер, анық, баяу, сабырлы мұғалім дауысымен (қазақ тілінде): " :
    "Прочитай чётко, спокойно, в учебном темпе на русском языке: ";
  const models = new Set([process.env.GEMINI_TTS_MODEL?.trim(), "gemini-2.5-flash-tts", "gemini-2.5-flash-preview-tts"]);
  const deadline = AbortSignal.timeout(50000);
  for (const model of models) {
    if (!model) continue;
    try {
      const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.any([request.signal, deadline, AbortSignal.timeout(20000)]),
        cache: "no-store",
        body: JSON.stringify({
          contents: [{ parts: [{ text: instruction + firstChunk(text) }] }],
          generationConfig: { responseModalities: ["AUDIO"], speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } }
          } }
        }),
      });
      if ([401,403,429].includes(response.status)) return unavailable();
      if (!response.ok) continue;
      const data = await response.json();
      const clip = data.candidates?.[0]?.content?.parts?.find((p: {inlineData?: {mimeType?:string}}) => p.inlineData?.mimeType?.startsWith("audio/"))?.inlineData;
      if (!clip?.data) continue;
      const bytes = Buffer.from(clip.data, "base64");
      if (!bytes.length) continue;
      const pcm = /^audio\/(l16|pcm)(;|$)/i.test(clip.mimeType);
      const rate = Number(/rate=(\d+)/i.exec(clip.mimeType)?.[1] ?? 24000);
      const body = pcm ? pcmToWav(bytes, rate) : new Uint8Array(bytes);
      return new Response(body, { headers: {
        "Content-Type": pcm ? "audio/wav" : clip.mimeType,
        "Cache-Control": "public, max-age=86400"
      } });
    } catch {
      if (request.signal.aborted || deadline.aborted) break;
    }
  }
  return unavailable();
}
