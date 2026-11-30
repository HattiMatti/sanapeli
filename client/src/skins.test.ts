import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CYBER_COMBO,
  CYBER_SCORE,
  EGYPT_LONG_WORDS,
  EMPTY_PROGRESS,
  SAMURAI_WINS,
  isUnlocked,
  noteFind,
  noteRound,
} from "./skins.ts";

test("a party streak of five or 200 points opens Kyberverkko", () => {
  const short = noteFind(EMPTY_PROGRESS, { length: 4, score: 40, combo: CYBER_COMBO - 1, party: true });
  assert.equal(isUnlocked(short, "cyber"), false);

  const classic = noteFind(EMPTY_PROGRESS, { length: 4, score: 40, combo: CYBER_COMBO, party: false });
  assert.equal(classic.bestCombo, 0);
  assert.equal(isUnlocked(classic, "cyber"), false);

  const streak = noteFind(EMPTY_PROGRESS, { length: 4, score: 40, combo: CYBER_COMBO, party: true });
  assert.equal(isUnlocked(streak, "cyber"), true);

  const haul = noteFind(EMPTY_PROGRESS, { length: 3, score: CYBER_SCORE, combo: 1, party: false });
  assert.equal(isUnlocked(haul, "cyber"), true);
});

test("one hundred long words open Faaraon aarre", () => {
  let progress = EMPTY_PROGRESS;
  for (let i = 0; i < EGYPT_LONG_WORDS - 1; i++) progress = noteFind(progress, { length: 5, score: 5, combo: 1, party: false });
  assert.equal(isUnlocked(progress, "egypt"), false);
  progress = noteFind(progress, { length: 4, score: 4, combo: 1, party: false });
  assert.equal(progress.longWords, EGYPT_LONG_WORDS - 1);
  progress = noteFind(progress, { length: 6, score: 6, combo: 1, party: false });
  assert.equal(isUnlocked(progress, "egypt"), true);
});

test("ten multiplayer wins open Katanan tie", () => {
  let progress = EMPTY_PROGRESS;
  progress = noteRound(progress, { players: 1, won: true, score: 20 });
  progress = noteRound(progress, { players: 3, won: true, score: 0 });
  progress = noteRound(progress, { players: 3, won: false, score: 8 });
  assert.equal(progress.wins, 0);
  for (let i = 0; i < SAMURAI_WINS; i++) progress = noteRound(progress, { players: 2, won: true, score: 10 });
  assert.equal(isUnlocked(progress, "samurai"), true);
  assert.equal(isUnlocked(progress, "egypt"), false);
});
