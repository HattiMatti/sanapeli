import { test } from "node:test";
import assert from "node:assert/strict";
import { COUNTDOWN_MS, DEFAULT_SETTINGS, type GameSettings } from "../shared/rules.ts";
import { SECRET_BONUS, type Twist } from "../shared/twists.ts";
import { Dictionary } from "./dictionary.ts";
import { Game, cleanName, type Clock } from "./game.ts";

const ROUND_MS = DEFAULT_SETTINGS.seconds * 1000;
const CLASSIC = { ...DEFAULT_SETTINGS, style: "classic" } as const;
const PARTY = { ...DEFAULT_SETTINGS, style: "party" } as const;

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

function setup(settings: GameSettings = CLASSIC, twist?: Twist | null, secret?: string | null) {
  const time = fakeClock();
  const game = new Game(new Dictionary(["talo", "tali", "kissa", "kisu"]), () => {}, time.clock);
  game.join("a", "Aino");
  game.join("b", "Bertta");
  game.changeSettings(settings);
  game.start(BOARD, twist, secret);
  return { game, time };
}

test("no submissions during the countdown", () => {
  const { game } = setup();
  assert.deepEqual(game.submit("a", TALO), { ok: false, word: "", reason: "not-playing" });
});

test("submissions are validated", () => {
  const { game, time } = setup();
  time.advance(COUNTDOWN_MS);
  assert.deepEqual(game.submit("a", TALO), { ok: true, word: "talo", points: 4, boosted: false });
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
  assert.equal(game.players.get("a")!.finds.length, 0);
});

test("settings change only between rounds and set the minimum word length", () => {
  const time = fakeClock();
  const game = new Game(new Dictionary(["talo", "tali", "kissa", "kisu", "tai"]), () => {}, time.clock);
  game.join("a", "Aino");

  game.changeSettings({ ...CLASSIC, size: 5, minLength: 5, seconds: 300 });
  assert.deepEqual(game.settings, { ...CLASSIC, size: 5, minLength: 5, seconds: 300 });
  game.changeSettings({ ...CLASSIC, size: 7, minLength: 5, seconds: 300 });
  assert.deepEqual(game.settings, { ...CLASSIC, size: 5, minLength: 5, seconds: 300 }, "invalid modes are ignored");

  game.changeSettings({ ...CLASSIC, size: 4, minLength: 4, seconds: 60 });
  game.start(BOARD);
  game.changeSettings({ ...CLASSIC, size: 6, minLength: 3, seconds: 180 });
  assert.deepEqual(game.settings, { ...CLASSIC, size: 4, minLength: 4, seconds: 60 }, "no changes during a round");

  time.advance(COUNTDOWN_MS);
  assert.deepEqual(game.submit("a", [0, 1, 5]), { ok: false, word: "tai", reason: "too-short" });
  assert.equal(game.submit("a", TALO).ok, true);
});

test("the round lasts as long as the chosen mode says", () => {
  const time = fakeClock();
  const game = new Game(new Dictionary(["talo"]), () => {}, time.clock);
  game.join("a", "Aino");
  game.changeSettings({ ...CLASSIC, size: 4, minLength: 3, seconds: 60 });
  game.start(BOARD);
  assert.equal(game.endsAt - game.startsAt, 60_000);
  time.advance(COUNTDOWN_MS + 60_000);
  assert.equal(game.phase, "playing", "late submissions still have a moment to arrive");
  time.advance(1_000);
  assert.equal(game.phase, "results");
});

