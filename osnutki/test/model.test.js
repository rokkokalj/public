"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../model.js");

const sample = {
  id: "pozdrav",
  title: "Poskusni naslov",
  kind: "objava",
  status: "osnutek",
  langs: "SL",
  date: "2. december 2026, 10:50 (Europe/Ljubljana)",
  source: "https://example.com/vir",
  comment: "Prvi komentar.",
  notes: "Opomba za pozneje.",
  sl: "Pozdravljeni.\n\nTo je poskus s strešicami: čšž.",
  en: "Hello.\n\nThis is a sample.",
  extra: "ohrani",
};

function store(drafts) {
  return { version: 1, drafts: drafts };
}

test("slovenian dates sort newest first and keep unparseable last", () => {
  const drafts = [
    { id: "a", title: "Oktobrski", date: "27. oktober 2026" },
    { id: "b", title: "Brez", date: "kmalu" },
    { id: "c", title: "Decembrski pozno", date: "2. december 2026, 10:50 (Europe/Ljubljana)" },
    { id: "d", title: "Novembrski", date: "4. november 2026" },
    { id: "e", title: "Decembrski zgodaj", date: "1. december 2026" },
    { id: "f", title: "ISO", date: "2026-11-22" },
  ];
  const titles = M.sortDrafts(drafts, "newest").map((draft) => draft.title);
  assert.deepEqual(titles, [
    "Decembrski pozno",
    "Decembrski zgodaj",
    "ISO",
    "Novembrski",
    "Oktobrski",
    "Brez",
  ]);
  assert.equal(drafts[0].title, "Oktobrski");
});

test("formatNowLjubljana round-trips through the date parser", () => {
  const formatted = M.formatNowLjubljana(new Date("2026-12-02T08:05:00Z"));
  assert.match(formatted, /^2\. december 2026, \d{2}:\d{2} \(Europe\/Ljubljana\)$/);
  assert.equal(typeof M.parseDraftDate(formatted), "number");
  assert.equal(M.parseDraftDate("2. decembra 2026 ob 09:05"), Date.UTC(2026, 11, 2, 9, 5));
});

test("search, kind, status and archive filters", () => {
  const drafts = [
    sample,
    { id: "ideja-1", title: "Seme", kind: "ideja", status: "ideja", sl: "Kratka misel", archived: true },
    { id: "clanek-1", title: "Dolg tekst", kind: "clanek", status: "pregled", en: "An essay about mornings" },
  ];
  const visible = M.visibleDrafts(drafts, { kind: "vse", status: "vse", sort: "title" });
  assert.deepEqual(visible.map((draft) => draft.id), ["clanek-1", "pozdrav"]);
  assert.equal(M.visibleDrafts(drafts, { archive: true }).length, 1);
  assert.equal(M.visibleDrafts(drafts, { query: "STREŠICAMI" })[0].id, "pozdrav");
  assert.equal(M.visibleDrafts(drafts, { query: "example mornings" }).length, 0);
  assert.equal(M.visibleDrafts(drafts, { query: "mornings", kind: "clanek" })[0].id, "clanek-1");
  const counts = M.chipCounts(drafts, { kind: "vse", status: "vse", query: "" });
  assert.equal(counts["kind:objava"], 1);
  assert.equal(counts["kind:clanek"], 1);
  assert.equal(counts.archive, 1);
});

test("serialize keeps unknown fields, drops empties, and is stable", () => {
  const parsed = M.parseStore(JSON.stringify(store([Object.assign({}, sample, { notes: "" })])));
  const text = M.serializeStore(parsed);
  const again = M.serializeStore(M.parseStore(text));
  assert.equal(again, text);
  const draft = M.parseStore(text).drafts[0];
  assert.equal(draft.extra, "ohrani");
  assert.equal(draft.notes, undefined);
  assert.equal(draft.sl.includes("čšž"), true);
  assert.equal(Object.keys(draft)[0], "id");
  assert.equal(text.endsWith("\n"), true);
});

test("parse rejects a newer version, duplicate ids and broken json", () => {
  assert.throws(() => M.parseStore("{"), (error) => error.code === "bad-json");
  assert.throws(() => M.parseStore(JSON.stringify({ version: 2, drafts: [] })), (error) => error.code === "bad-version");
  assert.throws(
    () => M.parseStore(JSON.stringify(store([{ id: "a" }, { id: "a" }]))),
    (error) => error.code === "bad-json"
  );
});

test("ids, duplicates and commit messages stay short", () => {
  assert.equal(M.slugify("Čšž in nov osnutek"), "csz-in-nov-osnutek");
  const first = M.blankDraft([]);
  const second = M.blankDraft([first]);
  assert.equal(first.id, "nov-osnutek");
  assert.equal(second.id, "nov-osnutek-2");
  const copy = M.duplicateDraft(
    { id: "objava", title: "Že zunaj", kind: "objava", status: "objavljeno", sl: "Besedilo" },
    [{ id: "objava" }]
  );
  assert.notEqual(copy.id, "objava");
  assert.equal(copy.status, "osnutek");
  assert.equal(copy.title, "Že zunaj (kopija)");
  assert.equal(copy.archived, undefined);
  const message = M.commitMessage("edit", "Vrstica\nena  \"navedek\" in zelo dolgo besedilo ".repeat(8));
  assert.equal(message.includes("\n"), false);
  assert.equal(message.length < 120, true);
  assert.equal(message.startsWith('osnutki: uredi "'), true);
  assert.equal(M.commitMessage("create-file"), "osnutki: ustvari prazno datoteko");
});

test("character counts use code points and slovenian word forms", () => {
  assert.equal(M.charCount("čšž"), 3);
  assert.equal(M.charCount("🙂"), 1);
  assert.equal(M.wordCount("ena dva"), 2);
  assert.equal(M.wordLabel(1), "beseda");
  assert.equal(M.wordLabel(2), "besedi");
  assert.equal(M.wordLabel(4), "besede");
  assert.equal(M.wordLabel(5), "besed");
  assert.equal(M.escapeHtml('"><script>'), "&quot;&gt;&lt;script&gt;");
  assert.equal(M.safeUrl("javascript:alert(1)"), "");
  assert.equal(M.safeUrl("https://example.com/a b"), "https://example.com/a%20b");
});
