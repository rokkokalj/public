"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../model.js");
const G = require("../github.js");

const TOKEN = "github_pat_test_token_value";
const REPO = "https://api.github.com/repos/rokkokalj/personal";
const FILE = REPO + "/contents/osnutki/drafts.json";

const sample = {
  id: "pozdrav",
  title: "Poskusni naslov",
  kind: "objava",
  status: "osnutek",
  langs: "SL",
  date: "2. december 2026, 10:50 (Europe/Ljubljana)",
  comment: "Prvi komentar, vir dodaš sam.",
  sl: "Pozdravljeni.\n\nTo je poskusni osnutek s strešicami: čšž.",
  en: 'Hello "there".',
};

function jsonResponse(status, body, extraHeaders) {
  const headers = Object.assign({}, extraHeaders || {});
  return {
    status: status,
    ok: status >= 200 && status < 300,
    headers: {
      get: function (name) {
        return headers[String(name).toLowerCase()] || null;
      },
    },
    json: async function () {
      return body;
    },
  };
}

function wrapBase64(text) {
  return Buffer.from(text, "utf8")
    .toString("base64")
    .replace(/(.{60})/g, "$1\n");
}

function createMemory(options) {
  const opts = options || {};
  let file = opts.file || null;
  const calls = [];
  const fetch = async function (url, init) {
    if (opts.failNetwork) throw new TypeError("Failed to fetch");
    const method = (init && init.method) || "GET";
    const headers = (init && init.headers) || {};
    const body = init && init.body ? JSON.parse(init.body) : null;
    calls.push({ url: url, method: method, headers: headers, body: body });
    if (headers.Authorization !== "Bearer " + TOKEN) {
      return jsonResponse(401, { message: "Bad credentials" });
    }
    if (url === REPO && method === "GET") {
      if (opts.noRepo) return jsonResponse(404, { message: "Not Found" });
      if (opts.rate) return jsonResponse(403, { message: "rate limit" }, { "x-ratelimit-remaining": "0" });
      return jsonResponse(200, { full_name: "rokkokalj/personal", private: true });
    }
    if (url !== FILE) return jsonResponse(404, { message: "Not Found" });
    if (method === "GET") {
      if (!file) return jsonResponse(404, { message: "Not Found" });
      return jsonResponse(200, {
        type: "file",
        sha: file.sha,
        encoding: "base64",
        content: wrapBase64(file.text),
      });
    }
    if (method === "PUT") {
      if (file && !body.sha) return jsonResponse(422, { message: '"sha" wasn\'t supplied.' });
      if (!file && body.sha) return jsonResponse(422, { message: "sha unexpected" });
      if (file && body.sha !== file.sha) return jsonResponse(409, { message: "sha conflict" });
      const text = Buffer.from(body.content, "base64").toString("utf8");
      file = { sha: "sha-" + calls.filter((call) => call.method === "PUT").length, text: text };
      return jsonResponse(200, { content: { sha: file.sha } });
    }
    return jsonResponse(500, { message: "nope" });
  };
  return {
    fetch: fetch,
    calls: calls,
    read: function () {
      return file;
    },
    setFile: function (next) {
      file = next;
    },
  };
}

function client(memory) {
  return new G.ContentsClient({ fetch: memory.fetch, token: TOKEN });
}

test("base64 keeps slovenian text and ignores wrapped lines", () => {
  const text = "čšž\n🙂\n";
  const encoded = G.textToBase64(text);
  assert.equal(G.base64ToText(encoded.match(/.{1,10}/g).join("\n")), text);
});

test("missing file is distinct from a token that cannot see the repo", async () => {
  const empty = createMemory();
  const missing = await G.loadFile(client(empty), M.parseStore);
  assert.equal(missing.status, "missing");
  assert.equal(G.phaseForLoad(missing), "missing");

  const hidden = createMemory({ noRepo: true });
  const noRepo = await G.loadFile(client(hidden), M.parseStore);
  assert.equal(noRepo.status, "error");
  assert.equal(noRepo.error.code, "no-repo");
  assert.equal(G.phaseForLoad(noRepo), "error");
  assert.equal(hidden.calls.some((call) => call.url === FILE), false);
});

test("bad token and rate limit do not look like a missing file", async () => {
  const memory = createMemory();
  const bad = new G.ContentsClient({ fetch: memory.fetch, token: "wrong" });
  const unauthorized = await G.loadFile(bad, M.parseStore);
  assert.equal(unauthorized.error.code, "unauthorized");
  assert.equal(G.phaseForLoad(unauthorized), "login");

  const limited = createMemory({ rate: true });
  const rate = await G.loadFile(client(limited), M.parseStore);
  assert.equal(rate.error.code, "rate");
});

