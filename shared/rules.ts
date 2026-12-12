export const BOARD_SIZES = [4, 5, 6] as const;
export const MIN_LENGTH_OPTIONS = [3, 4, 5] as const;
export type BoardSize = (typeof BOARD_SIZES)[number];
export const ROUND_SECONDS_OPTIONS = [60, 120, 180, 300] as const;
/** Classic is the plain game; party adds twists, the results show and game nights. */
export const STYLES = ["classic", "party"] as const;
/** Rounds in a party game night; 0 plays on without an end. */
export const NIGHT_ROUNDS_OPTIONS = [0, 3, 5] as const;
/** Party extras the host can switch on and off: the three twists and the secret word. */
export const PARTY_EXTRAS = ["golden", "rush", "letter", "secret"] as const;
export type PartyExtra = (typeof PARTY_EXTRAS)[number];
export type MinLength = (typeof MIN_LENGTH_OPTIONS)[number];
export type RoundSeconds = (typeof ROUND_SECONDS_OPTIONS)[number];
export type GameStyle = (typeof STYLES)[number];
export type NightRounds = (typeof NIGHT_ROUNDS_OPTIONS)[number];
/** Two sides, dealt in join order. */
export const TEAM_IDS = ["a", "b"] as const;
export type TeamId = (typeof TEAM_IDS)[number];

export function teamName(id: TeamId): string {
  return id === "a" ? "Punaiset" : "Siniset";
}

/** The game mode, chosen between rounds. */
export interface GameSettings {
  size: BoardSize;
  minLength: MinLength;
  seconds: RoundSeconds;
  style: GameStyle;
  nightRounds: NightRounds;
  /** In PARTY_EXTRAS order. Twists take turns among the chosen ones. */
  extras: PartyExtra[];
  /** Players are split into Punaiset and Siniset. Points still belong to each finder. */
  teams: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  size: 4,
  minLength: 3,
  seconds: 180,
  style: "party",
  nightRounds: 0,
  extras: [...PARTY_EXTRAS],
  teams: false,
};

export const AVATAR_EMOJIS = ["🦊", "🐻", "🐸", "🦉", "🐙", "🦄", "🐧", "🐯", "🐼", "🦔", "🐝", "🐢", "🦖", "🐳", "🍄", "🌵"];

/** The shortest word any mode allows; the word list and swipe input use this. */
export const MIN_WORD_LENGTH: number = MIN_LENGTH_OPTIONS[0];
export const MAX_WORD_LENGTH = 36;
export const COUNTDOWN_MS = 3_000;

/** Who has tapped "ready" for the next round. A player who lost their connection doesn't hold the next round up. */
export function readiness<T extends { connected: boolean; ready: boolean }>(players: Iterable<T>): { ready: T[]; waiting: T[]; offline: T[] } {
  const result = { ready: [] as T[], waiting: [] as T[], offline: [] as T[] };
  for (const player of players) {
    if (!player.connected) result.offline.push(player);
    else if (player.ready) result.ready.push(player);
    else result.waiting.push(player);
  }
  return result;
}

/** Letters in row-major order, lowercase. Always square. */
export type Board = string[];

export function boardSize(board: Board): number {
  return Math.round(Math.sqrt(board.length));
}

export function isValidSettings(settings: unknown): settings is GameSettings {
  if (!settings || typeof settings !== "object") return false;
  const { size, minLength, seconds, style, nightRounds, extras, teams } = settings as Record<string, unknown>;
  const offered = (options: readonly unknown[], value: unknown) => options.includes(value);
  return (
    offered(BOARD_SIZES, size) &&
    offered(MIN_LENGTH_OPTIONS, minLength) &&
    offered(ROUND_SECONDS_OPTIONS, seconds) &&
    offered(STYLES, style) &&
    offered(NIGHT_ROUNDS_OPTIONS, nightRounds) &&
    Array.isArray(extras) &&
    extras.every((extra) => offered(PARTY_EXTRAS, extra)) &&
    new Set(extras).size === extras.length &&
    typeof teams === "boolean"
  );
}

export function isAdjacent(a: number, b: number, size: number): boolean {
  const rowDiff = Math.abs(Math.floor(a / size) - Math.floor(b / size));
  const colDiff = Math.abs((a % size) - (b % size));
  return a !== b && rowDiff <= 1 && colDiff <= 1;
}

export function neighbors(cell: number, size: number): number[] {
  const result: number[] = [];
  for (let other = 0; other < size * size; other++) {
    if (isAdjacent(cell, other, size)) result.push(other);
  }
  return result;
}

export function isValidPath(path: unknown, size: number): path is number[] {
  const cellCount = size * size;
  if (!Array.isArray(path) || path.length === 0 || path.length > cellCount) return false;
  const seen = new Set<number>();
  for (let i = 0; i < path.length; i++) {
    const cell = path[i];
    if (!Number.isInteger(cell) || cell < 0 || cell >= cellCount || seen.has(cell)) return false;
    if (i > 0 && !isAdjacent(path[i - 1], cell, size)) return false;
    seen.add(cell);
  }
  return true;
}

export function wordFromPath(board: Board, path: number[]): string {
  return path.map((cell) => board[cell]).join("");
}

/** One way to trace `word` on the board, or null if it can't be traced. */
export function findPath(board: Board, word: string): number[] | null {
  const size = boardSize(board);
  const extend = (path: number[]): number[] | null => {
    if (path.length === word.length) return path;
    const options = path.length === 0 ? board.keys() : neighbors(path[path.length - 1], size);
    for (const cell of options) {
      if (board[cell] !== word[path.length] || path.includes(cell)) continue;
      const found = extend([...path, cell]);
      if (found) return found;
    }
    return null;
  };
  return word ? extend([]) : null;
}

/** Letters past this many earn a bonus. */
export const LONG_WORD_LENGTH = 5;
export const LONG_WORD_BONUS_PER_LETTER = 2;

/**
 * One point per letter, plus a bonus for each letter past the fifth.
 * Words found by more than one player score less; see the server's round scoring.
 */
export function scoreWord(word: string): number {
  if (word.length < MIN_WORD_LENGTH) return 0;
  return word.length + LONG_WORD_BONUS_PER_LETTER * Math.max(0, word.length - LONG_WORD_LENGTH);
}
