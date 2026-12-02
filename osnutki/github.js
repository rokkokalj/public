(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.OsnutkiGithub = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DEFAULTS = {
    apiBase: "https://api.github.com",
    owner: "rokkokalj",
    repo: "personal",
    path: "osnutki/drafts.json",
  };

  function apiError(code, detail) {
    const error = new Error(detail || code);
    error.code = code;
    if (detail) error.detail = detail;
    return error;
  }

  function textToBase64(text) {
    const bytes = new TextEncoder().encode(String(text));
    let binary = "";
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  function base64ToText(value) {
    const binary = atob(String(value).replace(/\s/g, ""));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function ContentsClient(options) {
    const opts = options || {};
    this.fetch = opts.fetch || globalThis.fetch.bind(globalThis);
    this.token = opts.token || "";
    this.apiBase = opts.apiBase || DEFAULTS.apiBase;
    this.owner = opts.owner || DEFAULTS.owner;
    this.repo = opts.repo || DEFAULTS.repo;
    this.path = opts.path || DEFAULTS.path;
    this.signal = opts.signal;
  }

  ContentsClient.prototype.repoUrl = function () {
    return this.apiBase + "/repos/" + encodeURIComponent(this.owner) + "/" + encodeURIComponent(this.repo);
  };

  ContentsClient.prototype.fileUrl = function () {
    const path = this.path
      .split("/")
      .map(function (part) {
        return encodeURIComponent(part);
      })
      .join("/");
    return this.repoUrl() + "/contents/" + path;
  };

  ContentsClient.prototype.request = async function (method, url, body) {
    const headers = {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + this.token,
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (typeof window === "undefined") headers["User-Agent"] = "osnutki";
    if (body !== undefined) headers["Content-Type"] = "application/json";
    try {
      return await this.fetch(url, {
        method: method,
        headers: headers,
        cache: "no-store",
        signal: this.signal,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      throw apiError("network");
    }
  };

  ContentsClient.prototype.toError = async function (response) {
    if (response.status === 401) return apiError("unauthorized");
    if (response.status === 403) {
      const remaining = response.headers && response.headers.get && response.headers.get("x-ratelimit-remaining");
      if (remaining === "0") return apiError("rate");
      return apiError("forbidden");
    }
    if (response.status === 404) return apiError("missing");
    if (response.status === 409 || response.status === 422) return apiError("conflict");
    let detail = "";
    try {
      const payload = await response.json();
      if (payload && payload.message) detail = String(payload.message).slice(0, 160);
    } catch (error) {
      detail = "";
    }
    return apiError("bad-response", detail ? "HTTP " + response.status + ": " + detail : "HTTP " + response.status);
  };

  ContentsClient.prototype.getRepo = async function () {
    const response = await this.request("GET", this.repoUrl());
    if (response.status === 404) throw apiError("no-repo");
    if (!response.ok) throw await this.toError(response);
    return true;
  };

  ContentsClient.prototype.getFile = async function () {
    const response = await this.request("GET", this.fileUrl());
    if (response.status === 404) throw apiError("missing");
    if (!response.ok) throw await this.toError(response);
    const payload = await response.json();
    if (!payload || payload.type !== "file" || typeof payload.content !== "string" || typeof payload.sha !== "string") {
      throw apiError("bad-response");
    }
    return { sha: payload.sha, text: base64ToText(payload.content) };
  };

  ContentsClient.prototype.putFile = async function (input) {
    const body = {
      message: input.message,
      content: textToBase64(input.text),
    };
    if (input.sha) body.sha = input.sha;
    const response = await this.request("PUT", this.fileUrl(), body);
    if (response.status === 409 || response.status === 422) throw apiError("conflict");
    if (response.status === 404) throw apiError("no-repo");
    if (!response.ok) throw await this.toError(response);
    const payload = await response.json();
    const sha = payload && payload.content && payload.content.sha;
    if (typeof sha !== "string" || !sha) throw apiError("bad-response");
    return { sha: sha };
  };

  async function loadFile(client, parseStore) {
    try {
      await client.getRepo();
    } catch (error) {
      return { status: "error", error: error };
    }
    let file;
    try {
      file = await client.getFile();
    } catch (error) {
      if (error.code === "missing") return { status: "missing" };
      return { status: "error", error: error };
    }
    try {
      return { status: "ready", store: parseStore(file.text), sha: file.sha };
    } catch (error) {
      return { status: "error", error: error };
    }
  }

  function phaseForLoad(result) {
    if (result && result.status === "ready") return "app";
    if (result && result.status === "missing") return "missing";
    if (result && result.error && result.error.code === "unauthorized") return "login";
    return "error";
  }

  async function saveOrReload(client, input) {
    try {
      const saved = await client.putFile({
        text: input.text,
        sha: input.sha,
        message: input.message,
      });
      return { status: "saved", sha: saved.sha };
    } catch (error) {
      if (error.code !== "conflict") return { status: "error", error: error };
      try {
        const file = await client.getFile();
        return { status: "conflict", store: input.parseStore(file.text), sha: file.sha };
      } catch (reloadError) {
        return { status: "error", error: reloadError, conflict: true };
      }
    }
  }

  async function createEmpty(client, input) {
    const store = { version: 1, drafts: [] };
    try {
      const saved = await client.putFile({
        text: input.serializeStore(store),
        message: input.message,
      });
      return { status: "saved", sha: saved.sha, store: store };
    } catch (error) {
      if (error.code !== "conflict") return { status: "error", error: error };
      try {
        const file = await client.getFile();
        return { status: "conflict", store: input.parseStore(file.text), sha: file.sha };
      } catch (reloadError) {
        return { status: "error", error: reloadError };
      }
    }
  }

  return {
    DEFAULTS: DEFAULTS,
    apiError: apiError,
    textToBase64: textToBase64,
    base64ToText: base64ToText,
    ContentsClient: ContentsClient,
    loadFile: loadFile,
    phaseForLoad: phaseForLoad,
    saveOrReload: saveOrReload,
    createEmpty: createEmpty,
  };
});
