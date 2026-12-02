(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.OsnutkiModel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const KINDS = ["objava", "ideja", "clanek"];
  const STATUSES = ["osnutek", "pregled", "objavljeno", "ideja"];
  const LIMITS = { post: 3000, comment: 1250 };

  const KIND_LABEL = {
    objava: "Objava",
    ideja: "Ideja",
    clanek: "Članek",
  };
  const STATUS_LABEL = {
    osnutek: "Osnutek",
    pregled: "V pregledu",
    objavljeno: "Objavljeno",
    ideja: "Ideja",
  };
  const KIND_FILTER = {
    vse: "Vse",
    objava: "Objave",
    ideja: "Ideje",
    clanek: "Članki",
  };
  const STATUS_FILTER = {
    vse: "Vsi",
    osnutek: "Osnutek",
    pregled: "V pregledu",
    objavljeno: "Objavljeno",
    ideja: "Ideja",
  };

  const ERROR_TEXT = {
    missing: "V repu rokkokalj/personal še ni datoteke osnutki/drafts.json.",
    "no-repo":
      "Žeton ne vidi repa rokkokalj/personal. Pri Repository access izberi samo ta repo, pri Contents pa Read and write.",
    conflict:
      "Datoteka se je med shranjevanjem spremenila, zato zadnji zapis ni šel na GitHub. Naložil sem trenutno različico.",
    unauthorized: "GitHub žetona ni sprejel. Preveri, da je cel in da še ni potekel.",
    forbidden:
      "Žeton nima pravice za pisanje. Pri Contents nastavi Read and write, samo za repo rokkokalj/personal.",
    network:
      "Do GitHuba ne morem. Preveri povezavo. Besedilo ostane na zaslonu, dokler ga ne shranim.",
    rate: "GitHub je začasno omejil število zahtev. Počakaj minuto in poskusi znova.",
    "bad-json":
      "Datoteka osnutki/drafts.json ni veljaven zapis osnutkov. Ničesar nisem prepisal.",
    "bad-version":
      "Datoteka ima različico, ki je to orodje ne pozna. Ničesar nisem spremenil.",
    "bad-response": "GitHub je vrnil nepričakovan odgovor. Poskusi znova.",
  };

  const MONTHS = {
    januar: 1,
    januarja: 1,
    februar: 2,
    februarja: 2,
    marec: 3,
    marca: 3,
    april: 4,
    aprila: 4,
    maj: 5,
    maja: 5,
    junij: 6,
    junija: 6,
    julij: 7,
    julija: 7,
    avgust: 8,
    avgusta: 8,
    september: 9,
    septembra: 9,
    oktober: 10,
    oktobra: 10,
    november: 11,
    novembra: 11,
    december: 12,
    decembra: 12,
  };

  const OPTIONAL = ["source", "comment", "notes", "sl", "en", "enAlt", "enAltLabel"];
  const KNOWN = ["id", "title", "kind", "status", "langs", "date", "archived"].concat(OPTIONAL);

  function explainError(error) {
    const code = error && error.code;
    return ERROR_TEXT[code] || ERROR_TEXT["bad-response"];
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function safeUrl(value) {
    try {
      const url = new URL(String(value));
      if (url.protocol === "https:" || url.protocol === "http:") return url.href;
    } catch (error) {
      return "";
    }
    return "";
  }

  function charCount(text) {
    return Array.from(String(text || "")).length;
  }

  function wordCount(text) {
    const trimmed = String(text || "").trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).length;
  }

  function wordLabel(count) {
    if (count === 1) return "beseda";
    if (count === 2) return "besedi";
    if (count === 3 || count === 4) return "besede";
    return "besed";
  }

  function parseDraftDate(value) {
    if (!value || typeof value !== "string") return null;
    const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/);
    if (iso) {
      return Date.UTC(+iso[1], +iso[2] - 1, +iso[3], +(iso[4] || 0), +(iso[5] || 0));
    }
    const match = value.match(
      /(\d{1,2})\.\s*([A-Za-zčšžćđČŠŽĆĐ]+)\s+(\d{4})(?:(?:\s+|,\s*|\s+ob\s+)(\d{1,2}):(\d{2}))?/i
    );
    if (!match) return null;
    const month = MONTHS[match[2].toLocaleLowerCase("sl")];
    if (!month) return null;
    const day = +match[1];
    const hour = +(match[4] || 0);
    const minute = +(match[5] || 0);
    if (day < 1 || day > 31 || hour > 23 || minute > 59) return null;
    return Date.UTC(+match[3], month - 1, day, hour, minute);
  }

  function formatNowLjubljana(date) {
    const parts = new Intl.DateTimeFormat("sl-SI", {
      timeZone: "Europe/Ljubljana",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date || new Date());
    const pick = function (type) {
      const found = parts.find(function (part) {
        return part.type === type;
      });
      return found ? found.value : "";
    };
    return (
      pick("day") +
      ". " +
      pick("month") +
      " " +
      pick("year") +
      ", " +
      pick("hour") +
      ":" +
      pick("minute") +
      " (Europe/Ljubljana)"
    );
  }

  const FOLD = {
    č: "c",
    ć: "c",
    đ: "d",
    š: "s",
    ž: "z",
    à: "a",
    á: "a",
    â: "a",
    ä: "a",
    å: "a",
    è: "e",
    é: "e",
    ê: "e",
    ë: "e",
    ì: "i",
    í: "i",
    î: "i",
    ï: "i",
    ò: "o",
    ó: "o",
    ô: "o",
    ö: "o",
    ù: "u",
    ú: "u",
    û: "u",
    ü: "u",
    ý: "y",
    ÿ: "y",
    ñ: "n",
    ß: "ss",
  };

  function slugify(title) {
    let folded = "";
    for (const ch of String(title || "").toLocaleLowerCase("sl")) {
      folded += FOLD[ch] || ch;
    }
    const slug = folded
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);
    return slug || "osnutek";
  }

  function uniqueId(title, drafts) {
    const base = slugify(title);
    const taken = new Set(
      (drafts || []).map(function (draft) {
        return draft.id;
      })
    );
    if (!taken.has(base)) return base;
    for (let i = 2; i < 1000; i += 1) {
      const next = base + "-" + i;
      if (!taken.has(next)) return next;
    }
    return base + "-" + Math.random().toString(36).slice(2, 8);
  }

  function normalizeDraft(raw) {
    const out = {
      id: String(raw.id),
      title: raw.title == null ? "" : String(raw.title),
      kind: raw.kind == null ? "" : String(raw.kind),
      status: raw.status == null ? "" : String(raw.status),
      langs: raw.langs == null ? "" : String(raw.langs),
      date: raw.date == null ? "" : String(raw.date),
    };
    OPTIONAL.forEach(function (key) {
      if (raw[key] == null || raw[key] === "") return;
      out[key] = raw[key];
    });
    if (raw.archived === true) out.archived = true;
    Object.keys(raw).forEach(function (key) {
      if (KNOWN.indexOf(key) !== -1) return;
      out[key] = raw[key];
    });
    return out;
  }

  function storeError(code) {
    const error = new Error(code);
    error.code = code;
    return error;
  }

  function parseStore(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      throw storeError("bad-json");
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) throw storeError("bad-json");
    if (data.version != null && Number(data.version) !== 1) throw storeError("bad-version");
    if (!Array.isArray(data.drafts)) throw storeError("bad-json");
    const seen = new Set();
    data.drafts.forEach(function (raw) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw storeError("bad-json");
      if (typeof raw.id !== "string" || !raw.id.trim()) throw storeError("bad-json");
      if (seen.has(raw.id)) throw storeError("bad-json");
      seen.add(raw.id);
    });
    return { version: 1, drafts: data.drafts };
  }

  function serializeStore(store) {
    const drafts = (store.drafts || []).map(normalizeDraft);
    return JSON.stringify({ version: 1, drafts: drafts }, null, 2) + "\n";
  }

  function blankDraft(drafts) {
    return {
      id: uniqueId("nov-osnutek", drafts),
      title: "Nov osnutek",
      kind: "objava",
      status: "osnutek",
      langs: "",
      date: formatNowLjubljana(new Date()),
      source: "",
      comment: "",
      notes: "",
      sl: "",
      en: "",
    };
  }

  function duplicateDraft(draft, drafts) {
    const copy = JSON.parse(JSON.stringify(draft));
    delete copy.archived;
    copy.id = uniqueId((draft.title || draft.id || "osnutek") + " kopija", drafts);
    copy.title = draft.title ? draft.title + " (kopija)" : "Kopija";
    if (copy.status === "objavljeno") copy.status = "osnutek";
    return copy;
  }

  function matchesQuery(draft, query) {
    const words = String(query || "")
      .trim()
      .toLocaleLowerCase("sl")
      .split(/\s+/)
      .filter(Boolean);
    if (!words.length) return true;
    const hay = [draft.title, draft.kind, draft.status, draft.langs, draft.date, draft.source, draft.comment, draft.notes, draft.sl, draft.en, draft.enAlt, draft.enAltLabel]
      .filter(function (part) {
        return part != null && part !== "";
      })
      .join("\n")
      .toLocaleLowerCase("sl");
    return words.every(function (word) {
      return hay.indexOf(word) !== -1;
    });
  }

  function sortDrafts(list, mode) {
    const copy = list.slice();
    copy.sort(function (a, b) {
      if (mode === "title") {
        return String(a.title || "").localeCompare(String(b.title || ""), "sl", { sensitivity: "base" });
      }
      const aTime = parseDraftDate(a.date);
      const bTime = parseDraftDate(b.date);
      if (aTime == null && bTime == null) {
        return String(a.title || "").localeCompare(String(b.title || ""), "sl", { sensitivity: "base" });
      }
      if (aTime == null) return 1;
      if (bTime == null) return -1;
      const diff = mode === "oldest" ? aTime - bTime : bTime - aTime;
      if (diff) return diff;
      return String(a.title || "").localeCompare(String(b.title || ""), "sl", { sensitivity: "base" });
    });
    return copy;
  }

  function inArchiveView(draft, archive) {
    return (draft.archived === true) === !!archive;
  }

  function visibleDrafts(drafts, options) {
    const opts = options || {};
    const filtered = (drafts || []).filter(function (draft) {
      if (!inArchiveView(draft, opts.archive)) return false;
      if (opts.kind && opts.kind !== "vse" && draft.kind !== opts.kind) return false;
      if (opts.status && opts.status !== "vse" && draft.status !== opts.status) return false;
      return matchesQuery(draft, opts.query || "");
    });
    return sortDrafts(filtered, opts.sort || "newest");
  }

  function chipCounts(drafts, options) {
    const opts = options || {};
    const pool = (drafts || []).filter(function (draft) {
      return inArchiveView(draft, opts.archive) && matchesQuery(draft, opts.query || "");
    });
    const statusOk = function (draft) {
      return !opts.status || opts.status === "vse" || draft.status === opts.status;
    };
    const kindOk = function (draft) {
      return !opts.kind || opts.kind === "vse" || draft.kind === opts.kind;
    };
    const counts = {
      archive: (drafts || []).filter(function (draft) {
        return draft.archived === true && matchesQuery(draft, opts.query || "");
      }).length,
    };
    ["vse"].concat(KINDS).forEach(function (kind) {
      counts["kind:" + kind] = pool.filter(function (draft) {
        return statusOk(draft) && (kind === "vse" || draft.kind === kind);
      }).length;
    });
    ["vse"].concat(STATUSES).forEach(function (status) {
      counts["status:" + status] = pool.filter(function (draft) {
        return kindOk(draft) && (status === "vse" || draft.status === status);
      }).length;
    });
    return counts;
  }

  function primaryText(draft) {
    if (draft.sl) return String(draft.sl);
    if (draft.en) return String(draft.en);
    if (draft.enAlt) return String(draft.enAlt);
    return "";
  }

  function previewText(draft) {
    const flat = primaryText(draft).replace(/\s+/g, " ").trim() || String(draft.notes || "").replace(/\s+/g, " ").trim();
    if (!flat) return "";
    const chars = Array.from(flat);
    if (chars.length <= 160) return flat;
    return chars.slice(0, 159).join("") + "…";
  }

  function commitMessage(action, title) {
    const name =
      String(title || "brez naslova")
        .replace(/[\r\n]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 72) || "brez naslova";
    const quoted = name.replace(/"/g, "'");
    switch (action) {
      case "create-file":
        return "osnutki: ustvari prazno datoteko";
      case "add":
        return 'osnutki: dodaj "' + quoted + '"';
      case "edit":
        return 'osnutki: uredi "' + quoted + '"';
      case "status":
        return 'osnutki: status "' + quoted + '"';
      case "duplicate":
        return 'osnutki: podvoji "' + quoted + '"';
      case "archive":
        return 'osnutki: arhiviraj "' + quoted + '"';
      case "restore":
        return 'osnutki: obnovi "' + quoted + '"';
      case "delete":
        return 'osnutki: izbriši "' + quoted + '"';
      default:
        return 'osnutki: shrani "' + quoted + '"';
    }
  }

  return {
    KINDS: KINDS,
    STATUSES: STATUSES,
    LIMITS: LIMITS,
    KIND_LABEL: KIND_LABEL,
    STATUS_LABEL: STATUS_LABEL,
    KIND_FILTER: KIND_FILTER,
    STATUS_FILTER: STATUS_FILTER,
    ERROR_TEXT: ERROR_TEXT,
    explainError: explainError,
    escapeHtml: escapeHtml,
    safeUrl: safeUrl,
    charCount: charCount,
    wordCount: wordCount,
    wordLabel: wordLabel,
    parseDraftDate: parseDraftDate,
    formatNowLjubljana: formatNowLjubljana,
    slugify: slugify,
    uniqueId: uniqueId,
    normalizeDraft: normalizeDraft,
    parseStore: parseStore,
    serializeStore: serializeStore,
    blankDraft: blankDraft,
    duplicateDraft: duplicateDraft,
    matchesQuery: matchesQuery,
    sortDrafts: sortDrafts,
    visibleDrafts: visibleDrafts,
    chipCounts: chipCounts,
    primaryText: primaryText,
    previewText: previewText,
    commitMessage: commitMessage,
  };
});
