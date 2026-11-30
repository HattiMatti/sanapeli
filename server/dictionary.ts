import { existsSync, readFileSync } from "node:fs";

/**
 * A right-hand part that is a living suffix, not a word of its own in compounds:
 * aaltomainen, suomalainen, arvokas, and the verb ending -taa/-tää.
 */
const NOT_A_PART = new Set(["mainen", "lainen", "kas", "taa", "tää"]);
/** Both halves of a plain compound are at least this long: jää + kaappi. */
const MIN_PART = 3;
/** The word after a joining n or s is longer, so alentaa is not ale + n + taa. */
const MIN_LINKED_PART = 4;

interface Entry {
  word: string;
  category: string | null;
}

export class TrieNode {
  children = new Map<string, TrieNode>();
  isWord = false;
  /** A dictionary word, or the combining form of a word ending in -nen (hevonen → hevos). */
  left = false;
  compound = false;
  category: string | null = null;
}

export class Dictionary {
  root = new TrieNode();
  size = 0;
  private words: string[] = [];

  constructor(words: Iterable<string | readonly [string, string | null]>) {
    for (const entry of words) {
      if (typeof entry === "string") this.add(entry, null);
      else this.add(entry[0], entry[1]);
    }
    this.markCompounds();
  }

  add(word: string, category: string | null = null): void {
    const node = this.ensure(word);
    if (!node.isWord) {
      this.size++;
      this.words.push(word);
    }
    node.isWord = true;
    node.left = true;
    if (category) node.category = category;
  }

  /** Marks a word the splitter missed. The word has to be in the dictionary already. */
  forceCompound(word: string): void {
    const node = this.find(word);
    if (node?.isWord) node.compound = true;
  }

  has(word: string): boolean {
    return this.find(word)?.isWord ?? false;
  }

  /** Kotus sanaluokka, such as "substantiivi" or "adjektiivi, substantiivi". */
  category(word: string): string | null {
    const node = this.find(word);
    return node?.isWord ? node.category : null;
  }

  hasClass(word: string, name: string): boolean {
    const category = this.category(word);
    return category?.split(",").some((part) => part.trim() === name) ?? false;
  }

  isCompound(word: string): boolean {
    const node = this.find(word);
    return node?.isWord === true && node.compound;
  }

  private ensure(word: string): TrieNode {
    let node = this.root;
    for (const letter of word) {
      let next = node.children.get(letter);
      if (!next) {
        next = new TrieNode();
        node.children.set(letter, next);
      }
      node = next;
    }
    return node;
  }

  private find(word: string): TrieNode | null {
    let node: TrieNode | undefined = this.root;
    for (const letter of word) {
      node = node.children.get(letter);
      if (!node) return null;
    }
    return node;
  }

  private markLeft(form: string): void {
    this.ensure(form).left = true;
  }

  /**
   * One walk per word. A compound is two dictionary words glued together,
   * with an optional n or s between them (talonpoika, kissanpentu), or the
   * combining form of a -nen word (hevonen → hevosenkenkä, hevosvoima).
   */
  private markCompounds(): void {
    for (const word of this.words) {
      if (word.length >= MIN_PART + "nen".length && word.endsWith("nen")) {
        const stem = word.slice(0, -3);
        if (stem.length >= MIN_PART) {
          this.markLeft(stem + "s");
          this.markLeft(stem + "se");
        }
      }
    }
    for (const word of this.words) {
      if (this.splits(word)) this.find(word)!.compound = true;
    }
  }

  private splits(word: string): boolean {
    let node = this.root;
    for (let i = 0; i < word.length; i++) {
      const next = node.children.get(word[i]);
      if (!next) return false;
      node = next;
      const leftLength = i + 1;
      if (!node.left || leftLength < MIN_PART || leftLength > word.length - MIN_PART) continue;
      const rest = word.slice(leftLength);
      if (rest.length >= MIN_PART && this.has(rest) && !NOT_A_PART.has(rest)) return true;
      const link = rest[0];
      const linked = rest.slice(1);
      if ((link === "n" || link === "s") && linked.length >= MIN_LINKED_PART && this.has(linked) && !NOT_A_PART.has(linked)) {
        return true;
      }
    }
    return false;
  }
}

function readLines(url: URL): string[] {
  if (!existsSync(url)) return [];
  return readFileSync(url, "utf8")
    .split("\n")
    .map((line) => line.trim().toLowerCase())
    .filter((line) => line && !line.startsWith("#"));
}

function readEntries(url: URL): Entry[] {
  return readLines(url).map((line) => {
    const [word, category] = line.split("\t");
    return { word, category: category || null };
  });
}

/**
 * words.txt plus allow.txt, minus block.txt. compounds.txt forces the splitter
 * to treat a word as a compound. A line is `word` or `word<TAB>category`.
 */
export function loadDictionary(dataDir = new URL("../data/", import.meta.url)): Dictionary {
  const blocked = new Set(readEntries(new URL("block.txt", dataDir)).map((entry) => entry.word));
  const entries = [...readEntries(new URL("words.txt", dataDir)), ...readEntries(new URL("allow.txt", dataDir))];
  const dictionary = new Dictionary(entries.filter((entry) => !blocked.has(entry.word)).map((entry) => [entry.word, entry.category] as const));
  for (const entry of readEntries(new URL("compounds.txt", dataDir))) dictionary.forceCompound(entry.word);
  return dictionary;
}
