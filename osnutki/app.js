(function () {
  "use strict";

  var M = globalThis.OsnutkiModel;
  var G = globalThis.OsnutkiGithub;
  var TOKEN_KEY = "osnutki.token";

  var S = {
    token: readToken(),
    phase: "boot",
    notice: "",
    store: null,
    sha: null,
    dirty: false,
    saveState: "saved",
    banner: null,
    recovery: null,
    query: "",
    kind: "vse",
    status: "vse",
    sort: "newest",
    archive: false,
    showAlt: null,
    focus: "",
    lastTitle: "",
    pendingAction: "",
    pendingTitle: "",
    online: typeof navigator === "undefined" ? true : navigator.onLine,
    session: 0,
    editGen: 0,
    timer: 0,
    chain: Promise.resolve(),
    copied: "",
    saveAction: "edit",
    saveTitle: "",
    storageWarning: "",
    ctrl: new AbortController(),
  };

  function readToken() {
    try {
      return localStorage.getItem(TOKEN_KEY) || "";
    } catch (error) {
      return "";
    }
  }

  function writeToken(value) {
    try {
      if (value) localStorage.setItem(TOKEN_KEY, value);
      else localStorage.removeItem(TOKEN_KEY);
      return true;
    } catch (error) {
      return false;
    }
  }

  function esc(value) {
    return M.escapeHtml(value);
  }

  function formatInt(value) {
    return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  function scrub(text) {
    var value = String(text || "");
    if (S.token) value = value.split(S.token).join("•••");
    return value;
  }

  function makeClient() {
    return new G.ContentsClient({ token: S.token, signal: S.ctrl.signal });
  }

  function nextSession() {
    S.session += 1;
    clearTimeout(S.timer);
    if (S.ctrl) S.ctrl.abort();
    S.ctrl = new AbortController();
    return S.session;
  }

  function currentView() {
    var raw = location.hash || "#/";
    if (raw.indexOf("#/o/") === 0) {
      var id = raw.slice(4);
      try {
        id = decodeURIComponent(id);
      } catch (error) {
        /* keep the raw id */
      }
      return { name: "edit", id: id };
    }
    return { name: "list" };
  }

  function currentDraft() {
    if (!S.store || currentView().name !== "edit") return null;
    var id = currentView().id;
    for (var i = 0; i < S.store.drafts.length; i += 1) {
      if (S.store.drafts[i].id === id) return S.store.drafts[i];
    }
    return null;
  }

  function ask(title, body, okLabel, danger) {
    var dialog = document.getElementById("ask");
    document.getElementById("ask-title").textContent = title;
    document.getElementById("ask-body").textContent = body;
    var ok = document.getElementById("ask-ok");
    ok.textContent = okLabel;
    ok.className = danger ? "btn btn-danger" : "btn btn-primary";
    return new Promise(function (resolve) {
      function onClose() {
        dialog.removeEventListener("close", onClose);
        resolve(dialog.returnValue === "ok");
      }
      dialog.addEventListener("close", onClose);
      dialog.showModal();
    });
  }

  function bannerModel() {
    if (S.banner) return S.banner;
    if (!S.online && S.phase === "app") {
      return {
        tone: "warn",
        text: "Ni povezave. Bereš lahko naprej. Shranim, ko boš spet na vezi.",
      };
    }
    if (S.saveState === "error" && S.notice) return { tone: "bad", text: S.notice };
    return null;
  }

  function bannerHtml() {
    var banner = bannerModel();
    if (!banner) return "";
    var actions = "";
    if (banner.recovery) {
      actions =
        '<div class="btn-row"><button type="button" class="btn btn-primary" data-action="apply-recovery">Vseeno shrani mojo različico</button><button type="button" class="btn btn-ghost" data-action="dismiss-banner">Obdrži naloženo</button></div>';
    }
    return '<div class="banner ' + esc(banner.tone || "info") + '" role="status"><p>' + esc(scrub(banner.text)) + "</p>" + actions + "</div>";
  }

  function statusHtml() {
    var labels = {
      saved: "Shranjeno",
      dirty: "Neshranjeno",
      saving: "Shranjujem…",
      error: "Ni shranjeno",
    };
    return (
      '<span class="pill"><span class="dot" data-save-dot data-state="' +
      esc(S.saveState) +
      '"></span><span data-save-label>' +
      esc(labels[S.saveState] || "Shranjeno") +
      "</span></span>"
    );
  }

  function paintStatus() {
    var labels = {
      saved: "Shranjeno",
      dirty: "Neshranjeno",
      saving: "Shranjujem…",
      error: "Ni shranjeno",
    };
    document.querySelectorAll("[data-save-label]").forEach(function (el) {
      el.textContent = labels[S.saveState] || "Shranjeno";
    });
    document.querySelectorAll("[data-save-dot]").forEach(function (el) {
      el.dataset.state = S.saveState;
    });
    document.querySelectorAll("[data-action=save]").forEach(function (btn) {
      btn.disabled = S.saveState === "saving" || !S.dirty;
      btn.textContent = S.saveState === "saving" ? "Shranjujem…" : "Shrani";
    });
  }

  function paintBanner() {
    var host = document.getElementById("banner-host");
    if (!host) return;
    host.innerHTML = bannerHtml();
  }

  function countHtml(field, limit, overText) {
    return '<p class="countline" data-count-for="' + field + '" data-limit="' + limit + '" data-over="' + esc(overText) + '"></p>';
  }

  function paintCount(field) {
    var draft = currentDraft();
    var el = document.querySelector('[data-count-for="' + field + '"]');
    if (!el) return;
    var value = draft && draft[field] ? String(draft[field]) : "";
    var limit = Number(el.dataset.limit) || M.LIMITS.post;
    var count = M.charCount(value);
    var words = M.wordCount(value);
    var over = count > limit;
    var near = !over && count > Math.floor(limit * 0.9);
    el.className = "countline" + (over ? " over" : near ? " near" : "");
    var shown = formatInt(count) + " / " + formatInt(limit);
    if (over) shown += " · " + el.dataset.over;
    else if (value) shown += " · " + formatInt(words) + " " + M.wordLabel(words);
    el.textContent = shown;
    var box = document.querySelector('textarea[data-field="' + field + '"]');
    if (box) box.classList.toggle("over", over);
    var button = document.querySelector('[data-action=copy][data-copy="' + field + '"]');
    if (button) button.disabled = !value;
  }

  function paintDateHint() {
    var el = document.getElementById("date-hint");
    var draft = currentDraft();
    if (!el || !draft) return;
    if (!draft.date) {
      el.textContent = "Primer: 2. december 2026, 10:50 (Europe/Ljubljana)";
      return;
    }
    el.textContent = M.parseDraftDate(draft.date)
      ? "Datum znam razvrstiti."
      : "Tega datuma ne znam razvrstiti. Primer: 2. december 2026";
  }

  function markDirty() {
    S.dirty = true;
    S.editGen += 1;
    S.saveState = "dirty";
    S.notice = "";
    if (S.banner && !S.banner.recovery) S.banner = null;
    paintStatus();
    paintBanner();
    clearTimeout(S.timer);
    S.timer = setTimeout(function () {
      enqueueSave("edit", S.lastTitle);
    }, 2500);
  }

  function enqueueSave(action, title) {
    if (action) S.saveAction = action;
    if (title) S.saveTitle = title;
    clearTimeout(S.timer);
    var act = action || S.saveAction || "edit";
    var ttl = title || S.saveTitle || S.lastTitle;
    var run = function () {
      return performSave(act, ttl);
    };
    S.chain = S.chain.then(run, run);
    return S.chain;
  }

  async function performSave(action, title) {
    var session = S.session;
    if (!S.dirty || !S.store || S.phase !== "app") return;
    if (!navigator.onLine) {
      S.online = false;
      S.saveState = "error";
      S.notice = M.explainError({ code: "network" });
      paintStatus();
      paintBanner();
      return;
    }
    S.saveState = "saving";
    var gen = S.editGen;
    var text = M.serializeStore(S.store);
    var name = title || (currentDraft() && currentDraft().title) || S.lastTitle || "osnutki";
    var message = M.commitMessage(action || "edit", name);
    paintStatus();
    var result = await G.saveOrReload(makeClient(), {
      text: text,
      sha: S.sha,
      message: message,
      parseStore: M.parseStore,
    });
    if (session !== S.session) return;
    if (result.status === "saved") {
      S.sha = result.sha;
      if (S.editGen !== gen) {
        S.dirty = true;
        S.saveState = "dirty";
        paintStatus();
        clearTimeout(S.timer);
        S.timer = setTimeout(function () {
          enqueueSave("edit", S.lastTitle);
        }, 2500);
        return;
      }
      S.dirty = false;
      S.saveState = "saved";
      S.notice = "";
      paintStatus();
      paintBanner();
      if (currentView().name === "list") paintResults();
      return;
    }
    if (result.status === "conflict") {
      S.recovery = JSON.parse(JSON.stringify(S.store.drafts));
      S.store = result.store;
      S.sha = result.sha;
      S.dirty = false;
      S.editGen += 1;
      clearTimeout(S.timer);
      S.saveState = "saved";
      S.notice = "";
      S.banner = { tone: "warn", text: M.explainError({ code: "conflict" }), recovery: true };
      render();
      return;
    }
    S.dirty = true;
    S.saveState = "error";
    S.notice = M.explainError(result.error);
    paintStatus();
    paintBanner();
  }

  async function boot() {
    var session = nextSession();
    S.banner = null;
    S.recovery = null;
    if (!S.token) {
      S.phase = "login";
      render();
      return;
    }
    S.phase = "loading";
    render();
    var result = await G.loadFile(makeClient(), M.parseStore);
    if (session !== S.session) return;
    S.phase = G.phaseForLoad(result);
    if (result.status === "ready") {
      S.store = result.store;
      S.sha = result.sha;
      S.dirty = false;
      S.saveState = "saved";
      S.notice = "";
      render();
      return;
    }
    if (result.status === "missing") {
      S.notice = "";
      render();
      return;
    }
    S.notice = M.explainError(result.error);
    if (S.phase === "login") {
      S.token = "";
      writeToken("");
    }
    render();
  }

  async function createEmptyFile() {
    var session = S.session;
    S.phase = "loading";
    render();
    var result = await G.createEmpty(makeClient(), {
      serializeStore: M.serializeStore,
      parseStore: M.parseStore,
      message: M.commitMessage("create-file"),
    });
    if (session !== S.session) return;
    if (result.status === "saved" || result.status === "conflict") {
      S.store = result.store;
      S.sha = result.sha;
      S.phase = "app";
      S.dirty = false;
      S.saveState = "saved";
      S.notice = "";
      if (result.status === "conflict") {
        S.banner = {
          tone: "info",
          text: "Datoteka je že obstajala, zato sem naložil njo in nisem pisal preko nje.",
        };
      }
      render();
      return;
    }
    S.phase = "missing";
    S.notice = M.explainError(result.error);
    render();
  }

  function chip(filter, value, label) {
    var pressed = (filter === "kind" ? S.kind : S.status) === value;
    return (
      '<button type="button" class="chip" data-action="filter" data-filter="' +
      filter +
      '" data-value="' +
      esc(value) +
      '" aria-pressed="' +
      (pressed ? "true" : "false") +
      '">' +
      esc(label) +
      ' <span class="count" data-count="' +
      filter +
      ":" +
      esc(value) +
      '"></span></button>'
    );
  }

  function resultsHtml() {
    if (!S.store) return "";
    var drafts = M.visibleDrafts(S.store.drafts, {
      query: S.query,
      kind: S.kind,
      status: S.status,
      sort: S.sort,
      archive: S.archive,
    });
    if (!drafts.length) {
      var untouched = !S.query && S.kind === "vse" && S.status === "vse";
      if (S.archive && untouched) {
        return '<div class="empty"><h2>Arhiv je prazen</h2><p>Arhivirani osnutki se pokažejo tukaj.</p></div>';
      }
      if (untouched) {
        return '<div class="empty"><h2>Še ni osnutkov</h2><p>Dodaj prvo objavo, idejo ali članek.</p><p><button type="button" class="btn btn-primary" data-action="new">Nov osnutek</button></p></div>';
      }
      return '<div class="empty"><h2>Ni zadetkov</h2><p>Spremeni iskanje ali filtre.</p></div>';
    }
    return (
      '<div class="list">' +
      drafts
        .map(function (draft) {
          var preview = M.previewText(draft);
          var count = M.charCount(M.primaryText(draft));
          var over = draft.kind === "objava" && count > M.LIMITS.post;
          var when = String(draft.date || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
          var meta = esc(when || "brez datuma");
          if (draft.langs) meta += " · " + esc(draft.langs);
          var countHtml = count
            ? '<span class="' + (over ? "over" : "") + '">' + formatInt(count) + " znakov</span>"
            : "<span></span>";
          var options = M.STATUSES.slice();
          if (draft.status && options.indexOf(draft.status) === -1) options.push(draft.status);
          return (
            '<article class="card">' +
            '<div class="card-top"><span class="badges"><span class="badge kind-' +
            esc(draft.kind) +
            '">' +
            esc(M.KIND_LABEL[draft.kind] || draft.kind || "Osnutek") +
            "</span>" +
            (draft.archived ? '<span class="badge">Arhiv</span>' : "") +
            "</span>" +
            '<label class="sr" for="status-' +
            esc(draft.id) +
            '">Status</label>' +
            '<select class="status-select" id="status-' +
            esc(draft.id) +
            '" data-action="card-status" data-id="' +
            esc(draft.id) +
            '">' +
            options
              .map(function (status) {
                return (
                  '<option value="' +
                  esc(status) +
                  '"' +
                  (status === draft.status ? " selected" : "") +
                  ">" +
                  esc(M.STATUS_LABEL[status] || status) +
                  "</option>"
                );
              })
              .join("") +
            "</select></div>" +
            '<button type="button" class="card-open" data-action="open" data-id="' +
            esc(draft.id) +
            '">' +
            '<span class="card-title">' +
            esc(draft.title || "Brez naslova") +
            "</span>" +
            '<span class="preview">' +
            esc(preview || "Še brez besedila") +
            "</span>" +
            '<span class="meta"><span>' +
            meta +
            "</span>" +
            countHtml +
            "</span></button></article>"
          );
        })
        .join("") +
      "</div>"
    );
  }

  function paintResults() {
    var host = document.getElementById("results");
    if (host) host.innerHTML = resultsHtml();
  }

  function paintCounts() {
    if (!S.store) return;
    var counts = M.chipCounts(S.store.drafts, {
      query: S.query,
      kind: S.kind,
      status: S.status,
      archive: S.archive,
    });
    document.querySelectorAll("[data-count]").forEach(function (el) {
      var value = counts[el.dataset.count];
      el.textContent = value == null ? "" : String(value);
    });
  }

  function segment(field, value, entries) {
    var options = entries.slice();
    if (value && !options.some(function (item) { return item[0] === value; })) options.push([value, value]);
    return (
      '<div class="segment" role="radiogroup" aria-label="' +
      esc(field === "kind" ? "Vrsta" : "Status") +
      '">' +
      options
        .map(function (item) {
          var on = item[0] === value;
          return (
            '<button type="button" class="seg" role="radio" aria-checked="' +
            (on ? "true" : "false") +
            '" data-action="segment" data-field="' +
            field +
            '" data-value="' +
            esc(item[0]) +
            '">' +
            esc(item[1]) +
            "</button>"
          );
        })
        .join("") +
      "</div>"
    );
  }

  function copyButton(field, label) {
    var draft = currentDraft();
    var disabled = !draft || !draft[field];
    return (
      '<button type="button" class="btn btn-ghost" data-action="copy" data-copy="' +
      field +
      '"' +
      (disabled ? " disabled" : "") +
      ">" +
      esc(S.copied === field ? "Kopirano" : label) +
      "</button>"
    );
  }

  function editorHtml(draft) {
    var showAlt = S.showAlt === true || (S.showAlt == null && !!(draft.enAlt || draft.enAltLabel));
    S.showAlt = showAlt;
    var link = M.safeUrl(draft.source);
    var kindOptions = M.KINDS.map(function (kind) { return [kind, M.KIND_LABEL[kind]]; });
    var statusOptions = M.STATUSES.map(function (status) { return [status, M.STATUS_LABEL[status]]; });
    return (
      '<div class="topbar"><div class="topbar-inner">' +
      '<button type="button" class="btn btn-ghost" data-action="back">Nazaj</button>' +
      '<strong class="top-title" id="draft-heading">' +
      esc(draft.title || "Brez naslova") +
      "</strong>" +
      statusHtml() +
      '<button type="button" class="btn btn-primary" data-action="save"' +
      (S.dirty ? "" : " disabled") +
      ">Shrani</button></div></div>" +
      '<div id="banner-host">' +
      bannerHtml() +
      "</div>" +
      '<div class="wrap"><label for="title">Naslov</label>' +
      '<input class="title" id="title" data-field="title" value="' +
      esc(draft.title || "") +
      '" autocomplete="off">' +
      "<label>Status</label>" +
      segment("status", draft.status, statusOptions) +
      "<label>Vrsta</label>" +
      segment("kind", draft.kind, kindOptions) +
      '<p class="hint">Meja za LinkedIn objavo je 3.000 znakov. Daljše besedilo lahko ostane, števec postane rdeč.</p>' +
      '<div class="field-head"><label for="sl">Slovensko besedilo</label>' +
      copyButton("sl", "Kopiraj SL") +
      "</div>" +
      '<textarea class="body" id="sl" lang="sl" data-field="sl">' +
      esc(draft.sl || "") +
      "</textarea>" +
      countHtml("sl", M.LIMITS.post, "predolgo za LinkedIn") +
      '<div class="field-head"><label for="en">Angleško besedilo</label>' +
      copyButton("en", "Kopiraj EN") +
      "</div>" +
      '<textarea class="body" id="en" lang="en" data-field="en">' +
      esc(draft.en || "") +
      "</textarea>" +
      countHtml("en", M.LIMITS.post, "predolgo za LinkedIn") +
      (showAlt
        ? '<div class="field-head"><label for="enAlt">' +
          esc(draft.enAltLabel || "Druga angleška različica") +
          "</label>" +
          copyButton("enAlt", "Kopiraj EN 2") +
          "</div>" +
          '<label for="enAltLabel">Oznaka različice</label><input id="enAltLabel" data-field="enAltLabel" value="' +
          esc(draft.enAltLabel || "") +
          '" autocomplete="off">' +
          '<textarea class="body" id="enAlt" lang="en" data-field="enAlt">' +
          esc(draft.enAlt || "") +
          "</textarea>" +
          countHtml("enAlt", M.LIMITS.post, "predolgo za LinkedIn") +
          '<p><button type="button" class="btn btn-ghost" data-action="remove-alt">Odstrani drugo različico</button></p>'
        : '<p><button type="button" class="btn btn-ghost" data-action="add-alt">Dodaj drugo angleško različico</button></p>') +
      '<div class="field-head"><label for="comment">Prvi komentar</label>' +
      copyButton("comment", "Kopiraj komentar") +
      "</div>" +
      '<textarea class="notes" id="comment" lang="sl" data-field="comment">' +
      esc(draft.comment || "") +
      "</textarea>" +
      countHtml("comment", M.LIMITS.comment, "predolgo za komentar na LinkedInu") +
      '<p class="section-label">Podrobnosti</p>' +
      '<div class="grid-2"><div><label for="langs">Jeziki</label><input id="langs" data-field="langs" value="' +
      esc(draft.langs || "") +
      '" placeholder="SL in EN" autocomplete="off"></div>' +
      '<div><label for="date">Datum</label><div class="date-row"><input id="date" data-field="date" value="' +
      esc(draft.date || "") +
      '" autocomplete="off"><button type="button" class="btn btn-ghost" data-action="today">Danes</button></div>' +
      '<p class="hint" id="date-hint"></p></div></div>' +
      '<label for="source">Vir</label><input id="source" data-field="source" value="' +
      esc(draft.source || "") +
      '" autocomplete="off" inputmode="url">' +
      (link ? '<p class="hint"><a href="' + esc(link) + '" target="_blank" rel="noopener noreferrer">Odpri vir</a></p>' : "") +
      '<label for="notes">Opombe</label><textarea class="notes" id="notes" data-field="notes">' +
      esc(draft.notes || "") +
      "</textarea>" +
      '<div class="editor-actions"><button type="button" class="btn btn-ghost" data-action="duplicate">Podvoji</button>' +
      (draft.archived
        ? '<button type="button" class="btn btn-ghost" data-action="restore">Vrni na seznam</button>'
        : '<button type="button" class="btn btn-ghost" data-action="archive">Arhiviraj</button>') +
      '<button type="button" class="btn btn-danger" data-action="delete">Izbriši</button></div>' +
      '<p class="foot">Shranjujem v zasebni repo rokkokalj/personal. Samodejno nekaj sekund po premoru, ali takoj z gumbom Shrani. Odjava je na seznamu.</p></div>'
    );
  }

  function listHtml() {
    return (
      '<div class="topbar"><div class="topbar-inner"><div><h1 class="brand">Osnutki</h1>' +
      statusHtml() +
      '</div><span class="spacer"></span><button type="button" class="btn btn-primary" data-action="new">Nov osnutek</button></div></div>' +
      '<div id="banner-host">' +
      bannerHtml() +
      '</div><div class="wrap"><p class="lede">LinkedIn objave, ideje in članki.</p>' +
      (S.storageWarning ? '<p class="banner warn" role="status">' + esc(S.storageWarning) + "</p>" : "") +
      '<div class="quiet-row"><button type="button" class="btn btn-ghost" data-action="refresh">Osveži</button><button type="button" class="btn btn-ghost" data-action="logout">Odjava</button></div>' +
      '<label class="sr" for="q">Iskanje</label><input id="q" class="search" type="search" enterkeyhint="search" data-action="search" placeholder="Išči po naslovu, besedilu, opombah" value="' +
      esc(S.query) +
      '">' +
      '<div class="chips" role="toolbar" aria-label="Vrsta">' +
      chip("kind", "vse", "Vse") +
      chip("kind", "objava", "Objave") +
      chip("kind", "ideja", "Ideje") +
      chip("kind", "clanek", "Članki") +
      "</div>" +
      '<div class="chips" role="toolbar" aria-label="Status">' +
      chip("status", "vse", "Vsi") +
      chip("status", "osnutek", "Osnutek") +
      chip("status", "pregled", "V pregledu") +
      chip("status", "objavljeno", "Objavljeno") +
      chip("status", "ideja", "Ideja") +
      "</div>" +
      '<div class="toolbar"><button type="button" class="textbtn" data-action="archive-toggle" aria-pressed="' +
      (S.archive ? "true" : "false") +
      '">Arhiv <span class="count" data-count="archive"></span></button>' +
      '<label>Razvrstitev <select data-action="sort">' +
      '<option value="newest"' +
      (S.sort === "newest" ? " selected" : "") +
      ">Najprej najnovejše</option>" +
      '<option value="oldest"' +
      (S.sort === "oldest" ? " selected" : "") +
      ">Najprej najstarejše</option>" +
      '<option value="title"' +
      (S.sort === "title" ? " selected" : "") +
      ">Po naslovu</option></select></label></div>" +
      '<div id="results">' +
      resultsHtml() +
      '</div><p class="foot">Besedila so v zasebnem repu rokkokalj/personal, datoteka osnutki/drafts.json. Ta stran jih ne hrani.</p></div>'
    );
  }

  function loginHtml() {
    return (
      '<div class="topbar"><div class="topbar-inner"><h1 class="brand">Osnutki</h1></div></div>' +
      '<div class="wrap"><p class="lede">LinkedIn objave, ideje in članki, na enem mestu.</p>' +
      '<section class="panel"><h2>Povezava z zasebnim repom</h2>' +
      "<p>Besedila živijo v zasebnem repu <strong>rokkokalj/personal</strong>, v datoteki <strong>osnutki/drafts.json</strong>. Ta javna stran hrani samo orodje. Žeton ostane v tem brskalniku in gre samo na api.github.com.</p>" +
      '<form id="login-form"><label for="token">Fine-grained žeton</label>' +
      '<input id="token" name="token" type="password" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="github_pat_…">' +
      '<label class="check"><input type="checkbox" id="show-token"> Pokaži žeton</label>' +
      (S.notice ? '<p class="banner bad" role="alert">' + esc(scrub(S.notice)) + "</p>" : "") +
      '<p><button type="submit" class="btn btn-primary">Naloži osnutke</button></p></form></section>' +
      '<section class="panel"><h2>Kako ustvariš žeton</h2><ol>' +
      '<li>Odpri <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer">nov fine-grained žeton</a>.</li>' +
      "<li>Ime lahko je Osnutki. Veljavnost izberi sam.</li>" +
      "<li>Repository access: <strong>Only select repositories</strong> in obkljukaj samo <strong>rokkokalj/personal</strong>.</li>" +
      "<li>Permissions → Repository permissions → <strong>Contents: Read and write</strong>. Vse drugo pusti na No access. Account permissions pusti prazne.</li>" +
      "<li>Generate token in žeton prilepi zgoraj.</li></ol>" +
      '<p class="hint">Z gumbom Odjava ta brskalnik žeton pozabi. Na GitHubu ga prekličeš posebej, na <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener noreferrer">seznamu žetonov</a>.</p></section></div>'
    );
  }

  function missingHtml() {
    return (
      '<div class="topbar"><div class="topbar-inner"><h1 class="brand">Osnutki</h1></div></div>' +
      '<div class="wrap"><section class="panel"><h2>Še ni datoteke</h2>' +
      "<p>Žeton deluje. V rokkokalj/personal še ni <strong>osnutki/drafts.json</strong>. Ustvarim lahko prazno datoteko z verzijo 1 in brez osnutkov. Ker datoteke ni, s tem ne prepišem obstoječega besedila.</p>" +
      (S.notice ? '<p class="banner bad" role="alert">' + esc(scrub(S.notice)) + "</p>" : "") +
      '<div class="btn-row"><button type="button" class="btn btn-primary" data-action="create-empty">Ustvari prazno datoteko</button><button type="button" class="btn btn-ghost" data-action="logout">Odjava</button></div></section></div>'
    );
  }

  function errorHtml() {
    return (
      '<div class="topbar"><div class="topbar-inner"><h1 class="brand">Osnutki</h1></div></div>' +
      '<div class="wrap"><section class="panel"><h2>Ni šlo</h2><p>' +
      esc(scrub(S.notice || M.explainError({ code: "bad-response" }))) +
      '</p><p class="hint">Shranjevanje je ustavljeno, da ne prepišem datoteke.</p>' +
      '<div class="btn-row"><button type="button" class="btn btn-primary" data-action="retry">Poskusi znova</button><button type="button" class="btn btn-ghost" data-action="logout">Odjava</button></div></section></div>'
    );
  }

  function render() {
    var root = document.getElementById("app");
    var view = currentView();
    if (S.phase === "loading" || S.phase === "boot") {
      document.title = "Osnutki";
      root.innerHTML = '<p class="loading" role="status">Nalagam osnutke…</p>';
      return;
    }
    if (S.phase === "login") {
      document.title = "Osnutki";
      root.innerHTML = loginHtml();
      return;
    }
    if (S.phase === "missing") {
      document.title = "Osnutki";
      root.innerHTML = missingHtml();
      return;
    }
    if (S.phase === "error") {
      document.title = "Osnutki";
      root.innerHTML = errorHtml();
      return;
    }
    if (view.name === "edit") {
      var draft = currentDraft();
      if (!draft) {
        document.title = "Osnutki";
        root.innerHTML =
          '<div class="topbar"><div class="topbar-inner"><button type="button" class="btn btn-ghost" data-action="back">Nazaj</button><h1 class="brand">Osnutki</h1></div></div><div class="wrap"><div class="empty"><h2>Tega osnutka ni</h2><p>Morda je v arhivu ali je bil izbrisan.</p></div></div>';
        return;
      }
      S.lastTitle = draft.title || S.lastTitle;
      document.title = (draft.title || "Osnutek") + " · Osnutki";
      root.innerHTML = editorHtml(draft);
    } else {
      document.title = "Osnutki";
      root.innerHTML = listHtml();
      paintCounts();
    }
    afterRender();
  }

  function afterRender() {
    paintStatus();
    if (currentView().name === "edit" && currentDraft()) {
      ["sl", "en", "enAlt", "comment"].forEach(paintCount);
      paintDateHint();
    }
    if (S.focus === "title") {
      var title = document.querySelector("[data-field=title]");
      if (title) {
        title.focus();
        title.select();
      }
    } else if (S.focus === "back") {
      var back = document.querySelector("[data-action=back]");
      if (back) back.focus();
    }
    S.focus = "";
  }

  function goList(action, title) {
    if (action) S.pendingAction = action;
    if (title) S.pendingTitle = title;
    if (!location.hash || location.hash === "#" || location.hash === "#/") {
      var pending = S.pendingAction || "edit";
      var pendingTitle = S.pendingTitle || S.lastTitle;
      S.pendingAction = "";
      S.pendingTitle = "";
      if (S.dirty) enqueueSave(pending, pendingTitle);
      render();
      return;
    }
    location.hash = "#/";
  }

  function openHash(id) {
    var hash = "#/o/" + encodeURIComponent(id);
    if (location.hash === hash) {
      var action = S.pendingAction || "edit";
      var title = S.pendingTitle || S.lastTitle;
      S.pendingAction = "";
      S.pendingTitle = "";
      if (S.dirty) enqueueSave(action, title);
      render();
      return;
    }
    location.hash = hash;
  }

  async function copyField(field) {
    var draft = currentDraft();
    var text = draft && draft[field] != null ? String(draft[field]) : "";
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch (error) {
      var area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    S.copied = field;
    var button = document.querySelector('[data-action=copy][data-copy="' + field + '"]');
    if (button) button.textContent = "Kopirano";
    setTimeout(function () {
      if (S.copied !== field) return;
      S.copied = "";
      if (button && button.isConnected) {
        button.textContent =
          field === "sl" ? "Kopiraj SL" : field === "en" ? "Kopiraj EN" : field === "enAlt" ? "Kopiraj EN 2" : "Kopiraj komentar";
      }
    }, 1600);
  }

  async function onClick(event) {
    var button = event.target.closest("[data-action]");
    if (!button || button.disabled) return;
    var action = button.dataset.action;
    if (action === "logout") {
      var ok = await ask(
        "Odjava",
        "Žeton bom pozabil v tem brskalniku. Osnutki v zasebnem repu ostanejo. Na GitHubu žeton prekličeš posebej, če ga nočeš več.",
        "Odjava",
        false
      );
      if (!ok) return;
      nextSession();
      writeToken("");
      S.token = "";
      S.store = null;
      S.sha = null;
      S.dirty = false;
      S.banner = null;
      S.recovery = null;
      S.notice = "";
      S.phase = "login";
      location.hash = "#/";
      render();
      return;
    }
    if (action === "retry" || action === "refresh") {
      if (action === "refresh" && S.phase === "app" && S.dirty) {
        var discard = await ask(
          "Osvežim z GitHuba?",
          "Neshranjene spremembe na tem zaslonu bom zavrgel in naložil datoteko iz repa.",
          "Osveži",
          true
        );
        if (!discard) return;
        S.dirty = false;
        clearTimeout(S.timer);
      }
      await S.chain;
      boot();
      return;
    }
    if (action === "create-empty") {
      createEmptyFile();
      return;
    }
    if (action === "save") {
      enqueueSave("edit", (currentDraft() && currentDraft().title) || S.lastTitle);
      return;
    }
    if (action === "back") {
      goList("edit", S.lastTitle);
      return;
    }
    if (action === "new") {
      var created = M.blankDraft(S.store.drafts);
      S.store.drafts.push(created);
      S.showAlt = false;
      S.focus = "title";
      S.lastTitle = created.title;
      markDirty();
      S.pendingAction = "add";
      S.pendingTitle = created.title;
      openHash(created.id);
      return;
    }
    if (action === "open") {
      S.showAlt = null;
      S.focus = "back";
      var opened = S.store.drafts.filter(function (item) { return item.id === button.dataset.id; })[0];
      S.lastTitle = opened ? opened.title : "";
      openHash(button.dataset.id);
      return;
    }
    if (action === "filter") {
      if (button.dataset.filter === "kind") S.kind = button.dataset.value;
      else S.status = button.dataset.value;
      document.querySelectorAll('[data-filter="' + button.dataset.filter + '"]').forEach(function (el) {
        el.setAttribute("aria-pressed", el === button ? "true" : "false");
      });
      paintResults();
      paintCounts();
      return;
    }
    if (action === "archive-toggle") {
      S.archive = !S.archive;
      button.setAttribute("aria-pressed", S.archive ? "true" : "false");
      paintResults();
      paintCounts();
      return;
    }
    if (action === "segment") {
      var draft = currentDraft();
      if (!draft || draft[button.dataset.field] === button.dataset.value) return;
      draft[button.dataset.field] = button.dataset.value;
      button.parentElement.querySelectorAll(".seg").forEach(function (el) {
        el.setAttribute("aria-checked", el === button ? "true" : "false");
      });
      S.lastTitle = draft.title;
      markDirty();
      enqueueSave(button.dataset.field === "status" ? "status" : "edit", draft.title);
      return;
    }
    if (action === "today") {
      var dated = currentDraft();
      if (!dated) return;
      dated.date = M.formatNowLjubljana(new Date());
      var input = document.querySelector("[data-field=date]");
      if (input) input.value = dated.date;
      paintDateHint();
      markDirty();
      return;
    }
    if (action === "copy") {
      copyField(button.dataset.copy);
      return;
    }
    if (action === "add-alt") {
      var alt = currentDraft();
      if (!alt) return;
      alt.enAlt = alt.enAlt || "";
      if (!alt.enAltLabel) alt.enAltLabel = "Krajša različica";
      S.showAlt = true;
      markDirty();
      render();
      return;
    }
    if (action === "remove-alt") {
      var removed = currentDraft();
      if (!removed) return;
      delete removed.enAlt;
      delete removed.enAltLabel;
      S.showAlt = false;
      markDirty();
      render();
      return;
    }
    if (action === "duplicate") {
      var source = currentDraft();
      if (!source) return;
      var copy = M.duplicateDraft(source, S.store.drafts);
      var index = S.store.drafts.indexOf(source);
      S.store.drafts.splice(index + 1, 0, copy);
      S.showAlt = null;
      S.focus = "title";
      S.lastTitle = copy.title;
      markDirty();
      S.pendingAction = "duplicate";
      S.pendingTitle = copy.title;
      openHash(copy.id);
      return;
    }
    if (action === "archive" || action === "restore") {
      var target = currentDraft();
      if (!target) return;
      if (action === "archive") target.archived = true;
      else delete target.archived;
      var title = target.title;
      markDirty();
      goList(action, title);
      return;
    }
    if (action === "delete") {
      var doomed = currentDraft();
      if (!doomed) return;
      var confirmed = await ask(
        "Izbrišem osnutek?",
        "»" + (doomed.title || "Brez naslova") + "« bom izbrisal iz datoteke v zasebnem repu. To je trajno. Če ga hočeš samo umakniti s seznama, izberi Arhiviraj.",
        "Izbriši",
        true
      );
      if (!confirmed || currentDraft() !== doomed) return;
      var deletedTitle = doomed.title;
      S.store.drafts = S.store.drafts.filter(function (item) { return item !== doomed; });
      markDirty();
      goList("delete", deletedTitle);
      return;
    }
    if (action === "apply-recovery") {
      if (!S.recovery) return;
      S.store.drafts = S.recovery;
      S.recovery = null;
      S.banner = null;
      markDirty();
      enqueueSave("edit", S.lastTitle);
      render();
      return;
    }
    if (action === "dismiss-banner") {
      S.banner = null;
      S.recovery = null;
      paintBanner();
    }
  }

  function onInput(event) {
    var target = event.target;
    if (target.dataset.action === "search") {
      S.query = target.value;
      paintResults();
      paintCounts();
      return;
    }
    var field = target.dataset.field;
    if (!field) return;
    var draft = currentDraft();
    if (!draft) return;
    draft[field] = target.value;
    if (field === "title") {
      S.lastTitle = target.value;
      var heading = document.getElementById("draft-heading");
      if (heading) heading.textContent = target.value || "Brez naslova";
      document.title = (target.value || "Osnutek") + " · Osnutki";
    }
    if (field === "date") paintDateHint();
    if (field === "sl" || field === "en" || field === "enAlt" || field === "comment") paintCount(field);
    if (field === "source") {
      /* link refreshes on next full render; avoid rebuilding the textarea */
    }
    markDirty();
  }

  function onChange(event) {
    var target = event.target;
    if (target.id === "show-token") {
      var input = document.getElementById("token");
      if (input) input.type = target.checked ? "text" : "password";
      return;
    }
    if (target.dataset.action === "sort") {
      S.sort = target.value;
      paintResults();
      return;
    }
    if (target.dataset.action === "card-status") {
      var draft = null;
      S.store.drafts.forEach(function (item) {
        if (item.id === target.dataset.id) draft = item;
      });
      if (!draft || draft.status === target.value) return;
      draft.status = target.value;
      S.lastTitle = draft.title;
      markDirty();
      enqueueSave("status", draft.title);
      paintResults();
      paintCounts();
    }
  }

  function onSubmit(event) {
    if (event.target.id !== "login-form") return;
    event.preventDefault();
    var raw = document.getElementById("token").value;
    var token = String(raw || "")
      .trim()
      .replace(/^Bearer\s+/i, "")
      .replace(/\s+/g, "");
    if (!token) {
      S.notice = "Prilepi žeton.";
      render();
      return;
    }
    S.token = token;
    if (!writeToken(token)) {
      S.storageWarning = "Ta brskalnik žetona ni spravil. Ostal bo samo, dokler je zavihek odprt.";
    } else {
      S.storageWarning = "";
    }
    S.notice = "";
    boot();
  }

  document.getElementById("app").addEventListener("click", onClick);
  document.getElementById("app").addEventListener("input", onInput);
  document.getElementById("app").addEventListener("change", onChange);
  document.getElementById("app").addEventListener("submit", onSubmit);
  window.addEventListener("hashchange", function () {
    if (S.phase !== "app") return;
    var action = S.pendingAction || "edit";
    var title = S.pendingTitle || S.lastTitle;
    S.pendingAction = "";
    S.pendingTitle = "";
    if (S.dirty) enqueueSave(action, title);
    render();
  });
  window.addEventListener("online", function () {
    S.online = true;
    paintBanner();
    if (S.dirty && S.phase === "app") enqueueSave(S.saveAction || "edit", S.saveTitle || S.lastTitle);
  });
  window.addEventListener("offline", function () {
    S.online = false;
    paintBanner();
  });
  window.addEventListener("beforeunload", function (event) {
    if (!S.dirty) return;
    event.preventDefault();
    event.returnValue = "";
  });
  document.addEventListener("keydown", function (event) {
    if ((event.metaKey || event.ctrlKey) && event.key === "s") {
      event.preventDefault();
      if (S.phase === "app") enqueueSave("edit", (currentDraft() && currentDraft().title) || S.lastTitle);
    }
  });

  boot();
})();
