export const BOARD_SIZE = 4;
export const CELL_COUNT = BOARD_SIZE * BOARD_SIZE;
export const MIN_WORD_LENGTH = 3;
export const MAX_WORD_LENGTH = CELL_COUNT;
export const ROUND_MS = 180_000;
export const COUNTDOWN_MS = 3_000;

/** Letters in row-major order, lowercase. */
export type Board = string[];

export function isAdjacent(a: number, b: number): boolean {
  const rowDiff = Math.abs(Math.floor(a / BOARD_SIZE) - Math.floor(b / BOARD_SIZE));
  const colDiff = Math.abs((a % BOARD_SIZE) - (b % BOARD_SIZE));
  return a !== b && rowDiff <= 1 && colDiff <= 1;
}

export function neighbors(cell: number): number[] {
  const result: number[] = [];
  for (let other = 0; other < CELL_COUNT; other++) {
    if (isAdjacent(cell, other)) result.push(other);
  }
  return result;
}

export function isValidPath(path: unknown): path is number[] {
  if (!Array.isArray(path) || path.length === 0 || path.length > CELL_COUNT) return false;
  const seen = new Set<number>();
  for (let i = 0; i < path.length; i++) {
    const cell = path[i];
    if (!Number.isInteger(cell) || cell < 0 || cell >= CELL_COUNT || seen.has(cell)) return false;
    if (i > 0 && !isAdjacent(path[i - 1], cell)) return false;
    seen.add(cell);
  }
  return true;
}

export function wordFromPath(board: Board, path: number[]): string {
  return path.map((cell) => board[cell]).join("");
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
