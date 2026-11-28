import { writeFileSync, mkdirSync } from "node:fs";
import { MIN_WORD_LENGTH, MAX_WORD_LENGTH } from "../shared/rules.ts";

const SOURCE_URL = "https://kaino.kotus.fi/lataa/nykysuomensanalista2024.txt";
const OUT_FILE = new URL("../data/words.txt", import.meta.url);

// Only letters that can appear on a board. Lowercase-only also drops proper nouns,
// abbreviations, hyphenated prefixes and multi-word entries.
const WORD = /^[abdefghijklmnoprstuvyäö]+$/;

const response = await fetch(SOURCE_URL);
if (!response.ok) throw new Error(`Download failed: ${response.status} ${response.statusText}`);
const text = await response.text();

const words = new Set<string>();
for (const line of text.split("\n").slice(1)) {
  const word = line.split("\t")[0].trim();
  if (word.length >= MIN_WORD_LENGTH && word.length <= MAX_WORD_LENGTH && WORD.test(word)) {
    words.add(word);
  }
}

const sorted = [...words].sort((a, b) => a.localeCompare(b, "fi"));
mkdirSync(new URL("../data/", import.meta.url), { recursive: true });
writeFileSync(OUT_FILE, sorted.join("\n") + "\n");
console.log(`Wrote ${sorted.length} words to data/words.txt`);
