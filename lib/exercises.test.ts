import test from "node:test";
import assert from "node:assert/strict";
import { validAnswers, validExercise, type Exercise } from "./exercises.ts";

test("Каждый формат проверяет полноту и допустимые ответы", () => {
  const cases: [Exercise, string[], string[]][] = [
    [{ kind: "open", prompt: "Почему?" }, ["Объяснение"], [""]],
    [{ kind: "short", prompt: "Слово" }, ["Көл"], []],
    [{ kind: "number", prompt: "Доля" }, ["3/4"], ["ответ"]],
    [{ kind: "boolean", prompt: "Утверждение" }, ["Ақиқат"], ["да"]],
    [{ kind: "single", prompt: "Выбери", options: ["A", "B"] }, ["B"], ["C"]],
    [
      { kind: "multiple", prompt: "Выбери", options: ["A", "B"] },
      ["B", "A"],
      ["A", "A"],
    ],
    [{ kind: "gap", prompt: "Вставь", items: ["A", "B"] }, ["1", "2"], ["1"]],
    [
      {
        kind: "match",
        prompt: "Сопоставь",
        items: ["A", "B"],
        options: ["X", "Y"],
      },
      ["Y", "X"],
      ["Y", "Z"],
    ],
    [
      {
        kind: "classify",
        prompt: "Распредели",
        items: ["A", "B"],
        options: ["X", "Y"],
      },
      ["X", "X"],
      ["X", ""],
    ],
    [
      { kind: "order", prompt: "Упорядочи", options: ["X", "Y"] },
      ["Y", "X"],
      ["X", "X"],
    ],
    [
      {
        kind: "table",
        prompt: "Заполни",
        items: ["A", "B"],
        options: ["X", "Y"],
      },
      ["1", "2", "3", "4"],
      ["1", "2"],
    ],
    [{ kind: "custom", prompt: "Запиши вывод" }, ["Вывод"], [" "]],
  ];
  for (const [q, pass, fail] of cases) {
    assert.ok(validExercise(q), q.kind);
    assert.ok(validAnswers([q], [pass], "kk"), q.kind);
    assert.ok(!validAnswers([q], [fail], "kk"), q.kind);
  }
  assert.ok(
    !validExercise({ kind: "single", prompt: "?", options: ["A", "A"] }),
  );
});
