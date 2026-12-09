import { reserveAdaptWindow, type AdaptWindow } from "./adaptWindow.ts";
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
  requestId?: string,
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
  const path =
    feature === "adapt"
      ? "quotas/adapt/window-v2.json"
      : "quotas/tts/" + date + ".json";
  const minute = Math.floor(Date.now() / 60000);
  const denied = (until: number) => {
    const seconds = Math.max(1, Math.ceil((until - Date.now()) / 1000));
    console.info(
      JSON.stringify({
        event: "local_rate_limit",
        feature,
        requestId,
        seconds,
      }),
    );
    return Response.json(
      { error: "local_rate_limit", retryAfter: seconds, requestId },
      {
        status: 429,
        headers: {
          "Retry-After": String(seconds),
          "Cache-Control": "no-store",
          ...(requestId ? { "X-Anyq-Request-Id": requestId } : {}),
        },
      },
    );
  };
  const hotKey = feature + id;
  const until = hot.get(hotKey) ?? 0;
  if (until > Date.now()) return denied(until);
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(6000)]);
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      const current = await get(path, {
        access: "private",
        useCache: false,
        abortSignal: signal,
      }).catch((e) => {
        if (e instanceof BlobNotFoundError) return null;
        throw e;
      });
      const stored =
        current?.statusCode === 200
          ? await new Response(current.stream).json()
          : null;
      let state: Counter | AdaptWindow;
      let retryAt = 0;
      if (feature === "adapt") {
        const decision = reserveAdaptWindow(
          stored ?? { hits: [] },
          id,
          Date.now(),
        );
        retryAt = decision.retryAt ?? 0;
        state = decision.state ?? { hits: [] };
      } else {
        const speech: Counter = stored ?? { total: 0, clients: {} };
        const user = speech.clients[id] ?? { day: 0, minute, count: 0 };
        if (user.minute !== minute) {
          user.minute = minute;
          user.count = 0;
        }
        if (speech.total >= 240 || user.day >= 90 || user.count >= 20)
          retryAt = (minute + 1) * 60000;
        user.day++;
        user.count++;
        speech.total++;
        speech.clients[id] = user;
        state = speech;
      }
      if (retryAt) {
        if (hot.size > 1024) hot.clear();
        hot.set(hotKey, retryAt);
        return denied(retryAt);
      }
      try {
        await put(path, JSON.stringify(state), {
          access: "private",
          addRandomSuffix: false,
          ttlDays: 2,
          abortSignal: signal,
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
        await delay(150 + Math.random() * 250, undefined, { signal });
      }
    }
  } catch {
    console.warn(
      JSON.stringify({ event: "budget_unavailable", feature, requestId }),
    );
  }
  return Response.json(
    {
      error: feature === "adapt" ? "budget_unavailable" : "upstream",
      requestId,
    },
    { status: 503, headers: { "Retry-After": "3" } },
  );
}
