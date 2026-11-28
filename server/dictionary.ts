import { existsSync, readFileSync } from "node:fs";

export class TrieNode {
  children = new Map<string, TrieNode>();
  isWord = false;
}

export class Dictionary {
  root = new TrieNode();
  size = 0;

  constructor(words: Iterable<string>) {
    for (const word of words) this.add(word);
  }

  add(word: string): void {
    let node = this.root;
    for (const letter of word) {
      let next = node.children.get(letter);
      if (!next) {
        next = new TrieNode();
        node.children.set(letter, next);
      }
      node = next;
    }
    if (!node.isWord) this.size++;
    node.isWord = true;
  }

  has(word: string): boolean {
    let node: TrieNode | undefined = this.root;
    for (const letter of word) {
      node = node.children.get(letter);
      if (!node) return false;
    }
    return node.isWord;
  }
}

function readWordFile(url: URL): string[] {
  if (!existsSync(url)) return [];
  return readFileSync(url, "utf8")
    .split("\n")
    .map((line) => line.trim().toLowerCase())
    .filter((line) => line && !line.startsWith("#"));
}

/** words.txt plus allow.txt, minus block.txt. Edit the latter two to fix house rules. */
export function loadDictionary(dataDir = new URL("../data/", import.meta.url)): Dictionary {
  const blocked = new Set(readWordFile(new URL("block.txt", dataDir)));
  const words = [...readWordFile(new URL("words.txt", dataDir)), ...readWordFile(new URL("allow.txt", dataDir))];
  return new Dictionary(words.filter((word) => !blocked.has(word)));
}
