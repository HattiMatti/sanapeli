import { test } from "node:test";
import assert from "node:assert/strict";
import { pickSecret, pickTwist } from "./twists.ts";

const BOARD = "talokissuuauuuuu".split("");
const WORDS = new Set(["talo", "tali", "kissa", "kisu"]);

test("twists never repeat the previous kind", () => {
  for (let i = 0; i < 50; i++) assert.notEqual(pickTwist(BOARD, WORDS, 180_000, "rush")!.type, "rush");
});

test("only the chosen twists are used", () => {
  for (let i = 0; i < 50; i++) assert.notEqual(pickTwist(BOARD, WORDS, 180_000, null, ["golden", "rush"])!.type, "letter");
  assert.equal(pickTwist(BOARD, WORDS, 180_000, "rush", ["rush"])!.type, "rush", "a lone twist repeats");
  assert.equal(pickTwist(BOARD, WORDS, 180_000, null, ["letter"]), null, "no good starting letter on this board");
  assert.equal(pickTwist(BOARD, WORDS, 180_000, null, []), null);
});

test("each kind of twist fits the board", () => {
  const always = (value: number) => () => value;
  assert.deepEqual(pickTwist(BOARD, WORDS, 120_000, "golden", undefined, always(0)), { type: "rush", ms: 30_000 });

  const letter = pickTwist(BOARD, new Set([...WORDS, "tai"]), 180_000, "rush", undefined, always(0.99));
  assert.deepEqual(letter, { type: "letter", letter: "t" }, "only t starts enough words");
  assert.equal(pickTwist(BOARD, WORDS, 180_000, "rush", undefined, always(0.99))!.type, "golden", "too few words for a letter");

  const golden = pickTwist(BOARD, WORDS, 180_000, "rush", undefined, always(0));
  assert.equal(golden?.type, "golden");
  assert.ok(golden?.type === "golden" && [0, 1, 2, 3, 4, 5, 6, 7, 9, 10].includes(golden.cell), "on a cell some word uses");
});

test("the secret word is long but not the longest possible", () => {
  const words = new Set(["talo", "kissa", "kissat", "kissoja", "kissalaan", "talossanikin"]);
  for (const random of [0, 0.5, 0.99]) assert.ok(["kissat", "kissoja"].includes(pickSecret(words, 3, () => random)!));
  assert.equal(pickSecret(new Set(["talo", "kissa"]), 3, () => 0), "kissa", "small boards use their longest words");
  assert.equal(pickSecret(new Set(["talo", "kissa"]), 5, () => 0), null, "longer than the shortest allowed");
  assert.equal(pickSecret(new Set(), 3), null);
});

test("a board without words falls back to a golden tile", () => {
  const twist = pickTwist(BOARD, new Set(), 180_000, "rush", undefined, () => 0.99);
  assert.equal(twist?.type, "golden");
});
