import { scoreWord } from "./rules.ts";

/** A party-mode rule for one round. Classic rounds have none. */
export type Twist =
  | { type: "golden"; cell: number }
  | { type: "rush"; ms: number }
  | { type: "letter"; letter: string };

export type TwistType = Twist["type"];
export const TWIST_TYPES: TwistType[] = ["golden", "rush", "letter"];

export const GOLDEN_MULTIPLIER = 2;
export const RUSH_MULTIPLIER = 2;
export const LETTER_BONUS = 3;
/** The first player to find a party round's secret word gets this on top of the word's points. */
export const SECRET_BONUS = 10;

/** The rush covers the end of the round: the last quarter, at most 30 seconds. */
export function rushMs(roundMs: number): number {
  return Math.min(30_000, roundMs / 4);
}

export function isRushOn(twist: Twist | null, now: number, endsAt: number): boolean {
  return twist?.type === "rush" && now >= endsAt - twist.ms && now < endsAt;
}

/** Points for a word before the shared-word rule, which only the end of the round can apply. */
export function scoreFind(
  word: string,
  path: number[],
  twist: Twist | null,
  foundAt: number,
  endsAt: number,
): { points: number; boosted: boolean } {
  const base = scoreWord(word);
  if (twist?.type === "golden" && path.includes(twist.cell)) return { points: base * GOLDEN_MULTIPLIER, boosted: true };
  if (twist?.type === "rush" && foundAt >= endsAt - twist.ms) return { points: base * RUSH_MULTIPLIER, boosted: true };
  if (twist?.type === "letter" && word.startsWith(twist.letter)) return { points: base + LETTER_BONUS, boosted: true };
  return { points: base, boosted: false };
}