test("generated boards follow the chosen size", () => {
  const game = new Game(new Dictionary(["talo"]), () => {}, fakeClock().clock);
  game.changeSettings({ ...CLASSIC, size: 6, minLength: 3, seconds: 180 });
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

test("classic rounds have no twist and no results show", () => {
  const { game, time } = setup(CLASSIC);
  assert.equal(game.twist, null);
  time.advance(COUNTDOWN_MS + ROUND_MS + 1_000);
  assert.equal(game.results!.reveal, null);
  assert.equal(game.results!.night, null);
});

test("party twists boost unique words but shared words still score one point", () => {
  const { game, time } = setup(PARTY, { type: "golden", cell: 5 });
  time.advance(COUNTDOWN_MS);
  assert.deepEqual(game.submit("a", TALI), { ok: true, word: "tali", points: 8, boosted: true });
  assert.deepEqual(game.submit("a", TALO), { ok: true, word: "talo", points: 4, boosted: false });
  game.submit("a", KISSA);
  game.submit("b", KISSA);
  assert.equal(game.stateFor(null, "").players[1].lastWordBoosted, true);
  time.advance(ROUND_MS + 1_000);

  const aino = game.results!.players.find((player) => player.id === "a")!;
  assert.deepEqual(
    aino.words.map((word) => [word.word, word.points, word.boosted, word.shared]),
    [["tali", 8, true, false], ["talo", 4, false, false], ["kissa", 1, false, true]],
  );
  assert.deepEqual(aino.words[0].path, TALI);
});

test("party results come with a show that phones wait for, and the host can skip it", () => {
  const { game, time } = setup(PARTY, null);
  time.advance(COUNTDOWN_MS);
  game.submit("a", KISSA);
  time.advance(ROUND_MS + 1_000);
  const reveal = game.results!.reveal!;
  assert.equal(reveal.endsAt > reveal.startsAt, true);
  time.advance(1_000);
  game.skipReveal();
  assert.equal(game.results!.reveal!.endsAt, reveal.startsAt + 1_000);
});

test("a game night counts rounds, crowns a champion and then starts over", () => {
  const { game, time } = setup({ ...PARTY, nightRounds: 3 }, null);
  const playRound = (finds: [string, number[]][]) => {
    time.advance(COUNTDOWN_MS);
    for (const [id, path] of finds) game.submit(id, path);
    time.advance(ROUND_MS + 1_000);
  };

  assert.deepEqual(game.stateFor(null, "").night, { round: 1, of: 3 });
  playRound([["a", TALO]]);
  assert.deepEqual(game.results!.night, {
    round: 1,
    of: 3,
    final: false,
    champions: [],
    longestWord: { id: "a", name: "Aino", word: "talo" },
    teams: null,
  });
  game.start(BOARD, null);
  playRound([["b", KISSA]]);
  game.start(BOARD, null);
  playRound([["a", TALI]]);

  const night = game.results!.night!;
  assert.equal(night.final, true);
  assert.deepEqual(night.champions, [{ id: "a", name: "Aino", emoji: "", total: 8 }]);
  assert.deepEqual(night.longestWord, { id: "b", name: "Bertta", word: "kissa" });

  game.start(BOARD, null);
  assert.deepEqual(game.stateFor(null, "").night, { round: 1, of: 3 }, "a new night begins");
  assert.equal(game.players.get("a")!.total, 0);
});

test("a classic round after a finished night starts from zero too", () => {
  const { game, time } = setup({ ...PARTY, nightRounds: 3 }, null);
  for (let round = 0; round < 3; round++) {
    if (round > 0) game.start(BOARD, null);
    time.advance(COUNTDOWN_MS);
    game.submit("a", TALO);
    time.advance(ROUND_MS + 1_000);
  }
  assert.equal(game.results!.night!.final, true);
  game.changeSettings(CLASSIC);
  game.start(BOARD);
  assert.equal(game.players.get("a")!.total, 0);
  assert.equal(game.stateFor(null, "").night, null);
});

test("changing the night length starts a fresh night", () => {
  const { game, time } = setup({ ...PARTY, nightRounds: 3 }, null);
  time.advance(COUNTDOWN_MS + ROUND_MS + 1_000);
  game.changeSettings({ ...PARTY, nightRounds: 5 });
  game.start(BOARD, null);
  assert.deepEqual(game.stateFor(null, "").night, { round: 1, of: 5 });
});

test("players pick an avatar and get ready in the lobby", () => {
  const game = new Game(new Dictionary(["talo"]), () => {}, fakeClock().clock);
  game.join("a", "Aino", "🦊");
  game.join("b", "Bertta", "<script>");
  game.setReady("a", true);
  const [aino, bertta] = game.stateFor(null, "").players;
  assert.deepEqual([aino.emoji, aino.ready, bertta.emoji, bertta.ready], ["🦊", true, "", false]);
  game.start(BOARD);
  assert.equal(game.stateFor(null, "").players[0].ready, false, "ready resets when the round starts");
  game.setReady("a", true);
  assert.equal(game.players.get("a")!.ready, false, "no readying mid-round");
});

test("a new round from the results waits until every connected player is ready", () => {
  const { game, time } = setup();
  time.advance(COUNTDOWN_MS + ROUND_MS + 1_000);
  assert.equal(game.phase, "results");
  game.setReady("a", true);
  game.requestStart();
  assert.equal(game.phase, "results", "Bertta isn't ready yet");
  game.setConnected("b", false);
  game.requestStart();
  assert.equal(game.phase, "playing", "a player who dropped out doesn't hold the round up");
});

test("the lobby can start a round before everyone is ready", () => {
  const game = new Game(new Dictionary(["talo"]), () => {}, fakeClock().clock);
  game.join("a", "Aino");
  game.requestStart();
  assert.equal(game.phase, "playing");
});

test("the first to find the secret word gets the bonus, even when it is shared", () => {
  const { game, time } = setup(PARTY, null, "kissa");
  assert.deepEqual(game.stateFor(null, "").secret, { length: 5, foundBy: null }, "only the length is public");
  time.advance(COUNTDOWN_MS);
  assert.deepEqual(game.submit("b", KISSA), { ok: true, word: "kissa", points: 5 + SECRET_BONUS, boosted: false, secret: true });
  assert.deepEqual(game.submit("a", KISSA), { ok: true, word: "kissa", points: 5, boosted: false });
  assert.equal(game.stateFor(null, "").secret!.foundBy!.name, "Bertta");
  time.advance(ROUND_MS + 1_000);
  const scores = Object.fromEntries(game.results!.players.map((player) => [player.name, player.score]));
  assert.deepEqual(scores, { Aino: 1, Bertta: 1 + SECRET_BONUS });
  assert.deepEqual(game.results!.secret, { word: "kissa", path: KISSA, foundBy: { id: "b", name: "Bertta", emoji: "" } });
});

test("the host picks which party extras are used", () => {
  const { game, time } = setup({ ...PARTY, extras: [] });
  assert.equal(game.twist, null, "a party round without twists");
  time.advance(COUNTDOWN_MS + ROUND_MS + 1_000);
  game.changeSettings({ ...PARTY, extras: ["secret", "rush"] });
  assert.deepEqual(game.settings.extras, ["rush", "secret"], "kept in a fixed order");
  game.start(BOARD);
  assert.equal(game.stateFor(null, "").twist?.type, "rush");
});

test("classic rounds have no secret word", () => {
  const { game } = setup(CLASSIC, null, "kissa");
  assert.equal(game.stateFor(null, "").secret, null);
});

test("removed players disappear from the game and the results", () => {
  const { game, time } = setup();
  time.advance(COUNTDOWN_MS);
  game.submit("a", TALO);
  time.advance(ROUND_MS + 1_000);
  game.kick("a");
  assert.deepEqual([...game.players.keys()], ["b"]);
  assert.deepEqual(game.results!.players.map((player) => player.id), ["b"]);
  game.join("a", "Aino");
  assert.equal(game.players.get("a")!.total, 0, "joining again starts from zero");
});

test("the first player hosts, and only they can change the mode or pass the role", () => {
  const game = new Game(new Dictionary(["talo"]), () => {}, fakeClock().clock);
  game.join("a", "Aino");
  game.join("b", "Bertta");
  assert.equal(game.stateFor(null, "").hostId, "a");
  assert.equal(game.controls("b"), false);

  game.changeSettings({ ...CLASSIC, size: 6 }, "b");
  assert.equal(game.settings.size, CLASSIC.size, "another player cannot change the mode");
  game.nominate("b", "b");
  assert.equal(game.hostId, "a", "only the host can hand the role over");

  game.nominate("a", "b");
  assert.equal(game.hostId, "b");
  game.changeSettings({ ...CLASSIC, size: 6 }, "b");
  assert.equal(game.settings.size, 6);

  game.kick("b");
  assert.equal(game.hostId, "a", "removing the host passes the role on");
});

test("teams are dealt in join order and a shared word still scores one point each", () => {
  const time = fakeClock();
  const game = new Game(new Dictionary(["talo", "tali", "kissa", "kisu"]), () => {}, time.clock);
  game.join("a", "Aino");
  game.join("b", "Bertta");
  game.changeSettings({ ...CLASSIC, teams: true });
  assert.equal(game.players.get("a")!.team, "a");
  assert.equal(game.players.get("b")!.team, "b");

  game.changeSettings({ ...CLASSIC, teams: true, size: 5 });
  assert.equal(game.players.get("a")!.team, "a", "other settings leave the sides alone");

  game.join("c", "Cecilia");
  assert.equal(game.players.get("c")!.team, "a", "the next player fills the smaller side");

  game.start(BOARD);
  time.advance(COUNTDOWN_MS);
  game.submit("a", TALO);
  game.submit("a", KISSA);
  game.submit("b", KISSA);
  game.submit("b", TALI);
  game.submit("b", KISU);
  time.advance(ROUND_MS + 1_000);

  const tally = new Map(game.results!.teams!.map((team) => [team.id, team.score]));
  assert.equal(tally.get("a"), 5, "Aino's talo plus the shared kissa");
  assert.equal(tally.get("b"), 9, "Bertta's words, with the shared kissa worth one");
  assert.equal(game.results!.players.find((player) => player.id === "a")!.score, 5);
  assert.equal(game.results!.night, null);
});

test("names are trimmed and limited", () => {
  assert.equal(cleanName("  Matti   Meikäläinen  "), "Matti Meikäläine");
  assert.equal(cleanName(""), "Pelaaja");
  assert.equal(cleanName(42), "Pelaaja");
});
