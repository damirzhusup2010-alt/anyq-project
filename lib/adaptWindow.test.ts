import test from "node:test";
import assert from "node:assert/strict";
import { reserveAdaptWindow, type AdaptWindow } from "./adaptWindow.ts";

test("A shared school address can adapt five consecutive photos after forty earlier worksheets", () => {
  let state: AdaptWindow = { hits: [] };
  for (let i = 0; i < 40; i++)
    state = reserveAdaptWindow(state, "school", i * 90000).state!;
  for (let i = 0; i < 5; i++) {
    const result = reserveAdaptWindow(state, "school", 3600000 + i * 1000);
    assert.ok(result.state);
    state = result.state;
  }
});
test("Bot bursts have a finite retry time, including distributed and sustained bursts", () => {
  const now = 1_000_000;
  const make = (size: number, client: string, at: number) =>
    Array.from({ length: size }, () => ({ client, at }));
  const state = { hits: make(12, "school", now - 10000) };
  assert.equal(reserveAdaptWindow(state, "school", now).retryAt, now + 50000);
  assert.ok(reserveAdaptWindow(state, "school", now + 50000).state);
  assert.ok(reserveAdaptWindow(state, "other", now).state);
  assert.equal(
    reserveAdaptWindow(
      { hits: make(48, "school", now - 120000) },
      "school",
      now,
    ).retryAt,
    now + 480000,
  );
  assert.equal(
    reserveAdaptWindow({ hits: make(40, "others", now) }, "school", now)
      .retryAt,
    now + 60000,
  );
});
test("Production adaptation accepts a normal series without Blob credentials or network access and still throttles bursts", async (t) => {
  const previous = { ...process.env };
  t.after(() => {
    process.env = previous;
  });
  process.env.VERCEL = "1";
  delete process.env.BLOB_READ_WRITE_TOKEN;
  const { reserveAdaptation } = await import("./adaptWindow.ts");
  const req = new Request("https://anyq.invalid/api/adapt", {
    headers: {
      origin: "https://anyq.invalid",
      "x-vercel-forwarded-for": "192.0.2.88",
    },
  });
  const network = t.mock.method(globalThis, "fetch", () => {
    throw Error("Unexpected network request");
  });
  for (let i = 0; i < 12; i++)
    assert.equal(reserveAdaptation(req, "test"), undefined);
  const limited = reserveAdaptation(req, "test");
  assert.equal(limited?.status, 429);
  assert.equal((await limited!.json()).error, "local_rate_limit");
  assert.equal(network.mock.callCount(), 0);
});