test("network failure is reported and nothing is written", async () => {
  const memory = createMemory({ failNetwork: true });
  const result = await G.loadFile(client(memory), M.parseStore);
  assert.equal(result.error.code, "network");
  const saved = await G.saveOrReload(client(memory), {
    text: "{}\n",
    sha: "sha-1",
    message: "osnutki: uredi",
    parseStore: M.parseStore,
  });
  assert.equal(saved.status, "error");
  assert.equal(saved.error.code, "network");
});

test("create empty file omits sha, then load edit save round-trips", async () => {
  const memory = createMemory();
  const created = await G.createEmpty(client(memory), {
    serializeStore: M.serializeStore,
    parseStore: M.parseStore,
    message: M.commitMessage("create-file"),
  });
  assert.equal(created.status, "saved");
  assert.equal(memory.calls.at(-1).body.sha, undefined);
  assert.equal(memory.calls.at(-1).body.message, "osnutki: ustvari prazno datoteko");
  assert.deepEqual(M.parseStore(memory.read().text).drafts, []);

  const store = {
    version: 1,
    drafts: [Object.assign({}, sample)],
  };
  const added = await G.saveOrReload(client(memory), {
    text: M.serializeStore(store),
    sha: created.sha,
    message: M.commitMessage("add", sample.title),
    parseStore: M.parseStore,
  });
  assert.equal(added.status, "saved");
  assert.equal(memory.calls.at(-1).body.sha, created.sha);
  assert.equal(memory.calls.at(-1).headers.Authorization, "Bearer " + TOKEN);
  assert.equal(JSON.stringify(memory.calls.at(-1).body).includes(sample.sl), false);

  const loaded = await G.loadFile(client(memory), M.parseStore);
  assert.equal(loaded.status, "ready");
  assert.equal(loaded.store.drafts[0].sl, sample.sl);
  loaded.store.drafts[0].title = "Nov naslov";
  loaded.store.drafts[0].sl = "Posodobljeno besedilo čšž.";
  const edited = await G.saveOrReload(client(memory), {
    text: M.serializeStore(loaded.store),
    sha: loaded.sha,
    message: M.commitMessage("edit", loaded.store.drafts[0].title),
    parseStore: M.parseStore,
  });
  assert.equal(edited.status, "saved");
  const again = await G.loadFile(client(memory), M.parseStore);
  assert.equal(again.store.drafts[0].title, "Nov naslov");
  assert.equal(again.store.drafts[0].sl, "Posodobljeno besedilo čšž.");
  assert.equal(memory.calls.filter((call) => call.method === "PUT").at(-1).body.message, 'osnutki: uredi "Nov naslov"');
  assert.equal(
    memory.calls.filter((call) => call.method === "PUT").at(-1).body.message.includes("Posodobljeno"),
    false
  );
});

test("stale sha reloads the server copy and does not keep the local edit", async () => {
  const text = M.serializeStore({ version: 1, drafts: [sample] });
  const memory = createMemory({ file: { sha: "sha-server", text: text } });
  const local = M.parseStore(text);
  local.drafts[0].title = "Lokalna sprememba";
  memory.setFile({
    sha: "sha-newer",
    text: M.serializeStore({
      version: 1,
      drafts: [Object.assign({}, sample, { title: "Različica z drugega zavihka" })],
    }),
  });
  const result = await G.saveOrReload(client(memory), {
    text: M.serializeStore(local),
    sha: "sha-server",
    message: M.commitMessage("edit", local.drafts[0].title),
    parseStore: M.parseStore,
  });
  assert.equal(result.status, "conflict");
  assert.equal(result.sha, "sha-newer");
  assert.equal(result.store.drafts[0].title, "Različica z drugega zavihka");
  assert.equal(memory.read().text.includes("Lokalna sprememba"), false);
});

test("creating a file that already exists reloads it instead of replacing it", async () => {
  const text = M.serializeStore({ version: 1, drafts: [sample] });
  const memory = createMemory({ file: { sha: "sha-1", text: text } });
  const result = await G.createEmpty(client(memory), {
    serializeStore: M.serializeStore,
    parseStore: M.parseStore,
    message: M.commitMessage("create-file"),
  });
  assert.equal(result.status, "conflict");
  assert.equal(result.store.drafts[0].title, sample.title);
  assert.equal(M.parseStore(memory.read().text).drafts[0].sl, sample.sl);
  assert.equal(memory.calls.filter((call) => call.method === "PUT").length, 1);
});

test("a newer file version is not writable from a load", async () => {
  const memory = createMemory({
    file: { sha: "sha-1", text: JSON.stringify({ version: 2, drafts: [{ id: "x" }] }) },
  });
  const result = await G.loadFile(client(memory), M.parseStore);
  assert.equal(result.error.code, "bad-version");
  assert.equal(memory.calls.some((call) => call.method === "PUT"), false);
});
