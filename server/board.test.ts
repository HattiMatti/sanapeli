import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBoard, solve } from "./board.ts";
import { Dictionary } from "./dictionary.ts";

// t a l o
// k i s s
// u u u u
// u u u u
const BOARD = "talokissuuuuuuuu".split("");

test("solver finds traceable words only", () => {
  const dictionary = new Dictionary(["talo", "kissa", "tali", "kisu", "ta", "alokas", "olos"]);
  const words = solve(BOARD, dictionary);
  assert.deepEqual([...words].sort(), ["kisu", "tali", "talo"]);
});

test("random boards are balanced", () => {
  for (let i = 0; i < 200; i++) {
    const board = randomBoard();
    assert.equal(board.length, 16);
    const vowels = board.filter((letter) => "aeiouyäö".includes(letter)).length;
    assert.ok(vowels >= 6 && vowels <= 9, board.join(""));
  }
});
