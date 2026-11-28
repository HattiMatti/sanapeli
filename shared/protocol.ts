import type { Board, GameSettings } from "./rules.ts";
import type { Twist } from "./twists.ts";

export type Phase = "lobby" | "playing" | "results";

export interface PlayerSummary {
  id: string;
  name: string;
  /** One of AVATAR_EMOJIS, or "" to show the name's initial. */
  emoji: string;
  connected: boolean;
  /** Tapped "ready" in the lobby; cleared when a round starts. */
  ready: boolean;
  total: number;
  wordCount: number;
  /** Letters in the player's latest word this round, 0 before the first find. The word stays secret until results. */
  lastWordLength: number;
  /** Whether the latest word got the round's twist bonus. */
  lastWordBoosted: boolean;
}

export interface FoundWord {
  word: string;
  points: number;
  boosted: boolean;
}

export interface ResultWord extends FoundWord {
  shared: boolean;
  path: number[];
}

export interface PlayerResult {
  id: string;
  name: string;
  emoji: string;
  score: number;
  total: number;
  words: ResultWord[];
}

/** Ties share an award, so every award can have several winners. Null when nobody found a word. */
export interface RoundAwards {
  mostWords: { count: number; winners: { id: string; name: string }[] } | null;
  longestWord: { length: number; winners: { id: string; name: string; word: string }[] } | null;
}

/** Progress of a party game night that ends after a set number of rounds. */
export interface NightStatus {
  round: number;
  of: number;
  final: boolean;
  /** Highest totals once the night is over; empty before that. */
  champions: { id: string; name: string; emoji: string; total: number }[];
  longestWord: { id: string; name: string; word: string } | null;
}

export interface RoundResults {
  round: number;
  players: PlayerResult[];
  awards: RoundAwards;
  missed: string[];
  possibleCount: number;
  twist: Twist | null;
  /** The longest word nobody found, for the party results show. */
  bestMissed: { word: string; path: number[] } | null;
  /** Server timestamps of the party results show. Phones wait for it; null in classic rounds. */
  reveal: { startsAt: number; endsAt: number } | null;
  night: NightStatus | null;
}

export interface GameState {
  phase: Phase;
  round: number;
  board: Board | null;
  /** Server timestamps in ms. Input opens at startsAt and closes at endsAt. */
  startsAt: number;
  endsAt: number;
  twist: Twist | null;
  /** The current or last round of a game night; null outside one. */
  night: { round: number; of: number } | null;
  players: PlayerSummary[];
  you: { id: string; words: FoundWord[] } | null;
  results: RoundResults | null;
  /** The mode for the current round, or the next one between rounds. */
  settings: GameSettings;
  joinUrl: string;
}

export type RejectReason = "not-playing" | "invalid-path" | "too-short" | "not-a-word" | "already-found";

export type SubmitResult =
  | { ok: true; word: string; points: number; boosted: boolean }
  | { ok: false; word: string; reason: RejectReason };

export type ClientMessage =
  | { type: "join"; playerId: string; name: string; emoji?: string }
  | { type: "watch" }
  | { type: "ready"; ready: boolean }
  | { type: "start" }
  | { type: "settings"; settings: GameSettings }
  | { type: "submit"; path: number[] }
  | { type: "skip-reveal" }
  | { type: "reset-scores" };

export type ServerMessage =
  /** `buildId` changes whenever the client is rebuilt, so open pages know to reload. */
  | { type: "state"; state: GameState; serverNow: number; buildId: string }
  | { type: "submitted"; result: SubmitResult };
