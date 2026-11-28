import { test } from "node:test";
import assert from "node:assert/strict";
import { generateBoard, randomBoard, solve } from "./board.ts";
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

test("solver skips words shorter than the mode's minimum", () => {
  const dictionary = new Dictionary(["tai", "talo", "kisu"]);
  assert.deepEqual([...solve(BOARD, dictionary, 3)].sort(), ["kisu", "tai", "talo"]);
  assert.deepEqual([...solve(BOARD, dictionary, 4)].sort(), ["kisu", "talo"]);
  assert.deepEqual([...solve(BOARD, dictionary, 5)], []);
});

test("solver follows 5x5 adjacency", () => {
  // t a l o x
  // x x x x k   <- "o" (cell 3) and "k" (cell 9) touch diagonally only on a 5x5 board
  const board = "taloxxxxxkxxxxxxxxxxxxxxx".split("");
  assert.deepEqual([...solve(board, new Dictionary(["talok"]))], ["talok"]);
});

test("random boards are balanced at every size", () => {
  for (const size of [4, 5, 6]) {
    const cells = size * size;
    for (let i = 0; i < 100; i++) {
      const board = randomBoard(size);
      assert.equal(board.length, cells);
      const vowels = board.filter((letter) => "aeiouyäö".includes(letter)).length;
      assert.ok(vowels >= Math.round((6 * cells) / 16) && vowels <= Math.round((9 * cells) / 16), board.join(""));
    }
  }
});

test("generated boards match the requested size", () => {
  const dictionary = new Dictionary(["talo"]);
  assert.equal(generateBoard(dictionary, { size: 6, attempts: 3 }).board.length, 36);
});
