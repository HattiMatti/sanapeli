import { MIN_WORD_LENGTH, neighbors, type Board } from "../shared/rules.ts";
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

const neighborCache = new Map<number, number[][]>();
function neighborTable(size: number): number[][] {
  let table = neighborCache.get(size);
  if (!table) {
    table = Array.from({ length: size * size }, (_, cell) => neighbors(cell, size));
    neighborCache.set(size, table);
  }
  return table;
}

function randomLetter(random: Random): string {
  let roll = random() * TOTAL_WEIGHT;
  for (const letter of LETTERS) {
    roll -= LETTER_WEIGHTS[letter];
    if (roll < 0) return letter;
  }
  return LETTERS[LETTERS.length - 1];
}

/** The limits were tuned on 16-cell boards and scale with the cell count. */
function isBalanced(board: Board): boolean {
  const scale = board.length / 16;
  const vowels = board.filter((letter) => VOWELS.has(letter)).length;
  if (vowels < Math.round(6 * scale) || vowels > Math.round(9 * scale)) return false;
  if (board.filter((letter) => RARE.has(letter)).length > Math.max(1, Math.floor(scale))) return false;
  const counts = new Map<string, number>();
  for (const letter of board) counts.set(letter, (counts.get(letter) ?? 0) + 1);
  for (const [letter, count] of counts) {
    if (count > Math.ceil((COMMON.has(letter) ? 3 : 2) * scale)) return false;
  }
  return true;
}

export function randomBoard(size = 4, random: Random = Math.random): Board {
  for (;;) {
    const board = Array.from({ length: size * size }, () => randomLetter(random));
    if (isBalanced(board)) return board;
  }
}

/** Every dictionary word of at least `minLength` letters that can be traced on the board. */
export function solve(board: Board, dictionary: Dictionary, minLength = MIN_WORD_LENGTH): Set<string> {
  const size = Math.round(Math.sqrt(board.length));
  const table = neighborTable(size);
  const found = new Set<string>();
  const used = new Array<boolean>(board.length).fill(false);

  function visit(cell: number, node: TrieNode, prefix: string): void {
    const next = node.children.get(board[cell]);
    if (!next) return;
    const word = prefix + board[cell];
    if (next.isWord && word.length >= minLength) found.add(word);
    used[cell] = true;
    for (const neighbor of table[cell]) {
      if (!used[neighbor]) visit(neighbor, next, word);
    }
    used[cell] = false;
  }

  for (let cell = 0; cell < board.length; cell++) visit(cell, dictionary.root, "");
  return found;
}

/** About the 75th percentile of findable words on random boards, so boards are never thin. */
const TARGET_WORDS: Record<number, Record<number, number>> = {
  4: { 3: 80, 4: 60, 5: 35 },
  5: { 3: 150, 4: 130, 5: 75 },
  6: { 3: 240, 4: 220, 5: 150 },
};

export function targetWordCount(size: number, minLength: number): number {
  return TARGET_WORDS[size]?.[minLength] ?? 80;
}

interface GenerateOptions {
  size?: number;
  minLength?: number;
  minWords?: number;
  attempts?: number;
  random?: Random;
}

/** A balanced board with at least `minWords` findable words, or the best of `attempts` tries. */
export function generateBoard(
  dictionary: Dictionary,
  { size = 4, minLength = MIN_WORD_LENGTH, minWords, attempts = 300, random = Math.random }: GenerateOptions = {},
): { board: Board; words: Set<string> } {
  minWords ??= targetWordCount(size, minLength);
  let best: { board: Board; words: Set<string> } | undefined;
  for (let i = 0; i < attempts; i++) {
    const board = randomBoard(size, random);
    const words = solve(board, dictionary, minLength);
    if (!best || words.size > best.words.size) best = { board, words };
    if (words.size >= minWords) break;
  }
  return best!;
}
