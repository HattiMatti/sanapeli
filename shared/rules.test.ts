import { test } from "node:test";
import assert from "node:assert/strict";
import { findPath, isAdjacent, isValidPath, isValidSettings, neighbors, readiness, scoreWord, wordFromPath } from "./rules.ts";

test("findPath traces a word or reports it can't", () => {
  const board = "talokissuuauuuuu".split("");
  const path = findPath(board, "kissa")!;
  assert.equal(wordFromPath(board, path), "kissa");
  assert.equal(isValidPath(path, 4), true);
  assert.equal(findPath(board, "kala"), null);
});

test("adjacency includes diagonals but not wrap-around", () => {
  assert.equal(isAdjacent(0, 5, 4), true);
  assert.equal(isAdjacent(5, 0, 4), true);
  assert.equal(isAdjacent(3, 4, 4), false);
  assert.equal(isAdjacent(0, 0, 4), false);
  assert.deepEqual(neighbors(0, 4), [1, 4, 5]);
  assert.equal(neighbors(5, 4).length, 8);
  assert.deepEqual(neighbors(4, 5), [3, 8, 9]);
  assert.deepEqual(neighbors(35, 6), [28, 29, 34]);
});

test("paths must be adjacent, in range and not reuse cells", () => {
  assert.equal(isValidPath([0, 1, 2], 4), true);
  assert.equal(isValidPath([0, 5, 10, 15], 4), true);
  assert.equal(isValidPath([0, 2], 4), false);
  assert.equal(isValidPath([0, 1, 0], 4), false);
  assert.equal(isValidPath([0, 16], 4), false);
  assert.equal(isValidPath([0.5], 4), false);
  assert.equal(isValidPath([], 4), false);
  assert.equal(isValidPath("0,1", 4), false);
  assert.equal(isValidPath([3, 4], 4), false, "row ends do not connect on a 4x4 board");
  assert.equal(isValidPath([3, 4], 5), true, "but cells 3 and 4 are neighbours on a 5x5 board");
  assert.equal(isValidPath([30, 35], 6), false);
  assert.equal(isValidPath([28, 35], 6), true);
});

test("settings accept only the offered modes", () => {
  const valid = { size: 5, minLength: 4, seconds: 60, style: "party", nightRounds: 3, extras: ["rush", "secret"], teams: false };
  assert.equal(isValidSettings(valid), true);
  assert.equal(isValidSettings({ ...valid, extras: [] }), true, "a party without extras");
  assert.equal(isValidSettings({ ...valid, extras: ["rush", "rush"] }), false);
  assert.equal(isValidSettings({ ...valid, extras: ["bombs"] }), false);
  assert.equal(isValidSettings({ ...valid, extras: "rush" }), false);
  assert.equal(isValidSettings({ ...valid, size: 7 }), false);
  assert.equal(isValidSettings({ ...valid, minLength: 2 }), false);
  assert.equal(isValidSettings({ ...valid, size: "4" }), false);
  assert.equal(isValidSettings({ ...valid, seconds: 45 }), false);
  assert.equal(isValidSettings({ ...valid, style: "chaos" }), false);
  assert.equal(isValidSettings({ ...valid, nightRounds: 4 }), false);
  assert.equal(isValidSettings({ ...valid, teams: true }), true);
  assert.equal(isValidSettings({ ...valid, teams: "yes" }), false);
  assert.equal(isValidSettings({ size: 4, minLength: 3, seconds: 60 }), false);
  assert.equal(isValidSettings(null), false);
});

test("word from path and one point per letter, plus a bonus past five letters", () => {
  const board = "taloxxxxxxxxxxxx".split("");
  assert.equal(wordFromPath(board, [0, 1, 2, 3]), "talo");
  assert.deepEqual(
    ["ta", "tal", "talo", "talot", "taloja", "talossa", "ilokaasu", "talollinen"].map(scoreWord),
    [0, 3, 4, 5, 8, 11, 14, 20],
  );
});

test("readiness splits players into ready, waiting and offline", () => {
  const players = [
    { id: "a", connected: true, ready: true },
    { id: "b", connected: true, ready: false },
    { id: "c", connected: false, ready: false },
  ];
  const { ready, waiting, offline } = readiness(players);
  assert.deepEqual([ready.map((p) => p.id), waiting.map((p) => p.id), offline.map((p) => p.id)], [["a"], ["b"], ["c"]]);
});
