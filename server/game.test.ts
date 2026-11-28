import { test } from "node:test";
import assert from "node:assert/strict";
import { COUNTDOWN_MS, DEFAULT_SETTINGS } from "../shared/rules.ts";
import { Dictionary } from "./dictionary.ts";
import { Game, cleanName, type Clock } from "./game.ts";

const ROUND_MS = DEFAULT_SETTINGS.seconds * 1000;

// t a l o
// k i s s
// u u a u
// u u u u
const BOARD = "talokissuuauuuuu".split("");
const TALO = [0, 1, 2, 3];
const TALI = [0, 1, 2, 5];
const KISSA = [4, 5, 6, 7, 10];
const KISU = [4, 5, 6, 9];

function fakeClock() {
  let now = 1_000_000;
  let pending: { at: number; callback: () => void } | null = null;
  const clock: Clock = {
    now: () => now,
    setTimeout: (callback, ms) => (pending = { at: now + ms, callback }),
    clearTimeout: () => (pending = null),
  };
  return {
    clock,
    advance(ms: number) {
      now += ms;
      if (pending && pending.at <= now) {
        const { callback } = pending;
        pending = null;
        callback();
      }
    },
  };
}

function setup() {
  const time = fakeClock();
  const game = new Game(new Dictionary(["talo", "tali", "kissa", "kisu"]), () => {}, time.clock);
  game.join("a", "Aino");
  game.join("b", "Bertta");
  game.start(BOARD);
  return { game, time };
}

test("no submissions during the countdown", () => {
  const { game } = setup();
  assert.deepEqual(game.submit("a", TALO), { ok: false, word: "", reason: "not-playing" });
});

test("submissions are validated", () => {
  const { game, time } = setup();
  time.advance(COUNTDOWN_MS);
  assert.deepEqual(game.submit("a", TALO), { ok: true, word: "talo", points: 4 });
  assert.equal(game.submit("a", TALO).ok, false);
  assert.deepEqual(game.submit("a", [0, 1]), { ok: false, word: "ta", reason: "too-short" });
  assert.deepEqual(game.submit("a", [0, 2]), { ok: false, word: "", reason: "invalid-path" });
  assert.deepEqual(game.submit("a", [1, 2, 3]), { ok: false, word: "alo", reason: "not-a-word" });
});

test("shared words score one point and totals carry over", () => {
  const { game, time } = setup();
  time.advance(COUNTDOWN_MS);
  game.submit("a", TALO);
  game.submit("a", KISSA);
  game.submit("b", KISSA);
  game.submit("b", TALI);
  time.advance(ROUND_MS);
  assert.equal(game.submit("b", KISU).ok, true, "accepted within the late grace period");
  time.advance(1_000);

  assert.equal(game.phase, "results");
  const byName = new Map(game.results!.players.map((player) => [player.name, player]));
  assert.equal(byName.get("Bertta")!.score, 9);
  assert.deepEqual(
    byName.get("Aino")!.words.map((word) => [word.word, word.points, word.shared]),
    [["talo", 4, false], ["kissa", 1, true]],
  );
  assert.equal(game.submit("a", KISU).ok, false);
  assert.deepEqual(game.results!.awards, {
    mostWords: { count: 3, winners: [{ id: "b", name: "Bertta" }] },
    longestWord: {
      length: 5,
      winners: [
        { id: "a", name: "Aino", word: "kissa" },
        { id: "b", name: "Bertta", word: "kissa" },
      ],
    },
  });

  game.start(BOARD);
  assert.equal(game.players.get("a")!.total, 5);
  assert.equal(game.players.get("a")!.words.length, 0);
});

test("settings change only between rounds and set the minimum word length", () => {
  const time = fakeClock();
  const game = new Game(new Dictionary(["talo", "tali", "kissa", "kisu", "tai"]), () => {}, time.clock);
  game.join("a", "Aino");

  game.changeSettings({ size: 5, minLength: 5, seconds: 300 });
  assert.deepEqual(game.settings, { size: 5, minLength: 5, seconds: 300 });
  game.changeSettings({ size: 7, minLength: 5, seconds: 300 });
  assert.deepEqual(game.settings, { size: 5, minLength: 5, seconds: 300 }, "invalid modes are ignored");

  game.changeSettings({ size: 4, minLength: 4, seconds: 60 });
  game.start(BOARD);
  game.changeSettings({ size: 6, minLength: 3, seconds: 180 });
  assert.deepEqual(game.settings, { size: 4, minLength: 4, seconds: 60 }, "no changes during a round");

  time.advance(COUNTDOWN_MS);
  assert.deepEqual(game.submit("a", [0, 1, 5]), { ok: false, word: "tai", reason: "too-short" });
  assert.equal(game.submit("a", TALO).ok, true);
});

test("the round lasts as long as the chosen mode says", () => {
  const time = fakeClock();
  const game = new Game(new Dictionary(["talo"]), () => {}, time.clock);
  game.join("a", "Aino");
  game.changeSettings({ size: 4, minLength: 3, seconds: 60 });
  game.start(BOARD);
  assert.equal(game.endsAt - game.startsAt, 60_000);
  time.advance(COUNTDOWN_MS + 60_000);
  assert.equal(game.phase, "playing", "late submissions still have a moment to arrive");
  time.advance(1_000);
  assert.equal(game.phase, "results");
});

test("generated boards follow the chosen size", () => {
  const game = new Game(new Dictionary(["talo"]), () => {}, fakeClock().clock);
  game.changeSettings({ size: 6, minLength: 3, seconds: 180 });
  game.start();
  assert.equal(game.board!.length, 36);
  assert.equal(game.stateFor(null, "").settings.size, 6);
});

test("tied players share awards; no words means no awards", () => {
  const { game, time } = setup();
  time.advance(COUNTDOWN_MS);
  game.submit("a", TALO);
  game.submit("b", TALI);
  time.advance(ROUND_MS + 1_000);
  assert.deepEqual(game.results!.awards, {
    mostWords: { count: 1, winners: [{ id: "a", name: "Aino" }, { id: "b", name: "Bertta" }] },
    longestWord: {
      length: 4,
      winners: [
        { id: "a", name: "Aino", word: "talo" },
        { id: "b", name: "Bertta", word: "tali" },
      ],
    },
  });

  game.start(BOARD);
  time.advance(COUNTDOWN_MS + ROUND_MS + 1_000);
  assert.deepEqual(game.results!.awards, { mostWords: null, longestWord: null });
});

test("disconnected players without points are dropped when a round starts", () => {
  const { game, time } = setup();
  time.advance(COUNTDOWN_MS + ROUND_MS + 1_000);
  game.join("c", "Cecilia");
  game.setConnected("c", false);
  game.setConnected("b", false);
  game.start(BOARD);
  assert.deepEqual([...game.players.keys()], ["a"]);
});

test("names are trimmed and limited", () => {
  assert.equal(cleanName("  Matti   Meikäläinen  "), "Matti Meikäläine");
  assert.equal(cleanName(""), "Pelaaja");
  assert.equal(cleanName(42), "Pelaaja");
});
