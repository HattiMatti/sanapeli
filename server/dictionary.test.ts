import { test } from "node:test";
import assert from "node:assert/strict";
import { Dictionary, loadDictionary } from "./dictionary.ts";

test("compounds are two real words, with a joining letter or a -nen stem", () => {
  const dictionary = new Dictionary([
    "talo",
    "poika",
    "talonpoika",
    "kissa",
    "pentu",
    "kissanpentu",
    "jää",
    "kaappi",
    "jääkaappi",
    "sana",
    "kirja",
    "sanakirja",
    "aalto",
    "mainen",
    "aaltomainen",
    "arvo",
    "kas",
    "arvokas",
    "ale",
    "taa",
    "alentaa",
    "hevonen",
    "kenkä",
    "hevosenkenkä",
    "voima",
    "hevosvoima",
  ]);

  assert.equal(dictionary.isCompound("sanakirja"), true);
  assert.equal(dictionary.isCompound("talonpoika"), true);
  assert.equal(dictionary.isCompound("kissanpentu"), true);
  assert.equal(dictionary.isCompound("jääkaappi"), true);
  assert.equal(dictionary.isCompound("hevosenkenkä"), true);
  assert.equal(dictionary.isCompound("hevosvoima"), true);
  assert.equal(dictionary.isCompound("kissa"), false);
  assert.equal(dictionary.isCompound("aaltomainen"), false);
  assert.equal(dictionary.isCompound("arvokas"), false);
  assert.equal(dictionary.isCompound("alentaa"), false);
});

test("a category is stored with the word and a house list can force a compound", () => {
  const dictionary = new Dictionary([
    ["kissa", "substantiivi"],
    ["juosta", "verbi"],
    ["nopea", "adjektiivi, substantiivi"],
    ["lastenhuone", "substantiivi"],
  ]);
  assert.equal(dictionary.category("kissa"), "substantiivi");
  assert.equal(dictionary.hasClass("nopea", "substantiivi"), true);
  assert.equal(dictionary.hasClass("nopea", "verbi"), false);
  assert.equal(dictionary.category("puuttuu"), null);
  assert.equal(dictionary.isCompound("lastenhuone"), false);
  dictionary.forceCompound("lastenhuone");
  assert.equal(dictionary.isCompound("lastenhuone"), true);
  dictionary.forceCompound("puuttuu");
  assert.equal(dictionary.isCompound("puuttuu"), false);
});

test("the Kotus list keeps categories and recognizes familiar compounds", () => {
  const started = Date.now();
  const dictionary = loadDictionary();
  const loadedMs = Date.now() - started;
  assert.equal(dictionary.has("kissa"), true);
  assert.equal(dictionary.hasClass("kissa", "substantiivi"), true);
  assert.equal(dictionary.hasClass("juosta", "verbi"), true);
  assert.equal(dictionary.isCompound("sanakirja"), true);
  assert.equal(dictionary.isCompound("talonpoika"), true);
  assert.equal(dictionary.isCompound("jääkaappi"), true);
  assert.equal(dictionary.isCompound("hevosenkenkä"), true);
  assert.equal(dictionary.isCompound("kissa"), false);
  assert.equal(dictionary.isCompound("aaltomainen"), false);
  assert.equal(dictionary.isCompound("alentaa"), false);
  assert.ok(loadedMs < 2_000, `loading took ${loadedMs}ms`);
});
