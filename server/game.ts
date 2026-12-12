import {
  AVATAR_EMOJIS,
  COUNTDOWN_MS,
  DEFAULT_SETTINGS,
  PARTY_EXTRAS,
  boardSize,
  findPath,
  isValidPath,
  isValidSettings,
  readiness,
  wordFromPath,
  type Board,
  type GameSettings,
  type TeamId,
} from "../shared/rules.ts";
import type {
  GameState,
  NightStatus,
  Phase,
  PlayerResult,
  PlayerSummary,
  RoundAwards,
  RoundResults,
  SecretFinder,
  SubmitResult,
  TeamTally,
} from "../shared/protocol.ts";
import { revealDuration } from "../shared/reveal.ts";
import { SECRET_BONUS, TWIST_TYPES, scoreFind, type Twist } from "../shared/twists.ts";
import { generateBoard } from "./board.ts";
import type { Dictionary } from "./dictionary.ts";
import { pickSecret, pickTwist } from "./twists.ts";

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

interface Find {
  word: string;
  path: number[];
  points: number;
  boosted: boolean;
  secret: boolean;
}

interface Secret {
  word: string;
  path: number[];
  foundBy: SecretFinder | null;
}

interface Player {
  id: string;
  name: string;
  emoji: string;
  connected: boolean;
  ready: boolean;
  total: number;
  team: TeamId | null;
  finds: Find[];
}

export function cleanName(name: unknown): string {
  const cleaned = typeof name === "string" ? name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH) : "";
  return cleaned || "Pelaaja";
}

function cleanEmoji(emoji: unknown): string {
  return typeof emoji === "string" && AVATAR_EMOJIS.includes(emoji) ? emoji : "";
}

export class Game {
  phase: Phase = "lobby";
  round = 0;
  board: Board | null = null;
  startsAt = 0;
  endsAt = 0;
  twist: Twist | null = null;
  secret: Secret | null = null;
  results: RoundResults | null = null;
  players = new Map<string, Player>();
  /** Fixed for the duration of a round; can be changed in the lobby or on the results screen. */
  settings: GameSettings = { ...DEFAULT_SETTINGS };
  /** Round number within the current game night, 0 when no night is under way. */
  nightRound = 0;
  /** The player allowed to choose the mode and start rounds. */
  hostId: string | null = null;

  private nightLongest: NightStatus["longestWord"] = null;
  private possibleWords = new Set<string>();
  private roundTimer: unknown = null;
  private dictionary: Dictionary;
  private clock: Clock;
  private onChange: () => void;

  constructor(dictionary: Dictionary, onChange: () => void = () => {}, clock: Clock = systemClock) {
    this.dictionary = dictionary;
    this.onChange = onChange;
    this.clock = clock;
  }

  private get nightLength(): number {
    return this.settings.style === "party" ? this.settings.nightRounds : 0;
  }

  join(id: string, name: unknown, emoji?: unknown): void {
    const player = this.players.get(id);
    if (player) {
      player.name = cleanName(name);
      player.emoji = cleanEmoji(emoji);
      player.connected = true;
    } else {
      this.players.set(id, {
        id,
        name: cleanName(name),
        emoji: cleanEmoji(emoji),
        connected: true,
        ready: false,
        total: 0,
        team: this.settings.teams ? this.nextTeam() : null,
        finds: [],
      });
    }
    this.ensureHost();
    this.onChange();
  }

  setConnected(id: string, connected: boolean): void {
    const player = this.players.get(id);
    if (!player || player.connected === connected) return;
    player.connected = connected;
    this.onChange();
  }

  /** Removes a player who left or joined twice; their phone has to sign up again to play. */
  kick(id: string): void {
    if (!this.players.delete(id)) return;
    if (this.results) {
      const players = this.results.players.filter((player) => player.id !== id);
      const teams = this.results.teams ? this.talliesFrom(players) : null;
      const night = this.results.night?.teams
        ? {
            ...this.results.night,
            teams: (["a", "b"] as const).map((teamId) => ({
              id: teamId,
              total: players.filter((player) => player.team === teamId).reduce((sum, player) => sum + player.total, 0),
            })),
          }
        : this.results.night;
      this.results = { ...this.results, players, teams, night };
    }
    this.ensureHost();
    this.onChange();
  }

  controls(actorId: string | null): boolean {
    return actorId !== null && actorId === this.hostId;
  }

  /** The current host hands the role to another player. */
  nominate(actorId: string, playerId: string): void {
    if (!this.controls(actorId) || !this.players.has(playerId) || playerId === this.hostId) return;
    this.hostId = playerId;
    this.onChange();
  }

  private ensureHost(): void {
    if (this.hostId && this.players.has(this.hostId)) return;
    const next = [...this.players.values()].find((player) => player.connected) ?? [...this.players.values()][0];
    this.hostId = next?.id ?? null;
  }

  setReady(id: string, ready: unknown): void {
    const player = this.players.get(id);
    if (!player || this.phase === "playing" || typeof ready !== "boolean") return;
    player.ready = ready;
    this.onChange();
  }

