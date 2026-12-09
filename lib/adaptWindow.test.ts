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
