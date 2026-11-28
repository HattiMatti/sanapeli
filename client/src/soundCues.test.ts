import { test } from "node:test";
import assert from "node:assert/strict";
import type { GameState, PlayerSummary } from "../../shared/protocol.ts";
import { COUNTDOWN_MS, DEFAULT_SETTINGS } from "../../shared/rules.ts";
import { snapshot, soundCues, type SoundCue } from "./soundCues.ts";

const START = 1_000_000;
const STARTS_AT = START + COUNTDOWN_MS;
const ENDS_AT = STARTS_AT + DEFAULT_SETTINGS.seconds * 1000;

function player(id: string, wordCount = 0, lastWordLength = wordCount ? 4 : 0): PlayerSummary {
  return { id, name: id, connected: true, total: 0, wordCount, lastWordLength };
}

function state(phase: GameState["phase"], players: PlayerSummary[], round = 1): GameState {
  return {
    phase,
    round,
    board: null,
    startsAt: STARTS_AT,
    endsAt: ENDS_AT,
    players,
    you: null,
    results: null,
    settings: DEFAULT_SETTINGS,
    joinUrl: "",
  };
}

/** Renders the host every 200 ms like the real screen and collects cues with their time. */
function play(frames: { at: number; state: GameState }[]): string[] {
  const heard: string[] = [];
  let previous = snapshot(frames[0].state, frames[0].at);
  for (const frame of frames.slice(1)) {
    const current = snapshot(frame.state, frame.at);
    soundCues(previous, current).forEach((cue: SoundCue) => heard.push(`${cue}@${(frame.at - START) / 1000}`));
    previous = current;
  }
  return heard;
}

test("a whole round sounds right", () => {
  const frames: { at: number; state: GameState }[] = [
    { at: START - 2000, state: state("lobby", [], 0) },
    { at: START - 1000, state: state("lobby", [player("a")], 0) },
  ];
  for (let at = START; at <= ENDS_AT + 600; at += 200) {
    const words = at > STARTS_AT + 5000 ? 1 : 0;
    frames.push({ at, state: state("playing", [player("a", words)]) });
  }
  frames.push({ at: ENDS_AT + 800, state: state("results", [player("a", 1)]) });

  assert.deepEqual(play(frames), [
    "join@-1",
    "countdown@0",
    "countdown@1",
    "countdown@2",
    "go@3",
    "word@8.2",
    ...[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((second) => `tick${second}@${183 - second}`),
    "timeUp@183",
    "results@183.8",
  ]);
});

test("a long find gets a fanfare instead of the plain word sound", () => {
  const before = snapshot(state("playing", [player("a", 2), player("b", 1)]), STARTS_AT + 60_000);
  const short = snapshot(state("playing", [player("a", 3, 6), player("b", 1)]), STARTS_AT + 60_200);
  const long = snapshot(state("playing", [player("a", 2), player("b", 2, 9)]), STARTS_AT + 60_200);
  assert.deepEqual(soundCues(before, short), ["word"]);
  assert.deepEqual(soundCues(before, long), ["found9"]);
});

test("reconnecting or reloading mid-round stays quiet", () => {
  const midRound = state("playing", [player("a", 4), player("b", 2)]);
  const previous = snapshot(midRound, STARTS_AT + 60_000);
  assert.deepEqual(soundCues(previous, snapshot(midRound, STARTS_AT + 60_200)), []);
});
