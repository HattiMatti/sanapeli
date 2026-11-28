import type { GameState } from "../../shared/protocol.ts";

export type SoundCue = "join" | "results" | "countdown" | "go" | "word" | "timeUp" | `tick${number}`;

export interface SoundSnapshot {
  playerIds: Set<string>;
  wordCount: number;
  phase: GameState["phase"];
  round: number;
  beforeStart: boolean;
  ended: boolean;
  second: number;
}

export function snapshot(state: GameState, now: number): SoundSnapshot {
  const playing = state.phase === "playing";
  const beforeStart = playing && now < state.startsAt;
  return {
    playerIds: new Set(state.players.map((player) => player.id)),
    wordCount: state.players.reduce((sum, player) => sum + player.wordCount, 0),
    phase: state.phase,
    round: state.round,
    beforeStart,
    ended: playing && now >= state.endsAt,
    second: playing ? Math.ceil(((beforeStart ? state.startsAt : state.endsAt) - now) / 1000) : 0,
  };
}

/** Sounds for whatever changed between two consecutive renders of the host screen. */
export function soundCues(previous: SoundSnapshot, current: SoundSnapshot): SoundCue[] {
  const cues: SoundCue[] = [];
  if ([...current.playerIds].some((id) => !previous.playerIds.has(id))) cues.push("join");
  if (current.phase === "results" && previous.phase !== "results") cues.push("results");
  if (current.phase !== "playing") return cues;

  const newRound = current.round !== previous.round || previous.phase !== "playing";
  if (current.beforeStart) {
    if (newRound || current.second !== previous.second) cues.push("countdown");
    return cues;
  }
  if (newRound) return cues;
  if (previous.beforeStart) cues.push("go");
  if (current.wordCount > previous.wordCount) cues.push("word");
  if (current.ended && !previous.ended) cues.push("timeUp");
  else if (!current.ended && current.second <= 10 && current.second !== previous.second) cues.push(`tick${current.second}`);
  return cues;
}
