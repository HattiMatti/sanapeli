import type { PlayerSummary } from "../../shared/protocol.ts";
import { LETTER_BONUS, SECRET_BONUS, type Twist } from "../../shared/twists.ts";
import { BIG_FIND_LENGTH, newFinds } from "./soundCues.ts";

export const STREAK_FINDS = 3;
export const STREAK_WINDOW_MS = 10_000;
/** A lead change is only news once the leader has this many words. */
const LEAD_MIN_WORDS = 3;

export interface Announcement {
  key: number;
  player: PlayerSummary;
  /** Follows the player's name, e.g. "löysi 8-kirjaimisen sanan!". */
  text: string;
}

/** What the host remembers between states to spot streaks and lead changes. */
export interface AnnouncementMemory {
  findTimes: Map<string, number[]>;
  leaderId: string | null;
  anyFound: boolean;
  secretFound: boolean;
  nextKey: number;
}

function soleLeader(players: PlayerSummary[]): PlayerSummary | null {
  const top = Math.max(0, ...players.map((player) => player.wordCount));
  const leaders = players.filter((player) => player.wordCount === top);
  return top > 0 && leaders.length === 1 ? leaders[0] : null;
}

export function newMemory(players: PlayerSummary[], secretFinderId: string | null = null): AnnouncementMemory {
  return {
    findTimes: new Map(),
    leaderId: soleLeader(players)?.id ?? null,
    anyFound: players.some((player) => player.wordCount > 0),
    secretFound: secretFinderId !== null,
    nextKey: 1,
  };
}

interface RoundInfo {
  party: boolean;
  twist: Twist | null;
  secretFinderId?: string | null;
}

/** Long finds are called out in every style; the rest only in party rounds. */
export function detectAnnouncements(
  previous: PlayerSummary[],
  current: PlayerSummary[],
  memory: AnnouncementMemory,
  now: number,
  { party, twist, secretFinderId = null }: RoundInfo,
): Announcement[] {
  const found: Announcement[] = [];
  const announce = (player: PlayerSummary, text: string) => found.push({ key: memory.nextKey++, player, text });

  const secretFinder = current.find((player) => player.id === secretFinderId);
  if (secretFinder && !memory.secretFound) {
    memory.secretFound = true;
    announce(secretFinder, `löysi salaisen sanan! 🤫 +${SECRET_BONUS}`);
  }

  for (const { player, length } of newFinds(previous, current)) {
    if (party && !memory.anyFound) announce(player, "löysi kierroksen ensimmäisen sanan!");
    if (length >= BIG_FIND_LENGTH) announce(player, `löysi ${length}-kirjaimisen sanan!`);
    if (!party) continue;

    if (player.lastWordBoosted && twist?.type === "golden") announce(player, "käytti kultaista kirjainta! ★");
    if (player.lastWordBoosted && twist?.type === "letter") {
      announce(player, `löysi ${twist.letter.toUpperCase()}-kirjaimella alkavan sanan! +${LETTER_BONUS}`);
    }

    const times = [...(memory.findTimes.get(player.id) ?? []).filter((at) => now - at < STREAK_WINDOW_MS), now];
    if (times.length >= STREAK_FINDS) {
      announce(player, `löysi ${STREAK_FINDS} sanaa ${STREAK_WINDOW_MS / 1000} sekunnissa! 🔥`);
      times.length = 0;
    }
    memory.findTimes.set(player.id, times);
  }
  if (current.some((player) => player.wordCount > 0)) memory.anyFound = true;

  const leader = soleLeader(current);
  if (leader && leader.id !== memory.leaderId) {
    if (party && memory.leaderId !== null && leader.wordCount >= LEAD_MIN_WORDS) announce(leader, "nousi johtoon!");
    memory.leaderId = leader.id;
  }
  return found;
}
