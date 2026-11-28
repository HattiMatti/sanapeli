import { test } from "node:test";
import assert from "node:assert/strict";
import { isRushOn, rushMs, scoreFind } from "./twists.ts";

const END = 100_000;

test("no twist scores the plain word", () => {
  assert.deepEqual(scoreFind("talot", [0, 1, 2, 3, 4], null, 0, END), { points: 5, boosted: false });
});

test("the golden tile doubles words traced through it", () => {
  const golden = { type: "golden", cell: 2 } as const;
  assert.deepEqual(scoreFind("talot", [0, 1, 2, 3, 4], golden, 0, END), { points: 10, boosted: true });
  assert.deepEqual(scoreFind("talot", [0, 1, 5, 3, 4], golden, 0, END), { points: 5, boosted: false });
});

test("the rush doubles words found at the end", () => {
  const rush = { type: "rush", ms: 30_000 } as const;
  assert.deepEqual(scoreFind("talo", [], rush, END - 30_001, END), { points: 4, boosted: false });
  assert.deepEqual(scoreFind("talo", [], rush, END - 30_000, END), { points: 8, boosted: true });
  assert.deepEqual(scoreFind("talo", [], rush, END + 500, END), { points: 8, boosted: true }, "late grace counts");
  assert.equal(isRushOn(rush, END - 1_000, END), true);
  assert.equal(isRushOn(rush, END, END), false);
  assert.equal(rushMs(180_000), 30_000);
  assert.equal(rushMs(60_000), 15_000);
});

test("the starting letter adds a flat bonus", () => {
  const letter = { type: "letter", letter: "k" } as const;
  assert.deepEqual(scoreFind("kissa", [], letter, 0, END), { points: 8, boosted: true });
  assert.deepEqual(scoreFind("sika", [], letter, 0, END), { points: 4, boosted: false });
});
