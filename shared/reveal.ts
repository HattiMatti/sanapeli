import type { PlayerResult, RoundResults, SecretFinder } from "./protocol.ts";

export type RevealStep =
  | { kind: "intro" }
  | { kind: "best"; player: PlayerResult; word: string; path: number[]; points: number }
  | { kind: "secret"; word: string; path: number[]; foundBy: SecretFinder | null }
  | { kind: "award"; award: "mostWords" | "longestWord" }
  | { kind: "missed"; word: string; path: number[] }
  | { kind: "ranking"; players: PlayerResult[] }
  | { kind: "champion" };

export interface TimedStep {
  step: RevealStep;
  /** Offset from the start of the show. */
  at: number;
  ms: number;
}

const INTRO_MS = 2_000;
export const LETTER_MS = 220;
const BEST_HOLD_MS = 1_600;
const SECRET_HOLD_MS = 2_600;
const AWARD_MS = 2_800;
const MISSED_HOLD_MS = 2_400;
export const RANK_STEP_MS = 700;
const RANK_HOLD_MS = 2_500;
const CHAMPION_MS = 5_000;
/** More players than this would make the show drag; the rest are still in the ranking. */
const MAX_BEST_WORDS = 6;

/** Game nights rank by total points, single rounds by the round's score. */
export function rankingOrder(results: RoundResults): PlayerResult[] {
  if (!results.night) return results.players;
  return [...results.players].sort((a, b) => b.total - a.total || b.score - a.score);
}

export function revealSteps(results: RoundResults): TimedStep[] {
  const steps: { step: RevealStep; ms: number }[] = [{ step: { kind: "intro" }, ms: INTRO_MS }];

  // Lowest score first, so the round's best player comes last.
  const finders = results.players.filter((player) => player.words.length > 0).slice(0, MAX_BEST_WORDS).reverse();
  for (const player of finders) {
    const [best] = player.words;
    steps.push({
      step: { kind: "best", player, word: best.word, path: best.path, points: best.points },
      ms: best.word.length * LETTER_MS + BEST_HOLD_MS,
    });
  }
  const { secret } = results;
  if (secret) steps.push({ step: { kind: "secret", ...secret }, ms: secret.word.length * LETTER_MS + SECRET_HOLD_MS });
  if (results.awards.mostWords) steps.push({ step: { kind: "award", award: "mostWords" }, ms: AWARD_MS });
  if (results.awards.longestWord) steps.push({ step: { kind: "award", award: "longestWord" }, ms: AWARD_MS });
  // An unfound secret word was already shown as nobody's find.
  if (results.bestMissed && results.bestMissed.word !== secret?.word) {
    steps.push({ step: { kind: "missed", ...results.bestMissed }, ms: results.bestMissed.word.length * LETTER_MS + MISSED_HOLD_MS });
  }
  if (results.players.length > 0) {
    const players = rankingOrder(results);
    steps.push({ step: { kind: "ranking", players }, ms: players.length * RANK_STEP_MS + RANK_HOLD_MS });
  }
  if (results.night?.final) steps.push({ step: { kind: "champion" }, ms: CHAMPION_MS });

  let at = 0;
  return steps.map(({ step, ms }) => {
    const timed = { step, at, ms };
    at += ms;
    return timed;
  });
}

export function revealDuration(results: RoundResults): number {
  const steps = revealSteps(results);
  const last = steps[steps.length - 1];
  return last.at + last.ms;
}

/** The step showing `elapsed` ms into the show, or null once it's over. */
export function stepAt(steps: TimedStep[], elapsed: number): { index: number; timed: TimedStep; elapsed: number } | null {
  if (elapsed < 0) return null;
  const index = steps.findIndex((timed) => elapsed < timed.at + timed.ms);
  if (index === -1) return null;
  return { index, timed: steps[index], elapsed: elapsed - steps[index].at };
}
