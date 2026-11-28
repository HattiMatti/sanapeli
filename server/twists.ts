import { findPath, type Board } from "../shared/rules.ts";
import { TWIST_TYPES, rushMs, type Twist, type TwistType } from "../shared/twists.ts";
import type { Random } from "./board.ts";

/** A starting letter needs at least this share of the board's words to be worth aiming for. */
const MIN_LETTER_SHARE = 0.08;
/** The golden tile goes on a cell that at least this share of the words pass through. */
const MIN_GOLDEN_SHARE = 0.1;

function pick<T>(items: T[], random: Random): T {
  return items[Math.floor(random() * items.length)];
}

function goldenCell(board: Board, words: Set<string>, random: Random): number {
  const uses = new Array<number>(board.length).fill(0);
  for (const word of words) for (const cell of findPath(board, word) ?? []) uses[cell]++;
  const busiest = Math.max(...uses);
  const good = uses.flatMap((count, cell) => (count > 0 && count >= words.size * MIN_GOLDEN_SHARE ? [cell] : []));
  if (good.length > 0) return pick(good, random);
  return busiest > 0 ? uses.indexOf(busiest) : Math.floor(random() * board.length);
}

/** Secret words are this long when the board allows: hard to stumble on, still findable. */
const SECRET_LENGTH = 6;
const SECRET_LENGTH_SPREAD = 2;

/** A hidden word for a party round, longer than the shortest allowed; null if the board has none. */
export function pickSecret(words: Set<string>, minLength: number, random: Random = Math.random): string | null {
  const longest = Math.max(0, ...[...words].map((word) => word.length));
  const shortest = Math.max(minLength + 1, Math.min(SECRET_LENGTH, longest));
  const candidates = [...words].filter((word) => word.length >= shortest && word.length <= shortest + SECRET_LENGTH_SPREAD);
  return candidates.length > 0 ? pick(candidates.sort(), random) : null;
}

function startingLetter(words: Set<string>, random: Random): string | null {
  const starts = new Map<string, number>();
  for (const word of words) starts.set(word[0], (starts.get(word[0]) ?? 0) + 1);
  const letters = [...starts].filter(([, count]) => count >= Math.max(3, words.size * MIN_LETTER_SHARE)).map(([letter]) => letter);
  return letters.length > 0 ? pick(letters, random) : null;
}

/**
 * A twist for the next party round from the `allowed` kinds, not the same kind twice in a row
 * unless it's the only one. A board without a good starting letter gets another allowed kind.
 */
export function pickTwist(
  board: Board,
  words: Set<string>,
  roundMs: number,
  previous: TwistType | null,
  allowed: TwistType[] = TWIST_TYPES,
  random: Random = Math.random,
): Twist | null {
  if (allowed.length === 0) return null;
  const build = (type: TwistType): Twist | null => {
    if (type === "rush") return { type, ms: rushMs(roundMs) };
    if (type === "golden") return { type, cell: goldenCell(board, words, random) };
    const letter = startingLetter(words, random);
    return letter ? { type, letter } : null;
  };
  const fresh = allowed.filter((type) => type !== previous);
  const first = pick(fresh.length > 0 ? fresh : allowed, random);
  for (const type of [first, ...allowed.filter((type) => type !== first)]) {
    const twist = build(type);
    if (twist) return twist;
  }
  return null;
}
