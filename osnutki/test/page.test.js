"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");

function read(name) {
  return fs.readFileSync(path.join(root, name), "utf8");
}

test("the page is static, relative, and explains the token", () => {
  const html = read("index.html");
  assert.match(html, /href="styles\.css"/);
  assert.match(html, /src="model\.js"/);
  assert.match(html, /src="github\.js"/);
  assert.match(html, /src="app\.js"/);
  assert.equal(html.includes("https://cdn"), false);
  assert.equal(html.includes("http://"), false);
  assert.match(html, /connect-src https:\/\/api\.github\.com/);
  assert.equal(/src="https?:/.test(html), false);
  assert.equal(/href="\/osnutki/.test(html), false);
  const app = read("app.js");
  assert.match(app, /Only select repositories/);
  assert.match(app, /Contents: Read and write/);
  assert.match(app, /rokkokalj\/personal/);
  assert.match(app, /osnutki\/drafts\.json/);
  assert.match(app, /Odjava/);
});

test("app keeps the token in localStorage and commits through the contents API", () => {
  const app = read("app.js");
  const github = read("github.js");
  assert.match(app, /osnutki\.token/);
  assert.match(app, /localStorage/);
  assert.match(app, /Odjava/);
  assert.match(github, /\/contents\//);
  assert.match(github, /Bearer /);
  assert.match(github, /api\.github\.com/);
  assert.match(read("../README.md"), /osnutki\/drafts\.json/);
  assert.match(read("../index.html"), /href="osnutki\/"/);
});
