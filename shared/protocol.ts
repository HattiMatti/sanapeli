import type { Board, GameSettings, TeamId } from "./rules.ts";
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
  /** Set while Joukkueet is on. */
  team: TeamId | null;
}

export interface FoundWord {
  word: string;
  points: number;
  boosted: boolean;
  /** The round's secret word, found first by this player; `points` include the bonus. */
  secret: boolean;
}

export interface SecretFinder {
  id: string;
  name: string;
  emoji: string;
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
  team: TeamId | null;
  words: ResultWord[];
}

export interface TeamTally {
  id: TeamId;
  /** Points this round. */
  score: number;
  /** Night total, the sum of the side's personal totals. */
  total: number;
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
  /** Both sides during a team night, in Punaiset then Siniset order. */
  teams: { id: TeamId; total: number }[] | null;
}

export interface RoundResults {
  round: number;
  players: PlayerResult[];
  /** Round and night totals per side, or null when the round was not played in teams. */
  teams: TeamTally[] | null;
  awards: RoundAwards;
  missed: string[];
  possibleCount: number;
  twist: Twist | null;
  /** The longest word nobody found, for the party results show. */
  bestMissed: { word: string; path: number[] } | null;
  /** The party round's hidden word, now revealed. */
  secret: { word: string; path: number[]; foundBy: SecretFinder | null } | null;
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
  /** Only the length of the party round's secret word is public until the results. */
  secret: { length: number; foundBy: SecretFinder | null } | null;
  /** The current or last round of a game night; null outside one. */
  night: { round: number; of: number } | null;
  players: PlayerSummary[];
  you: { id: string; words: FoundWord[] } | null;
  results: RoundResults | null;
  /** The mode for the current round, or the next one between rounds. */
  settings: GameSettings;
  /** The player who chooses the mode and starts rounds. Null before anyone has joined. */
  hostId: string | null;
  joinUrl: string;
}

export type RejectReason = "not-playing" | "invalid-path" | "too-short" | "not-a-word" | "already-found";

export type SubmitResult =
  | { ok: true; word: string; points: number; boosted: boolean; secret?: true }
  | { ok: false; word: string; reason: RejectReason };

export type ClientMessage =
  | { type: "join"; playerId: string; name: string; emoji?: string }
  | { type: "watch" }
  | { type: "ready"; ready: boolean }
  | { type: "start" }
  | { type: "settings"; settings: GameSettings }
  | { type: "submit"; path: number[] }
  | { type: "skip-reveal" }
  | { type: "kick"; playerId: string }
  | { type: "host"; playerId: string }
  | { type: "reset-scores" };

export type ServerMessage =
  /** `buildId` changes whenever the client is rebuilt, so open pages know to reload. */
  | { type: "state"; state: GameState; serverNow: number; buildId: string }
  | { type: "submitted"; result: SubmitResult }
  /** The host removed this phone's player; it stops rejoining until the player signs up again. */
  | { type: "kicked" };
