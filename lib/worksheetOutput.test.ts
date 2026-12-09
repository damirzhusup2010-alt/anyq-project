import test from "node:test";
import assert from "node:assert/strict";
import { retainSourceGivens, normalizeWorksheet } from "./worksheetOutput.ts";
import { worksheetSchema } from "./types.ts";
test("Restore missing givens with source context, preserving decimals, signs and table rows", () => {
  const sheet = worksheetSchema.parse({
    lang: "kk",
    title: "Тапсырма",
    learningGoal: "Салыстыр.",
    adaptedText: "Бірінші мән 12,5.",
    steps: [{ icon: "read", text: "Оқы." }],
    glossary: [],
  });
  const input =
    "7-сынып\nБірінші мән 12,5. Екінші мән −3,7 °C.\nАлма\t946 кг\nЕкінші мән −3,7 °C.";
  assert.equal(retainSourceGivens(sheet, input), 2);
  assert.ok(sheet.adaptedText.includes("Екінші мән −3,7 °C."));
  assert.ok(sheet.adaptedText.includes("Алма\t946 кг"));
  assert.ok(!sheet.adaptedText.includes("7-сынып"));
  assert.equal(retainSourceGivens(sheet, input), 0);
});
test("Normalize harmless model metadata and blank optional fields, retaining invalid required fields for rejection", () => {
  const raw = {
    title: "Лист",
    template: null,
    comment: "extra",
    exercises: [{ kind: "open", prompt: "Почему?", options: [""] }],
  };
  assert.deepEqual(normalizeWorksheet(raw), {
    title: "Лист",
    exercises: [{ kind: "open", prompt: "Почему?" }],
  });
  assert.ok(!worksheetSchema.safeParse(normalizeWorksheet(raw)).success);
});
