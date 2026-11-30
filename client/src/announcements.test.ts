import { test } from "node:test";
import assert from "node:assert/strict";
import type { PlayerSummary } from "../../shared/protocol.ts";
import { detectAnnouncements, newMemory } from "./announcements.ts";

function player(id: string, wordCount: number, lastWordLength = 4, lastWordBoosted = false): PlayerSummary {
  return { id, name: id, emoji: "", connected: true, ready: false, total: 0, wordCount, lastWordLength, lastWordBoosted, team: null };
}

const PARTY = { party: true, twist: null };

function texts(found: { player: PlayerSummary; text: string }[]): string[] {
  return found.map(({ player, text }) => `${player.name} ${text}`);
}

test("classic rounds only call out long finds", () => {
  const before = [player("Aino", 0), player("Bertta", 0)];
  const memory = newMemory(before);
  const after = [player("Aino", 1, 8), player("Bertta", 0)];
  assert.deepEqual(texts(detectAnnouncements(before, after, memory, 0, { party: false, twist: null })), [
    "Aino löysi 8-kirjaimisen sanan!",
  ]);
});

test("party rounds call out the first find, streaks and lead changes", () => {
  let players = [player("Aino", 0), player("Bertta", 0)];
  const memory = newMemory(players);
  const step = (next: PlayerSummary[], now: number) => {
    const found = texts(detectAnnouncements(players, next, memory, now, PARTY));
    players = next;
    return found;
  };

  assert.deepEqual(step([player("Aino", 1), player("Bertta", 0)], 1_000), ["Aino löysi kierroksen ensimmäisen sanan!"]);
  assert.deepEqual(step([player("Aino", 2), player("Bertta", 0)], 20_000), []);
  assert.deepEqual(step([player("Aino", 2), player("Bertta", 1)], 21_000), []);
  assert.deepEqual(step([player("Aino", 2), player("Bertta", 2)], 22_000), []);
  assert.deepEqual(step([player("Aino", 2), player("Bertta", 3)], 23_000), [
    "Bertta löysi 3 sanaa 10 sekunnissa! 🔥",
    "Bertta nousi johtoon!",
  ]);
  assert.deepEqual(step([player("Aino", 2), player("Bertta", 4)], 24_000), [], "a streak starts over once announced");
});

test("twist bonuses are called out", () => {
  const before = [player("Aino", 1)];
  const memory = newMemory(before);
  const after = [player("Aino", 2, 5, true)];
  const found = detectAnnouncements(before, after, memory, 0, { party: true, twist: { type: "golden", cell: 3 } });
  assert.deepEqual(texts(found), ["Aino käytti kultaista kirjainta! ★"]);
});

test("the secret word's finder is announced once", () => {
  const before = [player("Aino", 1)];
  const memory = newMemory(before);
  const after = [player("Aino", 2, 6)];
  const round = { ...PARTY, secretFinderId: "Aino" };
  assert.deepEqual(texts(detectAnnouncements(before, after, memory, 0, round)), ["Aino löysi salaisen sanan! 🤫 +10"]);
  assert.deepEqual(detectAnnouncements(after, after, memory, 1_000, round), []);
});

test("a reloaded host doesn't announce what already happened", () => {
  const players = [player("Aino", 5), player("Bertta", 2)];
  const memory = newMemory(players, "Bertta");
  assert.deepEqual(detectAnnouncements(players, players, memory, 0, { ...PARTY, secretFinderId: "Bertta" }), []);
});
