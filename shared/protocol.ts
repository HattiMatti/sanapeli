import type { Board, GameSettings } from "./rules.ts";

export type Phase = "lobby" | "playing" | "results";

export interface PlayerSummary {
  id: string;
  name: string;
  connected: boolean;
  total: number;
  wordCount: number;
  /** Letters in the player's latest word this round, 0 before the first find. The word stays secret until results. */
  lastWordLength: number;
}

export interface FoundWord {
  word: string;
  points: number;
}

export interface ResultWord extends FoundWord {
  shared: boolean;
}

export interface PlayerResult {
  id: string;
  name: string;
  score: number;
  total: number;
  words: ResultWord[];
}

/** Ties share an award, so every award can have several winners. Null when nobody found a word. */
export interface RoundAwards {
  mostWords: { count: number; winners: { id: string; name: string }[] } | null;
  longestWord: { length: number; winners: { id: string; name: string; word: string }[] } | null;
}

export interface RoundResults {
  round: number;
  players: PlayerResult[];
  awards: RoundAwards;
  missed: string[];
  possibleCount: number;
}

export interface GameState {
  phase: Phase;
  round: number;
  board: Board | null;
  /** Server timestamps in ms. Input opens at startsAt and closes at endsAt. */
  startsAt: number;
  endsAt: number;
  players: PlayerSummary[];
  you: { id: string; words: FoundWord[] } | null;
  results: RoundResults | null;
  /** The mode for the current round, or the next one between rounds. */
  settings: GameSettings;
  joinUrl: string;
}

export type RejectReason = "not-playing" | "invalid-path" | "too-short" | "not-a-word" | "already-found";

export type SubmitResult =
  | { ok: true; word: string; points: number }
  | { ok: false; word: string; reason: RejectReason };

export type ClientMessage =
  | { type: "join"; playerId: string; name: string }
  | { type: "watch" }
  | { type: "start" }
  | { type: "settings"; settings: GameSettings }
  | { type: "submit"; path: number[] }
  | { type: "reset-scores" };

export type ServerMessage =
  /** `buildId` changes whenever the client is rebuilt, so open pages know to reload. */
  | { type: "state"; state: GameState; serverNow: number; buildId: string }
  | { type: "submitted"; result: SubmitResult };
