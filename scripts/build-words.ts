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

const classes = new Map<string, Set<string>>();
for (const line of text.split("\n").slice(1)) {
  const [head, , category = ""] = line.split("\t");
  const word = head?.trim().toLowerCase() ?? "";
  if (word.length < MIN_WORD_LENGTH || word.length > MAX_WORD_LENGTH || !WORD.test(word)) continue;
  const known = classes.get(word) ?? new Set<string>();
  for (const part of category.toLowerCase().split(",")) {
    const name = part.trim();
    if (name) known.add(name);
  }
  classes.set(word, known);
}

const sorted = [...classes].sort(([a], [b]) => a.localeCompare(b, "fi"));
mkdirSync(new URL("../data/", import.meta.url), { recursive: true });
const body = sorted.map(([word, known]) => `${word}\t${[...known].join(", ")}`).join("\n");
writeFileSync(
  OUT_FILE,
  "# word<TAB>category — Nykysuomen sanalista 2024, Kotimaisten kielten keskus (https://kotus.fi/sanakirjat/kielitoimiston-sanakirja/nykysuomen-sana-aineistot/nykysuomen-sanalista/), CC BY 4.0. Pelissä lista on lyhennetty laudalle sopiviin sanoihin. Compounds are marked when the server starts.\n" +
    `${body}\n`,
);
console.log(`Wrote ${sorted.length} words to data/words.txt`);