  changeSettings(settings: unknown, actorId?: string): void {
    if ((actorId !== undefined && actorId !== this.hostId) || this.phase === "playing" || !isValidSettings(settings)) return;
    const { size, minLength, seconds, style, nightRounds, teams } = settings;
    if (style !== this.settings.style || nightRounds !== this.settings.nightRounds) this.nightRound = 0;
    const enablingTeams = teams && !this.settings.teams;
    const extras = PARTY_EXTRAS.filter((extra) => settings.extras.includes(extra));
    this.settings = { size, minLength, seconds, style, nightRounds, extras, teams };
    if (!teams) {
      for (const player of this.players.values()) player.team = null;
    } else if (enablingTeams) {
      this.dealTeams();
    }
    this.onChange();
  }

  /** Join order: first player Punaiset, second Siniset, and so on. */
  private dealTeams(): void {
    let index = 0;
    for (const player of this.players.values()) {
      player.team = index % 2 === 0 ? "a" : "b";
      index++;
    }
  }

  /** The side with fewer players, Punaiset when the sides are even. */
  private nextTeam(): TeamId {
    const counts = { a: 0, b: 0 };
    for (const player of this.players.values()) {
      if (player.team) counts[player.team]++;
    }
    return counts.a <= counts.b ? "a" : "b";
  }

  /** A start from the results waits until every connected player is ready for the next round. */
  requestStart(): void {
    if (this.phase === "results" && readiness(this.players.values()).waiting.length > 0) return;
    this.start();
  }

  /** `board`, `twist` and `secret` are for tests; normally they are generated. */
  start(board?: Board, twist?: Twist | null, secret?: string | null): void {
    if (this.phase === "playing") return;
    // After a finished night every new round starts from zero, whatever the style.
    if (this.results?.night?.final) this.startNight();
    if (this.nightLength > 0) {
      if (this.nightRound === 0) this.startNight();
      this.nightRound++;
    } else {
      this.nightRound = 0;
    }
    for (const player of [...this.players.values()]) {
      if (!player.connected && player.total === 0) this.players.delete(player.id);
      player.finds = [];
      player.ready = false;
    }
    this.ensureHost();
    if (board) {
      this.board = board;
      this.possibleWords = new Set();
    } else {
      const generated = generateBoard(this.dictionary, this.settings);
      this.board = generated.board;
      this.possibleWords = generated.words;
    }
    const roundMs = this.settings.seconds * 1000;
    const party = this.settings.style === "party";
    const extras: readonly string[] = party ? this.settings.extras : [];
    const twists = TWIST_TYPES.filter((type) => extras.includes(type));
    if (!party) this.twist = null;
    else if (twist !== undefined) this.twist = twist;
    else this.twist = pickTwist(this.board, this.possibleWords, roundMs, this.twist?.type ?? null, twists);
    let secretWord = secret ?? null;
    if (!party) secretWord = null;
    else if (secret === undefined && extras.includes("secret")) secretWord = pickSecret(this.possibleWords, this.settings.minLength);
    const secretPath = secretWord ? findPath(this.board, secretWord) : null;
    this.secret = secretWord && secretPath ? { word: secretWord, path: secretPath, foundBy: null } : null;

    this.round++;
    this.phase = "playing";
    this.results = null;
    this.startsAt = this.clock.now() + COUNTDOWN_MS;
    this.endsAt = this.startsAt + roundMs;
    this.roundTimer = this.clock.setTimeout(() => this.endRound(), COUNTDOWN_MS + roundMs + LATE_GRACE_MS);
    this.onChange();
  }

  private startNight(): void {
    this.nightRound = 0;
    this.nightLongest = null;
    for (const player of this.players.values()) player.total = 0;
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
    if (player.finds.some((find) => find.word === word)) return { ok: false, word, reason: "already-found" };
    if (!this.dictionary.has(word)) return { ok: false, word, reason: "not-a-word" };
    const { points, boosted } = scoreFind(word, path, this.twist, now, this.endsAt);
    const secret = this.secret?.word === word && !this.secret.foundBy;
    if (secret) this.secret!.foundBy = { id: player.id, name: player.name, emoji: player.emoji };
    player.finds.push({ word, path, points, boosted, secret });
    this.onChange();
    return secret ? { ok: true, word, points: points + SECRET_BONUS, boosted, secret } : { ok: true, word, points, boosted };
  }

