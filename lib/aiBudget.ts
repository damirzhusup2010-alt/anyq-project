import { createHmac } from "node:crypto";
import {
  BlobNotFoundError,
  BlobPreconditionFailedError,
  get,
  put,
} from "@vercel/blob";
import { setTimeout as delay } from "node:timers/promises";

type Counter = {
  total: number;
  clients: Record<string, { day: number; minute: number; count: number }>;
};
const hot = new Map<string, number>();

// Reserve before inference. Conditional Blob writes share the limit across cold starts and regions.
export async function reserveInference(
  request: Request,
  feature: "adapt" | "tts",
): Promise<Response | undefined> {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin)
    return Response.json({ error: "invalid_input" }, { status: 403 });
  if (!process.env.VERCEL) return;
  const salt =
    process.env.BLOB_READ_WRITE_TOKEN ||
    process.env.GEMINI_API_KEY ||
    process.env.OPENROUTER_API_KEY;
  if (!salt) return Response.json({ error: "configuration" }, { status: 503 });
  const address =
    request.headers.get("x-vercel-forwarded-for") ||
    request.headers.get("x-forwarded-for") ||
    "unknown";
  const id = createHmac("sha256", salt)
    .update(address.split(",")[0].trim())
    .digest("hex")
    .slice(0, 24);
  const date = new Date().toISOString().slice(0, 10);
  const path = "quotas/" + feature + "/" + date + ".json";
  const minute = Math.floor(Date.now() / 60000);
  const denied = () =>
    Response.json(
      { error: "quota" },
      {
        status: 429,
        headers: { "Retry-After": "60", "Cache-Control": "no-store" },
      },
    );
  const hotKey = feature + id;
  if ((hot.get(hotKey) ?? 0) > Date.now()) return denied();
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const current = await get(path, {
        access: "private",
        useCache: false,
      }).catch((e) => {
        if (e instanceof BlobNotFoundError) return null;
        throw e;
      });
      const state: Counter =
        current?.statusCode === 200
          ? await new Response(current.stream).json()
          : { total: 0, clients: {} };
      const user = state.clients[id] ?? { day: 0, minute, count: 0 };
      if (user.minute !== minute) {
        user.minute = minute;
        user.count = 0;
      }
      if (
        state.total >= (feature === "adapt" ? 120 : 240) ||
        user.day >= (feature === "adapt" ? 40 : 90) ||
        user.count >= (feature === "adapt" ? 8 : 20)
      ) {
        if (hot.size > 1024) hot.clear();
        hot.set(hotKey, (minute + 1) * 60000);
        return denied();
      }
      user.count++;
      user.day++;
      state.total++;
      state.clients[id] = user;
      try {
        await put(path, JSON.stringify(state), {
          access: "private",
          addRandomSuffix: false,
          ttlDays: 2,
          ifMatch: current?.blob.etag,
          allowOverwrite: !!current,
        });
        return;
      } catch (e) {
        if (!(
          e instanceof BlobPreconditionFailedError ||
          (e instanceof Error && /already exists/i.test(e.message))
        ))
          throw e;
        await delay(150 + Math.random() * 250);
      }
    }
  } catch {
    console.warn(JSON.stringify({ event: "budget_unavailable", feature }));
  }
  return Response.json(
    { error: "upstream" },
    { status: 503, headers: { "Retry-After": "3" } },
  );
}
