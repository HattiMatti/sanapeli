import { test } from "node:test";
import assert from "node:assert/strict";
import { isAdjacent, isValidPath, neighbors, scoreWord, wordFromPath } from "./rules.ts";

test("adjacency includes diagonals but not wrap-around", () => {
  assert.equal(isAdjacent(0, 5), true);
  assert.equal(isAdjacent(5, 0), true);
  assert.equal(isAdjacent(3, 4), false);
  assert.equal(isAdjacent(0, 0), false);
  assert.deepEqual(neighbors(0), [1, 4, 5]);
  assert.equal(neighbors(5).length, 8);
});

test("paths must be adjacent, in range and not reuse cells", () => {
  assert.equal(isValidPath([0, 1, 2]), true);
  assert.equal(isValidPath([0, 5, 10, 15]), true);
  assert.equal(isValidPath([0, 2]), false);
  assert.equal(isValidPath([0, 1, 0]), false);
  assert.equal(isValidPath([0, 16]), false);
  assert.equal(isValidPath([0.5]), false);
  assert.equal(isValidPath([]), false);
  assert.equal(isValidPath("0,1"), false);
});

test("word from path and one point per letter, plus a bonus past five letters", () => {
  const board = "taloxxxxxxxxxxxx".split("");
  assert.equal(wordFromPath(board, [0, 1, 2, 3]), "talo");
  assert.deepEqual(
    ["ta", "tal", "talo", "talot", "taloja", "talossa", "ilokaasu", "talollinen"].map(scoreWord),
    [0, 3, 4, 5, 8, 11, 14, 20],
  );
});
