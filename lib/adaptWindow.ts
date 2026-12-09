import { createHmac, randomBytes } from "node:crypto";
type Hit = { client: string; at: number };
export type AdaptWindow = { hits: Hit[] };

// Count bursts, not a teacher's accumulated day of work on a shared school IP.
export function reserveAdaptWindow(
  state: AdaptWindow,
  client: string,
  now: number,
) {
  const minute = 60_000;
  const hits = state.hits.filter((hit) => hit.at > now - 10 * minute);
  const recent = hits.filter((hit) => hit.at > now - minute);
  const personal = hits.filter((hit) => hit.client === client);
  const limits = [
    {
      list: recent.filter((hit) => hit.client === client),
      limit: 12,
      span: minute,
    },
    { list: personal, limit: 48, span: 10 * minute },
    { list: recent, limit: 40, span: minute },
  ];
  let retryAt = 0;
  for (const { list, limit, span } of limits) {
    if (list.length >= limit)
      retryAt = Math.max(retryAt, list[list.length - limit].at + span);
  }
  if (retryAt > now) return { retryAt };
  return { state: { hits: [...hits, { client, at: now }] } };
}
const instanceSalt = randomBytes(32);
let activeWindow: AdaptWindow = { hits: [] };

// Synchronous reservation is atomic within a function instance; no uploaded content or raw addresses are kept.
export function reserveAdaptation(request: Request, requestId: string) {
  const headers = {
    "Cache-Control": "no-store",
    "X-Anyq-Request-Id": requestId,
  };
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin)
    return Response.json(
      { error: "invalid_input", requestId },
      { status: 403, headers },
    );
  if (!process.env.VERCEL) return;
  const addr = (
    request.headers.get("x-vercel-forwarded-for") ||
    request.headers.get("x-forwarded-for") ||
    "unknown"
  )
    .split(",")[0]
    .trim();
  const client = createHmac("sha256", instanceSalt)
    .update(addr)
    .digest("hex")
    .slice(0, 24);
  const now = Date.now();
  const decision = reserveAdaptWindow(activeWindow, client, now);
  if (decision.state) {
    activeWindow = decision.state;
    return;
  }
  const seconds = Math.max(1, Math.ceil((decision.retryAt - now) / 1000));
  console.info(
    JSON.stringify({
      event: "local_rate_limit",
      feature: "adapt",
      requestId,
      seconds,
    }),
  );
  return Response.json(
    { error: "local_rate_limit", requestId, retryAfter: seconds },
    { status: 429, headers: { ...headers, "Retry-After": String(seconds) } },
  );
}
