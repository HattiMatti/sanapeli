import { CELL_COUNT, MIN_WORD_LENGTH, neighbors, type Board } from "../shared/rules.ts";
import type { Dictionary, TrieNode } from "./dictionary.ts";

export type Random = () => number;

// Approximate letter frequencies in Finnish text, in percent.
const LETTER_WEIGHTS: Record<string, number> = {
  a: 12.2, i: 10.8, t: 8.8, n: 8.8, e: 8.0, s: 7.9, l: 5.8, o: 5.6, k: 5.2, u: 5.1,
  ä: 3.6, m: 3.3, r: 2.9, v: 2.5, j: 2.0, h: 1.9, y: 1.9, p: 1.8, d: 1.0, ö: 0.4,
  g: 0.2, b: 0.2, f: 0.2,
};
const VOWELS = new Set(["a", "e", "i", "o", "u", "y", "ä", "ö"]);
const RARE = new Set(["d", "ö", "g", "b", "f"]);
const COMMON = new Set(["a", "i", "t", "n", "e", "s"]);

const LETTERS = Object.keys(LETTER_WEIGHTS);
const TOTAL_WEIGHT = LETTERS.reduce((sum, letter) => sum + LETTER_WEIGHTS[letter], 0);
const NEIGHBORS = Array.from({ length: CELL_COUNT }, (_, cell) => neighbors(cell));

function randomLetter(random: Random): string {
  let roll = random() * TOTAL_WEIGHT;
  for (const letter of LETTERS) {
    roll -= LETTER_WEIGHTS[letter];
    if (roll < 0) return letter;
  }
  return LETTERS[LETTERS.length - 1];
}

function isBalanced(board: Board): boolean {
  const vowels = board.filter((letter) => VOWELS.has(letter)).length;
  if (vowels < 6 || vowels > 9) return false;
  if (board.filter((letter) => RARE.has(letter)).length > 1) return false;
  const counts = new Map<string, number>();
  for (const letter of board) counts.set(letter, (counts.get(letter) ?? 0) + 1);
  for (const [letter, count] of counts) {
    if (count > (COMMON.has(letter) ? 3 : 2)) return false;
  }
  return true;
}

export function randomBoard(random: Random = Math.random): Board {
  for (;;) {
    const board = Array.from({ length: CELL_COUNT }, () => randomLetter(random));
    if (isBalanced(board)) return board;
  }
}

/** Every dictionary word that can be traced on the board. */
export function solve(board: Board, dictionary: Dictionary): Set<string> {
  const found = new Set<string>();
  const used = new Array<boolean>(CELL_COUNT).fill(false);

  function visit(cell: number, node: TrieNode, prefix: string): void {
    const next = node.children.get(board[cell]);
    if (!next) return;
    const word = prefix + board[cell];
    if (next.isWord && word.length >= MIN_WORD_LENGTH) found.add(word);
    used[cell] = true;
    for (const neighbor of NEIGHBORS[cell]) {
      if (!used[neighbor]) visit(neighbor, next, word);
    }
    used[cell] = false;
  }

  for (let cell = 0; cell < CELL_COUNT; cell++) visit(cell, dictionary.root, "");
  return found;
}

/** A balanced board with at least `minWords` findable words, or the best of `attempts` tries. */
export function generateBoard(
  dictionary: Dictionary,
  { minWords = 80, attempts = 300, random = Math.random }: { minWords?: number; attempts?: number; random?: Random } = {},
): { board: Board; words: Set<string> } {
  let best: { board: Board; words: Set<string> } | undefined;
  for (let i = 0; i < attempts; i++) {
    const board = randomBoard(random);
    const words = solve(board, dictionary);
    if (!best || words.size > best.words.size) best = { board, words };
    if (words.size >= minWords) break;
  }
  return best!;
}
