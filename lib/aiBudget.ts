import { createHmac } from "node:crypto";
import {
  BlobNotFoundError,
  BlobPreconditionFailedError,
  get,
  head,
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
  feature: "tts",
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
  const path = "quotas/tts/" + date + ".json";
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
      const state: Counter = stored ?? { total: 0, clients: {} };
      const user = state.clients[id] ?? { day: 0, minute, count: 0 };
      if (user.minute !== minute) {
        user.minute = minute;
        user.count = 0;
      }
      const retryAt =
        state.total >= 240 || user.day >= 90 || user.count >= 20
          ? (minute + 1) * 60000
          : 0;
      user.day++;
      user.count++;
      state.total++;
      state.clients[id] = user;
      if (retryAt) {
        if (hot.size > 1024) hot.clear();
        hot.set(hotKey, retryAt);
        return denied(retryAt);
      }
      try {
        let etag = current?.blob.etag;
        if (etag?.startsWith("W/")) {
          // A compressed GET representation has a weak validator. Only write if HEAD still identifies the version we read.
          const metadata = await head(path, { abortSignal: signal });
          const value = (tag: string) =>
            tag.replace(/^W\//, "").replace(/^"|"$/g, "");
          if (value(etag) !== value(metadata.etag)) continue;
          etag = metadata.etag;
        }
        await put(path, JSON.stringify(state), {
          access: "private",
          addRandomSuffix: false,
          ttlDays: 2,
          abortSignal: signal,
          ifMatch: etag,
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
      error: "upstream",
      requestId,
    },
    { status: 503, headers: { "Retry-After": "3" } },
  );
}
