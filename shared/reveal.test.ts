import { test } from "node:test";
import assert from "node:assert/strict";
import type { PlayerResult, RoundResults } from "./protocol.ts";
import { LETTER_MS, RANK_STEP_MS, rankingOrder, revealDuration, revealSteps, stepAt } from "./reveal.ts";

function player(id: string, score: number, total: number, words: string[]): PlayerResult {
  return {
    id,
    name: id,
    emoji: "",
    score,
    total,
    team: null,
    words: words.map((word) => ({ word, points: word.length, boosted: false, shared: false, secret: false, path: [] })),
  };
}

function results(players: PlayerResult[], extra: Partial<RoundResults> = {}): RoundResults {
  return {
    round: 1,
    players,
    awards: {
      mostWords: { count: 2, winners: [{ id: "a", name: "a" }] },
      longestWord: { length: 5, winners: [{ id: "a", name: "a", word: "kissa" }] },
    },
    missed: [],
    possibleCount: 0,
    twist: null,
    bestMissed: { word: "talossa", path: [0, 1, 2, 3, 4, 5, 6] },
    secret: null,
    reveal: null,
    night: null,
    teams: null,
    ...extra,
  };
}

test("the show builds up from the lowest score to the champion", () => {
  const round = results([player("a", 9, 9, ["kissa", "talo"]), player("b", 4, 20, ["talo"]), player("c", 0, 0, [])]);
  const kinds = revealSteps(round).map(({ step }) => (step.kind === "best" ? `best:${step.player.id}:${step.word}` : step.kind));
  assert.deepEqual(kinds, ["intro", "best:b:talo", "best:a:kissa", "award", "award", "missed", "ranking"]);

  const final = results(round.players, {
    night: { round: 3, of: 3, final: true, champions: [], longestWord: null, teams: null },
  });
  const steps = revealSteps(final);
  assert.equal(steps.at(-1)!.step.kind, "champion");
  const ranking = steps.find(({ step }) => step.kind === "ranking")!;
  assert.deepEqual(rankingOrder(final).map((p) => p.id), ["b", "a", "c"], "game nights rank by total");
  assert.equal(ranking.ms >= 3 * RANK_STEP_MS, true);
});

test("steps follow each other without gaps", () => {
  const round = results([player("a", 9, 9, ["kissa"])]);
  const steps = revealSteps(round);
  steps.slice(1).forEach((timed, index) => assert.equal(timed.at, steps[index].at + steps[index].ms));
  const best = steps[1];
  assert.equal(best.ms >= 5 * LETTER_MS, true, "time to trace every letter");

  assert.equal(stepAt(steps, 0)!.timed.step.kind, "intro");
  assert.equal(stepAt(steps, best.at + 10)!.elapsed, 10);
  assert.equal(stepAt(steps, revealDuration(round)), null);
  assert.equal(stepAt(steps, -1), null);
});

test("a found secret word comes before the awards; an unfound one is skipped", () => {
  const players = [player("a", 9, 9, ["kissa"])];
  const kinds = (round: RoundResults) => revealSteps(round).map(({ step }) => step.kind);
  const found = { word: "kissat", path: [4, 5, 6, 7, 10, 11], foundBy: { id: "a", name: "a", emoji: "" } };
  assert.deepEqual(kinds(results(players, { secret: found })), ["intro", "best", "secret", "award", "award", "missed", "ranking"]);
  const unfound = { word: "talossa", path: [0, 1, 2, 3, 4, 5, 6], foundBy: null };
  assert.deepEqual(kinds(results(players, { secret: unfound })), ["intro", "best", "award", "award", "missed", "ranking"]);
});

test("a round nobody played is a short show", () => {
  const round = results([], { awards: { mostWords: null, longestWord: null }, bestMissed: null });
  assert.deepEqual(revealSteps(round).map(({ step }) => step.kind), ["intro"]);
});
