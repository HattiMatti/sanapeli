import { findPath, type Board } from "../shared/rules.ts";
import { rushMs, type Twist, type TwistType } from "../shared/twists.ts";
import type { Random } from "./board.ts";

const TWIST_TYPES: TwistType[] = ["golden", "rush", "letter"];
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

/** A twist for the next party round, never the same kind twice in a row. */
export function pickTwist(
  board: Board,
  words: Set<string>,
  roundMs: number,
  previous: TwistType | null,
  random: Random = Math.random,
): Twist {
  const type = pick(
    TWIST_TYPES.filter((option) => option !== previous),
    random,
  );
  if (type === "rush") return { type, ms: rushMs(roundMs) };
  if (type === "letter") {
    const starts = new Map<string, number>();
    for (const word of words) starts.set(word[0], (starts.get(word[0]) ?? 0) + 1);
    const letters = [...starts].filter(([, count]) => count >= Math.max(3, words.size * MIN_LETTER_SHARE)).map(([letter]) => letter);
    if (letters.length > 0) return { type, letter: pick(letters, random) };
  }
  return { type: "golden", cell: goldenCell(board, words, random) };
}
