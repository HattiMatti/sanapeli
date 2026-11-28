import type { GameState, PlayerSummary } from "../../shared/protocol.ts";
import { isRushOn } from "../../shared/twists.ts";

/** Finds at least this long get a fanfare and an announcement on the host screen. */
export const BIG_FIND_LENGTH = 7;

export type SoundCue =
  | "join"
  | "results"
  | "countdown"
  | "drumroll"
  | "go"
  | "word"
  | "rush"
  | "fanfare"
  | "timeUp"
  | `tick${number}`
  | `found${number}`;

export interface SoundSnapshot {
  players: PlayerSummary[];
  wordCount: number;
  phase: GameState["phase"];
  round: number;
  party: boolean;
  beforeStart: boolean;
  rush: boolean;
  secretFound: boolean;
  ended: boolean;
  second: number;
}

export interface Find {
  player: PlayerSummary;
  length: number;
}

/** Players whose word count grew between two consecutive states, with the length of their latest word. */
export function newFinds(previous: PlayerSummary[], current: PlayerSummary[]): Find[] {
  const before = new Map(previous.map((player) => [player.id, player.wordCount]));
  return current
    .filter((player) => player.wordCount > (before.get(player.id) ?? 0))
    .map((player) => ({ player, length: player.lastWordLength }));
}

export function snapshot(state: GameState, now: number): SoundSnapshot {
  const playing = state.phase === "playing";
  const beforeStart = playing && now < state.startsAt;
  return {
    players: state.players,
    wordCount: state.players.reduce((sum, player) => sum + player.wordCount, 0),
    phase: state.phase,
    round: state.round,
    party: state.settings.style === "party",
    beforeStart,
    rush: playing && isRushOn(state.twist, now, state.endsAt),
    secretFound: playing && !!state.secret?.foundBy,
    ended: playing && now >= state.endsAt,
    second: playing ? Math.ceil(((beforeStart ? state.startsAt : state.endsAt) - now) / 1000) : 0,
  };
}

/** Sounds for whatever changed between two consecutive renders of the host screen. */
export function soundCues(previous: SoundSnapshot, current: SoundSnapshot): SoundCue[] {
  const cues: SoundCue[] = [];
  const knownIds = new Set(previous.players.map((player) => player.id));
  if (current.players.some((player) => !knownIds.has(player.id))) cues.push("join");
  // The party results show plays its own sounds.
  if (current.phase === "results" && previous.phase !== "results" && !current.party) cues.push("results");
  if (current.phase !== "playing") return cues;

  const newRound = current.round !== previous.round || previous.phase !== "playing";
  if (current.beforeStart) {
    if (newRound && current.party) cues.push("drumroll");
    if (newRound || current.second !== previous.second) cues.push("countdown");
    return cues;
  }
  if (newRound) return cues;
  if (previous.beforeStart) cues.push("go");
  const longest = Math.max(0, ...newFinds(previous.players, current.players).map((find) => find.length));
  if (current.secretFound && !previous.secretFound) cues.push("fanfare");
  else if (longest >= BIG_FIND_LENGTH) cues.push(`found${longest}`);
  else if (current.wordCount > previous.wordCount) cues.push("word");
  if (current.rush && !previous.rush) cues.push("rush");
  if (current.ended && !previous.ended) cues.push("timeUp");
  else if (!current.ended && current.second <= 10 && current.second !== previous.second) cues.push(`tick${current.second}`);
  return cues;
}