  endRound(): void {
    if (this.phase !== "playing") return;
    this.clock.clearTimeout(this.roundTimer);
    this.roundTimer = null;

    const finders = new Map<string, number>();
    for (const player of this.players.values()) {
      for (const { word } of player.finds) finders.set(word, (finders.get(word) ?? 0) + 1);
    }

    const players: PlayerResult[] = [...this.players.values()].map((player) => {
      const words = player.finds
        .map(({ word, path, points, boosted, secret }) => {
          const shared = (finders.get(word) ?? 0) > 1;
          const wordPoints = (shared ? SHARED_WORD_POINTS : points) + (secret ? SECRET_BONUS : 0);
          return { word, path, shared, secret, points: wordPoints, boosted: boosted && !shared };
        })
        .sort((a, b) => b.points - a.points || b.word.length - a.word.length || a.word.localeCompare(b.word, "fi"));
      const score = words.reduce((sum, word) => sum + word.points, 0);
      player.total += score;
      return { id: player.id, name: player.name, emoji: player.emoji, team: player.team, score, total: player.total, words };
    });
    players.sort((a, b) => b.score - a.score || b.total - a.total);

    const missed = [...this.possibleWords]
      .filter((word) => !finders.has(word))
      .sort((a, b) => b.length - a.length || a.localeCompare(b, "fi"))
      .slice(0, MISSED_WORDS_SHOWN);
    const bestMissedPath = missed.length > 0 && this.board ? findPath(this.board, missed[0]) : null;

    const results: RoundResults = {
      round: this.round,
      players,
      teams: this.teamTallies(players),
      awards: this.awards(),
      missed,
      possibleCount: this.possibleWords.size,
      twist: this.twist,
      bestMissed: bestMissedPath ? { word: missed[0], path: bestMissedPath } : null,
      secret: this.secret,
      reveal: null,
      night: this.nightStatus(),
    };
    if (this.settings.style === "party") {
      const now = this.clock.now();
      results.reveal = { startsAt: now, endsAt: now + revealDuration(results) };
    }
    this.results = results;
    this.phase = "results";
    this.onChange();
  }

  private nightStatus(): NightStatus | null {
    const of = this.nightLength;
    if (of === 0 || this.nightRound === 0) return null;
    for (const player of this.players.values()) {
      for (const { word } of player.finds) {
        if (word.length > (this.nightLongest?.word.length ?? 0)) this.nightLongest = { id: player.id, name: player.name, word };
      }
    }
    const final = this.nightRound >= of;
    const top = Math.max(...[...this.players.values()].map((player) => player.total));
    const champions = final
      ? [...this.players.values()]
          .filter((player) => player.total === top && top > 0)
          .map(({ id, name, emoji, total }) => ({ id, name, emoji, total }))
      : [];
    return { round: this.nightRound, of, final, champions, longestWord: this.nightLongest, teams: this.nightTeams() };
  }

  private nightTeams(): NightStatus["teams"] {
    if (!this.settings.teams) return null;
    return (["a", "b"] as const).map((id) => ({
      id,
      total: [...this.players.values()].filter((player) => player.team === id).reduce((sum, player) => sum + player.total, 0),
    }));
  }

  private teamTallies(players: PlayerResult[]): TeamTally[] | null {
    if (!this.settings.teams) return null;
    return this.talliesFrom(players);
  }

  private talliesFrom(players: PlayerResult[]): TeamTally[] {
    return (["a", "b"] as const).map((id) => {
      const members = players.filter((player) => player.team === id);
      return {
        id,
        score: members.reduce((sum, player) => sum + player.score, 0),
        total: members.reduce((sum, player) => sum + player.total, 0),
      };
    });
  }

  skipReveal(): void {
    const reveal = this.results?.reveal;
    const now = this.clock.now();
    if (this.phase !== "results" || !reveal || now >= reveal.endsAt) return;
    reveal.endsAt = now;
    this.onChange();
  }

  private awards(): RoundAwards {
    const players = [...this.players.values()].filter((player) => player.finds.length > 0);
    if (players.length === 0) return { mostWords: null, longestWord: null };

    const count = Math.max(...players.map((player) => player.finds.length));
    const mostWords = {
      count,
      winners: players.filter((player) => player.finds.length === count).map(({ id, name }) => ({ id, name })),
    };

    const longestOf = (player: Player) =>
      player.finds.reduce((longest, { word }) => (word.length > longest.length ? word : longest), "");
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
    this.nightRound = 0;
    this.nightLongest = null;
    this.results = null;
    this.phase = "lobby";
    this.onChange();
  }

  stateFor(playerId: string | null, joinUrl: string): GameState {
    const players: PlayerSummary[] = [...this.players.values()].map((player) => {
      const last = player.finds.at(-1);
      return {
        id: player.id,
        name: player.name,
        emoji: player.emoji,
        connected: player.connected,
        ready: player.ready,
        total: player.total,
        wordCount: player.finds.length,
        lastWordLength: last?.word.length ?? 0,
        lastWordBoosted: last?.boosted ?? false,
        team: player.team,
      };
    });
    const you = playerId ? this.players.get(playerId) : undefined;
    return {
      phase: this.phase,
      round: this.round,
      board: this.board,
      startsAt: this.startsAt,
      endsAt: this.endsAt,
      twist: this.twist,
      secret: this.secret ? { length: this.secret.word.length, foundBy: this.secret.foundBy } : null,
      night: this.nightRound > 0 ? { round: this.nightRound, of: this.nightLength } : null,
      players,
      you: you
        ? {
            id: you.id,
            words: you.finds.map(({ word, points, boosted, secret }) => ({
              word,
              points: points + (secret ? SECRET_BONUS : 0),
              boosted,
              secret,
            })),
          }
        : null,
      results: this.results,
      settings: this.settings,
      hostId: this.hostId,
      joinUrl,
    };
  }
}
