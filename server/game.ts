import {
  COUNTDOWN_MS,
  DEFAULT_SETTINGS,
  ROUND_MS,
  boardSize,
  isValidPath,
  isValidSettings,
  scoreWord,
  wordFromPath,
  type Board,
  type GameSettings,
} from "../shared/rules.ts";
import type { GameState, Phase, PlayerSummary, RoundAwards, RoundResults, SubmitResult } from "../shared/protocol.ts";
import { generateBoard } from "./board.ts";
import type { Dictionary } from "./dictionary.ts";

/** Submissions sent just before the buzzer may arrive a little late. */
const LATE_GRACE_MS = 750;
const MAX_NAME_LENGTH = 16;
const MISSED_WORDS_SHOWN = 30;
/** A word more than one player found scores this instead of its length points. */
const SHARED_WORD_POINTS = 1;

export interface Clock {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const systemClock: Clock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

interface Player {
  id: string;
  name: string;
  connected: boolean;
  total: number;
  words: string[];
}

export function cleanName(name: unknown): string {
  const cleaned = typeof name === "string" ? name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH) : "";
  return cleaned || "Pelaaja";
}

export class Game {
  phase: Phase = "lobby";
  round = 0;
  board: Board | null = null;
  startsAt = 0;
  endsAt = 0;
  results: RoundResults | null = null;
  players = new Map<string, Player>();
  /** Fixed for the duration of a round; can be changed in the lobby or on the results screen. */
  settings: GameSettings = { ...DEFAULT_SETTINGS };

  private possibleWords = new Set<string>();
  private roundTimer: unknown = null;
  private dictionary: Dictionary;
  private clock: Clock;
  private onChange: () => void;
  private roundMs: number;

  constructor(dictionary: Dictionary, onChange: () => void = () => {}, clock: Clock = systemClock, roundMs = ROUND_MS) {
    this.dictionary = dictionary;
    this.onChange = onChange;
    this.clock = clock;
    this.roundMs = roundMs;
  }

  join(id: string, name: unknown): void {
    const player = this.players.get(id);
    if (player) {
      player.name = cleanName(name);
      player.connected = true;
    } else {
      this.players.set(id, { id, name: cleanName(name), connected: true, total: 0, words: [] });
    }
    this.onChange();
  }

  setConnected(id: string, connected: boolean): void {
    const player = this.players.get(id);
    if (!player || player.connected === connected) return;
    player.connected = connected;
    this.onChange();
  }

  changeSettings(settings: unknown): void {
    if (this.phase === "playing" || !isValidSettings(settings)) return;
    this.settings = { size: settings.size, minLength: settings.minLength };
    this.onChange();
  }

  start(board?: Board): void {
    if (this.phase === "playing") return;
    for (const player of [...this.players.values()]) {
      if (!player.connected && player.total === 0) this.players.delete(player.id);
      player.words = [];
    }
    if (board) {
      this.board = board;
      this.possibleWords = new Set();
    } else {
      const generated = generateBoard(this.dictionary, this.settings);
      this.board = generated.board;
      this.possibleWords = generated.words;
    }
    this.round++;
    this.phase = "playing";
    this.results = null;
    this.startsAt = this.clock.now() + COUNTDOWN_MS;
    this.endsAt = this.startsAt + this.roundMs;
    this.roundTimer = this.clock.setTimeout(() => this.endRound(), COUNTDOWN_MS + this.roundMs + LATE_GRACE_MS);
    this.onChange();
  }

  submit(id: string, path: unknown): SubmitResult {
    const player = this.players.get(id);
    const now = this.clock.now();
    if (!player || this.phase !== "playing" || !this.board || now < this.startsAt || now > this.endsAt + LATE_GRACE_MS) {
      return { ok: false, word: "", reason: "not-playing" };
    }
    if (!isValidPath(path, boardSize(this.board))) return { ok: false, word: "", reason: "invalid-path" };
    const word = wordFromPath(this.board, path);
    if (word.length < this.settings.minLength) return { ok: false, word, reason: "too-short" };
    if (player.words.includes(word)) return { ok: false, word, reason: "already-found" };
    if (!this.dictionary.has(word)) return { ok: false, word, reason: "not-a-word" };
    player.words.push(word);
    this.onChange();
    return { ok: true, word, points: scoreWord(word) };
  }

  endRound(): void {
    if (this.phase !== "playing") return;
    this.clock.clearTimeout(this.roundTimer);
    this.roundTimer = null;

    const finders = new Map<string, number>();
    for (const player of this.players.values()) {
      for (const word of player.words) finders.set(word, (finders.get(word) ?? 0) + 1);
    }

    const players = [...this.players.values()].map((player) => {
      const words = player.words
        .map((word) => {
          const shared = (finders.get(word) ?? 0) > 1;
          return { word, shared, points: shared ? SHARED_WORD_POINTS : scoreWord(word) };
        })
        .sort((a, b) => b.points - a.points || b.word.length - a.word.length || a.word.localeCompare(b.word, "fi"));
      const score = words.reduce((sum, word) => sum + word.points, 0);
      player.total += score;
      return { id: player.id, name: player.name, score, total: player.total, words };
    });
    players.sort((a, b) => b.score - a.score || b.total - a.total);

    const missed = [...this.possibleWords]
      .filter((word) => !finders.has(word))
      .sort((a, b) => b.length - a.length || a.localeCompare(b, "fi"))
      .slice(0, MISSED_WORDS_SHOWN);

    this.results = { round: this.round, players, awards: this.awards(), missed, possibleCount: this.possibleWords.size };
    this.phase = "results";
    this.onChange();
  }

  private awards(): RoundAwards {
    const players = [...this.players.values()].filter((player) => player.words.length > 0);
    if (players.length === 0) return { mostWords: null, longestWord: null };

    const count = Math.max(...players.map((player) => player.words.length));
    const mostWords = {
      count,
      winners: players.filter((player) => player.words.length === count).map(({ id, name }) => ({ id, name })),
    };

    const longestOf = (player: Player) =>
      player.words.reduce((longest, word) => (word.length > longest.length ? word : longest), "");
    const length = Math.max(...players.map((player) => longestOf(player).length));
    const longestWord = {
      length,
      winners: players
        .filter((player) => longestOf(player).length === length)
        .map((player) => ({ id: player.id, name: player.name, word: longestOf(player) })),
    };

    return { mostWords, longestWord };
  }

  resetScores(): void {
    if (this.phase === "playing") return;
    for (const player of this.players.values()) player.total = 0;
    this.round = 0;
    this.results = null;
    this.phase = "lobby";
    this.onChange();
  }

  stateFor(playerId: string | null, joinUrl: string): GameState {
    const players: PlayerSummary[] = [...this.players.values()].map((player) => ({
      id: player.id,
      name: player.name,
      connected: player.connected,
      total: player.total,
      wordCount: player.words.length,
      lastWordLength: player.words.at(-1)?.length ?? 0,
    }));
    const you = playerId ? this.players.get(playerId) : undefined;
    return {
      phase: this.phase,
      round: this.round,
      board: this.board,
      startsAt: this.startsAt,
      endsAt: this.endsAt,
      players,
      you: you ? { id: you.id, words: you.words.map((word) => ({ word, points: scoreWord(word) })) } : null,
      results: this.results,
      settings: this.settings,
      joinUrl,
    };
  }
}
