import { useSyncExternalStore } from "react";

/** A 5-word streak in Juhla, or this many points in one round, opens Kyberverkko. */
export const CYBER_COMBO = 5;
export const CYBER_SCORE = 200;
/** Words of at least this many letters count toward Faaraon aarre. */
export const LONG_WORD = 5;
export const EGYPT_LONG_WORDS = 100;
/** Multiplayer round wins that open Katanan tie. */
export const SAMURAI_WINS = 10;

export type SkinId = "cyber" | "egypt" | "samurai";

export interface SkinProgress {
  longWords: number;
  wins: number;
  bestScore: number;
  bestCombo: number;
}

export const EMPTY_PROGRESS: SkinProgress = { longWords: 0, wins: 0, bestScore: 0, bestCombo: 0 };

export interface SkinDef {
  id: SkinId;
  name: string;
  rank: string;
  /** How a locked skin opens. */
  hint: string;
  /** Line above the timer while the skin is on. */
  kicker: string;
}

export const SKINS: SkinDef[] = [
  {
    id: "cyber",
    name: "Kyberverkko",
    rank: "Legendaarinen",
    hint: "5 sanan putki Juhla-tilassa tai 200 pistettä yhdellä kierroksella",
    kicker: "Legendaarinen · Kyberverkko",
  },
  {
    id: "egypt",
    name: "Faaraon aarre",
    rank: "Eeppinen",
    hint: "100 sanaa, joissa on vähintään 5 kirjainta",
    kicker: "Eeppinen · Faaraon aarre",
  },
  {
    id: "samurai",
    name: "Katanan tie",
    rank: "Myyttinen",
    hint: "10 voitettua kierrosta, kun pelaajia on vähintään kaksi",
    kicker: "Myyttinen · Katanan tie",
  },
];

export function skinById(id: SkinId): SkinDef {
  return SKINS.find((skin) => skin.id === id)!;
}

export function isUnlocked(progress: SkinProgress, id: SkinId): boolean {
  switch (id) {
    case "cyber":
      return progress.bestCombo >= CYBER_COMBO || progress.bestScore >= CYBER_SCORE;
    case "egypt":
      return progress.longWords >= EGYPT_LONG_WORDS;
    case "samurai":
      return progress.wins >= SAMURAI_WINS;
  }
}

/** Every skin can be equipped while the looks are being tried out. */
const UNLOCK_ALL_FOR_TESTING = true;

export function canEquip(progress: SkinProgress, id: SkinId): boolean {
  return UNLOCK_ALL_FOR_TESTING || isUnlocked(progress, id);
}

export function progressLabel(progress: SkinProgress, id: SkinId): string {
  switch (id) {
    case "cyber":
      return `${Math.min(progress.bestCombo, CYBER_COMBO)}/${CYBER_COMBO} putki · ${Math.min(progress.bestScore, CYBER_SCORE)}/${CYBER_SCORE} p`;
    case "egypt":
      return `${Math.min(progress.longWords, EGYPT_LONG_WORDS)}/${EGYPT_LONG_WORDS} sanaa`;
    case "samurai":
      return `${Math.min(progress.wins, SAMURAI_WINS)}/${SAMURAI_WINS} voittoa`;
  }
}

export interface FindNote {
  length: number;
  score: number;
  combo: number;
  party: boolean;
}

/** One accepted word. A party streak only counts in Juhla. */
export function noteFind(progress: SkinProgress, find: FindNote): SkinProgress {
  return {
    longWords: progress.longWords + (find.length >= LONG_WORD ? 1 : 0),
    wins: progress.wins,
    bestScore: Math.max(progress.bestScore, find.score),
    bestCombo: find.party ? Math.max(progress.bestCombo, find.combo) : progress.bestCombo,
  };
}

export interface RoundNote {
  players: number;
  won: boolean;
  score: number;
}

/** A win counts when at least two people played and this player scored. */
export function noteRound(progress: SkinProgress, round: RoundNote): SkinProgress {
  const win = round.won && round.players >= 2 && round.score > 0;
  return {
    ...progress,
    wins: progress.wins + (win ? 1 : 0),
    bestScore: Math.max(progress.bestScore, round.score),
  };
}

export interface SkinState {
  progress: SkinProgress;
  equipped: SkinId | null;
  justUnlocked: SkinId | null;
}

const STORAGE_KEY = "sanapeli-skins";

function positive(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function asSkinId(value: unknown): SkinId | null {
  return value === "cyber" || value === "egypt" || value === "samurai" ? value : null;
}

function sanitize(value: unknown): SkinState {
  const raw = value && typeof value === "object" ? (value as Partial<SkinState>) : {};
  const stored = (raw.progress ?? {}) as Partial<SkinProgress>;
  const progress: SkinProgress = {
    longWords: positive(stored.longWords),
    wins: positive(stored.wins),
    bestScore: positive(stored.bestScore),
    bestCombo: positive(stored.bestCombo),
  };
  const equipped = asSkinId(raw.equipped);
  const justUnlocked = asSkinId(raw.justUnlocked);
  return {
    progress,
    equipped: equipped && canEquip(progress, equipped) ? equipped : null,
    justUnlocked: justUnlocked && isUnlocked(progress, justUnlocked) ? justUnlocked : null,
  };
}

function load(): SkinState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return sanitize(raw ? JSON.parse(raw) : null);
  } catch {
    return sanitize(null);
  }
}

let state: SkinState = sanitize(null);
let loaded = false;
const listeners = new Set<() => void>();

function ensure(): SkinState {
  if (!loaded) {
    loaded = true;
    state = load();
  }
  return state;
}

function commit(next: SkinState): void {
  loaded = true;
  state = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Private mode can refuse storage; the skin still applies until reload.
  }
  for (const listener of listeners) listener();
}

function sameProgress(a: SkinProgress, b: SkinProgress): boolean {
  return a.longWords === b.longWords && a.wins === b.wins && a.bestScore === b.bestScore && a.bestCombo === b.bestCombo;
}

function withProgress(progress: SkinProgress): void {
  const current = ensure();
  if (sameProgress(current.progress, progress)) return;
  const fresh = (["cyber", "egypt", "samurai"] as const).find((id) => isUnlocked(progress, id) && !isUnlocked(current.progress, id));
  commit({ ...current, progress, justUnlocked: fresh ?? current.justUnlocked });
}

export function recordFind(find: FindNote): void {
  withProgress(noteFind(state.progress, find));
}

export function recordRound(round: RoundNote): void {
  withProgress(noteRound(state.progress, round));
}

export function equipSkin(id: SkinId | null): void {
  const current = ensure();
  if (id && !canEquip(current.progress, id)) return;
  if (current.equipped === id && current.justUnlocked !== id) return;
  commit({ ...current, equipped: id, justUnlocked: current.justUnlocked === id ? null : current.justUnlocked });
}

export function dismissUnlock(): void {
  const current = ensure();
  if (!current.justUnlocked) return;
  commit({ ...current, justUnlocked: null });
}

export function useSkins(): SkinState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    ensure,
    ensure,
  );
}
