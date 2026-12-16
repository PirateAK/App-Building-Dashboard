/* App Building Dashboard — frontend logic */
"use strict";

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

const STATUSES = ["Idea", "Building", "MVP", "Testing", "Launched", "Shelved"];

const state = {
  projects: [],
  filter: "All",
  search: "",
  sort: "updated",
  journalId: null,
  drawerTab: "journal",
  miniCards: new Set(), // project ids currently minimized (persisted)
  localLaunch: false, // true only on a local copy with DASHBOARD_LOCAL=1
  chipOrder: null, // custom status-chip order (array of status names) or null
  embed: { open: false, collapsed: false, linksHere: false, url: "" },
  connections: [],
  providers: [],
  apiProjectId: null,
};

let currentEntries = []; // parsed login entries shown in the Logins tab

/* ---------- icons ---------- */
const ICONS = {
  close:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  pencil:
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>',
  trash:
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>',
  github:
    '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>',
  arrow:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>',
  copy:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
  wrench:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>',
  chevronUp:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 14 6-6 6 6"/></svg>',
  chevronDown:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 10 6 6 6-6"/></svg>',
  globe:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></svg>',
  play:
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a.7.7 0 0 0 1.07.6l10.2-6.5a.7.7 0 0 0 0-1.2L9.07 4.9A.7.7 0 0 0 8 5.5z"/></svg>',
  eye:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10.6 10.6a3 3 0 0 0 4.2 4.2M9.9 5A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17.4 17.4 0 0 1-2.4 3.3M6.1 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10.9 10.9 0 0 0 4-.7"/></svg>',
};

/* ---------- helpers ---------- */

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function safeHref(url) {
  return /^https?:\/\//i.test(url || "") ? url : null;
}

function relTime(isoString) {
  if (!isoString) return "";
  const d = new Date(isoString);
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return d.toLocaleDateString([], { year: "numeric", month: "short", day: "numeric" });
}

function fullStamp(isoString) {
  if (!isoString) return "";
  return new Date(isoString).toLocaleString([], {
    year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

function lastActivity(p) {
  return p.last_note_at || p.created_at;
}

function normalizeUrlClient(value) {
  value = (value || "").trim();
  if (value && !/^https?:\/\//i.test(value)) value = "https://" + value;
  return value;
}

async function api(path, opts = {}) {
  const url = path.startsWith("/") ? path.slice(1) : path; // relative: works from any origin
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  if (!res.ok) {
    let msg = res.statusText || "Request failed";
    try { msg = (await res.json()).detail || msg; } catch { /* keep default */ }
    throw new Error(msg);
  }
  if (res.status === 204) return null;
  return res.json();
}

let toastTimer;
function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
}

/* ---------- data ---------- */

async function refresh() {
  const [projects, connections] = await Promise.all([
    api("/api/projects"),
    api("/api/connections").catch(() => state.connections),
  ]);
  state.projects = projects;
  state.connections = connections;
  renderStats();
  renderChips();
  renderGrid();
  if (state.journalId !== null) {
    const p = state.projects.find((x) => x.id === state.journalId);
    if (p) {
      renderNotes(p);
      renderDrawerCounts(p);
      if (state.drawerTab === "logins") renderLoginsPane();
      else if (state.drawerTab === "apis") renderApiPane();
    } else {
      closeJournal();
    }
  }
}

/* ---------- rendering ---------- */

function renderStats() {
  const total = state.projects.length;
  const launched = state.projects.filter((p) => p.status === "Launched").length;
  const building = state.projects.filter((p) => p.status === "Building").length;
  const bits = [`${total} project${total === 1 ? "" : "s"}`];
  if (launched) bits.push(`${launched} launched`);
  if (building) bits.push(`${building} building`);
  $("#stats").textContent = bits.join(" · ");
}

function renderChips() {
  const counts = { All: state.projects.length };
  for (const s of STATUSES) {
    counts[s] = state.projects.filter((p) => p.status === s).length;
  }
  const list = ["All", ...orderedStatuses()];
  $("#statusChips").innerHTML = list
    .map((s, i) => {
      const cls = s === "All" ? "chip-all" : `chip-${s.toLowerCase()}`;
      const active = state.filter === s ? "active" : "";
      return `<button class="chip ${cls} ${active}" data-status="${s}" data-idx="${i}" title="${s === "All" ? "All projects" : "Drag to reorder, click to filter"}">
        <span class="led"></span>${s} <b>${counts[s]}</b></button>`;
    })
    .join("");
}

function orderedStatuses() {
  if (!state.chipOrder || !state.chipOrder.length) return [...STATUSES];
  const custom = state.chipOrder.filter((s) => STATUSES.includes(s));
  for (const s of STATUSES) if (!custom.includes(s)) custom.push(s);
  return custom;
}

function saveChipOrder() {
  try { localStorage.setItem("abd_chip_order", JSON.stringify(state.chipOrder)); } catch { /* private mode */ }
}

function syncChipMode() {
  const sel = $("#chipMode");
  if (sel) sel.value = state.chipOrder ? "custom" : "default";
}

function visibleProjects() {
  const q = state.search.trim().toLowerCase();
  let list = state.projects.filter((p) => {
    if (state.filter !== "All" && p.status !== state.filter) return false;
    if (!q) return true;
    const haystack = [p.name, p.pitch, ...p.notes.map((n) => n.body)]
      .join("\n")
      .toLowerCase();
    return haystack.includes(q);
  });
  const sorters = {
    updated: (a, b) => new Date(lastActivity(b)) - new Date(lastActivity(a)),
    newest: (a, b) => new Date(b.created_at) - new Date(a.created_at),
    oldest: (a, b) => new Date(a.created_at) - new Date(b.created_at),
    name: (a, b) => a.name.localeCompare(b.name),
  };
  return list.sort(sorters[state.sort] || sorters.updated);
}

function renderGrid() {
  const list = visibleProjects();
  const grid = $("#grid");
  const empty = $("#emptyState");

  if (!list.length) {
    grid.innerHTML = "";
    empty.classList.remove("hidden");
    if (!state.projects.length) {
      empty.innerHTML = `<span class="glyph">⌘</span>
        <h3>Workbench is empty</h3>
        <p>Add your first app project to start tracking builds.</p>`;
    } else {
      empty.innerHTML = `<span class="glyph">⌕</span>
        <h3>No matches</h3>
        <p>Nothing matches the current search / status filter.</p>`;
    }
    return;
  }

  empty.classList.add("hidden");
  grid.innerHTML = list    .map((p, i) => {
      const statusLower = p.status.toLowerCase();
      const previewHref = safeHref(p.preview_url);
      const buildHref = safeHref(p.build_url);
      const githubHref = safeHref(p.github_url);
      const isMini = state.miniCards.has(p.id);
      const conns = connectionsFor(p.id);
      const hasRun = state.localLaunch && (p.launch_cmd || "").trim();
      const meta =
        (p.note_count
          ? `<b>${p.note_count} entr${p.note_count === 1 ? "y" : "ies"}</b> · last ${relTime(p.last_note_at)}`
          : `no entries yet · added ${relTime(p.created_at)}`) +
        (() => {
          const n = parseLogins(p.logins_text).length;
          return n ? ` · ${n} login${n === 1 ? "" : "s"}` : "";
        })() +
        (() => {
          if (p.credits_left === null || p.credits_left === undefined) return "";
          const low = p.credits_left <= 5 ? " cr-low" : "";
          const label = `⚡ ${p.credits_left} CR`;
          const refill = safeHref(p.refill_url);
          return ` · <span class="cr-badge${low}">${refill
            ? `<a href="${esc(refill)}" target="_blank" rel="noopener" title="Refill credits">${label} ↗</a>`
            : label}</span>`;
        })();
      return `
      <article class="card${isMini ? " mini" : ""}" data-id="${p.id}" style="--i:${i}">
        <div class="card-top">
          ${siteFaviconTag(p)}
          <h3 class="proj-name">${esc(p.name)}</h3>
          <button class="icon-btn small mini-toggle" data-action="toggle-mini" title="${isMini ? "Expand card" : "Minimize card"}" aria-label="${isMini ? "Expand card" : "Minimize card"}">${isMini ? ICONS.chevronDown : ICONS.chevronUp}</button>
          <div class="card-top-right">
            <span class="status-chip st-${statusLower}"><span class="led"></span>${esc(p.status)}</span>
            ${githubHref
              ? `<a class="gh-mini" href="${esc(githubHref)}" target="_blank" rel="noopener" title="Open GitHub repo">${ICONS.github} GitHub</a>`
              : ""}
          </div>
        </div>
        <p class="pitch">${esc(p.pitch) || "<span style='color:var(--faint)'>No pitch yet.</span>"}</p>
        <div class="card-meta mono">${meta}</div>
        ${apiStripHtml(conns)}
        <div class="card-actions${hasRun ? " has-run" : ""}">
          ${previewHref
            ? `<a class="btn btn-preview${p.preview_newtab ? " newtab" : ""}" href="${esc(previewHref)}" target="_blank" rel="noopener">${isMini ? "Preview" : "Open preview"} ${ICONS.arrow}</a>`
            : `<span class="btn btn-preview is-disabled">No preview yet</span>`}
          ${buildHref
            ? `<a class="btn btn-builder" href="${esc(buildHref)}" target="_blank" rel="noopener">${ICONS.wrench} ${isMini ? "Builder" : `Open builder ${ICONS.arrow}`}</a>`
            : ""}
          <button class="btn btn-ghost" data-action="apis" title="Open API monitor">APIs · ${conns.length}</button>
          <button class="btn btn-ghost" data-action="journal">Journal · ${p.note_count}</button>
          ${hasRun
            ? `<button class="icon-btn run" data-action="run" title="Launch on this computer" aria-label="Launch on this computer">${ICONS.play}</button>`
            : ""}
          <button class="icon-btn" data-action="edit" title="Edit project" aria-label="Edit project">${ICONS.pencil}</button>
          <button class="icon-btn danger" data-action="delete" title="Delete project" aria-label="Delete project">${ICONS.trash}</button>
        </div>
      </article>`;
    })
    .join("");
  updateMiniAllBtn();
}

/* ---------- project modal ---------- */

function openProjectModal(id = null) {
  const p = id ? state.projects.find((x) => x.id === id) : null;
  $("#projectId").value = p ? p.id : "";
  $("#projectModalTitle").textContent = p ? "Edit project" : "New project";
  $("#fName").value = p ? p.name : "";
  $("#fPitch").value = p ? p.pitch : "";
  $("#fStatus").value = p ? p.status : "Idea";
  $("#fGithub").value = p ? p.github_url : "";
  $("#fPreview").value = p ? p.preview_url : "";
  $("#fBuild").value = p ? p.build_url || "" : "";
  $("#fPreviewNewtab").checked = !!(p && p.preview_newtab);
  $("#fLaunchCmd").value = p ? p.launch_cmd || "" : "";
  $("#fCredits").value = p && p.credits_left !== null && p.credits_left !== undefined ? p.credits_left : "";
  $("#fRefill").value = p ? p.refill_url || "" : "";
  $("#fLogins").value = p ? p.logins_text || "" : "";
  $("#projectOverlay").classList.remove("hidden");
  setTimeout(() => $("#fName").focus(), 60);
}

function closeProjectModal() {
  $("#projectOverlay").classList.add("hidden");
}

async function saveProject(e) {
  e.preventDefault();
  const id = $("#projectId").value;
  const creditsRaw = $("#fCredits").value.trim();
  const payload = {
    name: $("#fName").value.trim(),
    pitch: $("#fPitch").value.trim(),
    status: $("#fStatus").value,
    github_url: normalizeUrlClient($("#fGithub").value),
    preview_url: normalizeUrlClient($("#fPreview").value),
    build_url: $("#fBuild").value.trim(), // raw: server detects local paths
    preview_newtab: $("#fPreviewNewtab").checked,
    launch_cmd: $("#fLaunchCmd").value.trim(),
    logins_text: $("#fLogins").value.trim(),
    credits_left: creditsRaw === "" ? null : Math.max(0, Math.round(Number(creditsRaw))),
    refill_url: normalizeUrlClient($("#fRefill").value),
  };
  if (!payload.name) { toast("Project needs a name"); return; }
  try {
    if (id) {
      await api(`/api/projects/${id}`, { method: "PUT", body: JSON.stringify(payload) });
      toast("Project updated");
    } else {
      await api("/api/projects", { method: "POST", body: JSON.stringify(payload) });
      toast("Project added");
    }
    closeProjectModal();
    await refresh();
  } catch (err) {
    toast(err.message);
  }
}

async function deleteProject(id) {
  const p = state.projects.find((x) => x.id === id);
  if (!p) return;
  if (!confirm(`Delete "${p.name}" and its entire build journal? This cannot be undone.`)) return;
  try {
    await api(`/api/projects/${id}`, { method: "DELETE" });
    toast("Project deleted");
    await refresh();
  } catch (err) {
    toast(err.message);
  }
}

/* ---------- journal drawer ---------- */

function openJournal(id) {
  state.journalId = id;
  const p = state.projects.find((x) => x.id === id);
  if (!p) return;
  $("#jProjectName").textContent = p.name;
  const chip = $("#jStatusChip");
  chip.className = `status-chip st-${p.status.toLowerCase()}`;
  chip.innerHTML = `<span class="led"></span>${esc(p.status)}`;
  renderDrawerCounts(p);
  renderNotes(p);
  setDrawerTab("journal");
  const overlay = $("#journalOverlay");
  overlay.classList.remove("hidden");
  requestAnimationFrame(() => $(".drawer", overlay).classList.add("open"));
}

function closeJournal() {
  const overlay = $("#journalOverlay");
  const drawer = $(".drawer", overlay);
  drawer.classList.remove("open");
  state.journalId = null;
  setTimeout(() => overlay.classList.add("hidden"), 280);
}

function renderNotes(p) {
  const wrap = $("#notesList");
  if (!p.notes.length) {
    wrap.innerHTML = `<div class="notes-empty">No entries yet — log your first build note above</div>`;
    return;
  }
  wrap.innerHTML = p.notes
    .map(
      (n) => `
      <div class="note" data-note-id="${n.id}">
        <div class="note-head">
          <span>${fullStamp(n.created_at)}${n.updated_at ? ` · <i>edited</i>` : ""}</span>
          <span class="note-actions">
            <button class="icon-btn small" data-note-action="edit" title="Edit entry" aria-label="Edit entry">${ICONS.pencil}</button>
            <button class="icon-btn small danger" data-note-action="delete" title="Delete entry" aria-label="Delete entry">${ICONS.trash}</button>
          </span>
        </div>
        <div class="note-body">${esc(n.body)}</div>
      </div>`
    )
    .join("");
}

function startNoteEdit(noteEl, note) {
  const bodyEl = $(".note-body", noteEl);
  if (!bodyEl) return;
  noteEl.classList.add("note-edit");
  noteEl.innerHTML = `
    <textarea aria-label="Edit journal entry">${esc(note.body)}</textarea>
    <div class="note-edit-actions">
      <button class="btn btn-primary" data-note-action="save">Save</button>
      <button class="btn btn-ghost" data-note-action="cancel">Cancel</button>
    </div>`;
  const ta = $("textarea", noteEl);
  ta.style.minHeight = `${Math.max(110, ta.scrollHeight)}px`;
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
  noteEl.dataset.editing = "1";
}

function renderNotesIfOpen() {
  if (state.journalId === null) return;
  const p = state.projects.find((x) => x.id === state.journalId);
  if (p) {
    $("#jProjectName").textContent = p.name;
    const chip = $("#jStatusChip");
    chip.className = `status-chip st-${p.status.toLowerCase()}`;
    chip.innerHTML = `<span class="led"></span>${esc(p.status)}`;
    renderDrawerCounts(p);
    renderNotes(p);
  }
}

async function addNote() {
  if (state.journalId === null) return;
  const body = $("#noteInput").value.trim();
  if (!body) { toast("Write something first"); return; }
  try {
    await api(`/api/projects/${state.journalId}/notes`, {
      method: "POST",
      body: JSON.stringify({ body }),
    });
    $("#noteInput").value = "";
    toast("Entry added");
    await refresh();
  } catch (err) {
    toast(err.message);
  }
}

async function deleteNote(noteId) {
  if (!confirm("Delete this journal entry?")) return;
  try {
    await api(`/api/notes/${noteId}`, { method: "DELETE" });
    toast("Entry deleted");
    await refresh();
  } catch (err) {
    toast(err.message);
  }
}

async function saveNoteEdit(noteId, noteEl) {
  const body = $("textarea", noteEl).value.trim();
  if (!body) { toast("Entry cannot be empty"); return; }
  try {
    await api(`/api/notes/${noteId}`, { method: "PUT", body: JSON.stringify({ body }) });
    toast("Entry updated");
    await refresh();
  } catch (err) {
    toast(err.message);
  }
}

function saveMiniCards() {
  try { localStorage.setItem("abd_mini_cards", JSON.stringify([...state.miniCards])); } catch { /* private mode */ }
}

function updateMiniAllBtn() {
  const btn = $("#miniAllBtn");
  if (!btn) return;
  const allMini = state.projects.length > 0 && state.projects.every((p) => state.miniCards.has(p.id));
  btn.textContent = allMini ? "Expand all" : "Minimize all";
}

function toggleMini(id) {
  const mini = !state.miniCards.has(id);
  if (mini) state.miniCards.add(id); else state.miniCards.delete(id);
  saveMiniCards();
  // Update in place — avoids re-animating the whole grid.
  const card = $(`.card[data-id="${id}"]`);
  if (card) {
    card.classList.toggle("mini", mini);
    const btn = $(".mini-toggle", card);
    if (btn) {
      btn.innerHTML = mini ? ICONS.chevronDown : ICONS.chevronUp;
      btn.title = mini ? "Expand card" : "Minimize card";
    }
    const pb = $(".btn-preview", card);
    if (pb && !pb.classList.contains("is-disabled")) {
      pb.innerHTML = `${mini ? "Preview" : "Open preview"} ${ICONS.arrow}`;
    }
    const bb = $(".btn-builder", card);
    if (bb) bb.innerHTML = `${ICONS.wrench} ${mini ? "Builder" : `Open builder ${ICONS.arrow}`}`;
  }
  updateMiniAllBtn();
}

function toggleMiniAll() {
  const allMini = state.projects.length > 0 && state.projects.every((p) => state.miniCards.has(p.id));
  state.miniCards = allMini ? new Set() : new Set(state.projects.map((p) => p.id));
  saveMiniCards();
  renderGrid();
}

async function launchProject(id) {
  try {
    const r = await api(`/api/launch/${id}`, { method: "POST" });
    toast(`Launched ${r.launched}`);
  } catch (err) {
    toast(err.message);
  }
}

function faviconSources(url) {
  const href = safeHref(url);
  if (!href) return [];
  let host = "";
  try { host = new URL(href).hostname; } catch { return []; }
  // "c", "localhost" etc. are machine names, not websites
  if (!host || (!host.includes(".") && host !== "localhost")) return [];
  // direct from the site first (no third party), Google as backup
  return [
    `https://${host}/favicon.ico`,
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`,
  ];
}

function faviconTag(url, fallbackSvg) {
  const sources = faviconSources(url);
  if (!sources.length) return "";
  return `<img class="favicon" src="${esc(sources[0])}" alt="" loading="lazy" data-used="0" data-sources='${esc(JSON.stringify(sources))}' data-fallback="${esc(fallbackSvg || "")}">`;
}

function siteFaviconTag(p) {
  return faviconTag(p.build_url, ICONS.globe) || faviconTag(p.preview_url, ICONS.globe);
}

/* failed favicon: try the next source, then the button's fallback icon */
document.addEventListener("error", (e) => {
  const img = e.target;
  if (!img || !img.classList || !img.classList.contains("favicon")) return;
  let sources = [];
  try { sources = JSON.parse(img.dataset.sources || "[]"); } catch { sources = []; }
  const used = parseInt(img.dataset.used || "0", 10);
  const next = sources[used + 1];
  if (next) {
    img.dataset.used = String(used + 1);
    img.src = next;
    return;
  }
  if (img.dataset.fallback) {
    const span = document.createElement("span");
    span.className = "favicon-fallback";
    span.innerHTML = img.dataset.fallback;
    img.replaceWith(span);
  } else {
    img.style.display = "none";
  }
}, true);

/* ---------- embedded browser panel ---------- */

function saveEmbedState() {
  try {
    localStorage.setItem("abd_embed", JSON.stringify(state.embed));
  } catch { /* private mode */ }
}

function syncEmbedUI() {
  const panel = $("#embedPanel");
  const inner = $("#embedInner");
  panel.classList.toggle("hidden", !state.embed.open);
  inner.classList.toggle("mini", state.embed.collapsed);
  const collapseBtn = $("#embedCollapseBtn");
  collapseBtn.innerHTML = state.embed.collapsed ? ICONS.chevronDown : ICONS.chevronUp;
  collapseBtn.title = state.embed.collapsed ? "Expand panel" : "Collapse panel";
  $("#embedLinks").checked = state.embed.linksHere;
  $("#embedUrl").textContent = state.embed.url || "about:blank";
  $("#embedExternal").href = state.embed.url || "#";
  const frame = $("#embedFrame");
  if (state.embed.url) {
    const proxied = "/proxy?url=" + encodeURIComponent(state.embed.url);
    if (!frame.src.endsWith(encodeURIComponent(state.embed.url))) {
      frame.src = proxied;
    }
    $("#embedEmpty").classList.add("hidden");
  } else {
    frame.removeAttribute("src");
    $("#embedEmpty").classList.remove("hidden");
  }
  $("#embedBtn").textContent = state.embed.open ? "Close browser" : "Browser";
}

function openEmbed(url) {
  state.embed.open = true;
  state.embed.collapsed = false;
  state.embed.linksHere = true; // panel open = links load here (uncheck to opt out)
  if (url) state.embed.url = url;
  saveEmbedState();
  syncEmbedUI();
  const panel = $("#embedPanel");
  panel.classList.remove("hidden");
  panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function closeEmbed() {
  state.embed.open = false;
  saveEmbedState();
  syncEmbedUI();
}

function toggleEmbedCollapse() {
  state.embed.collapsed = !state.embed.collapsed;
  saveEmbedState();
  syncEmbedUI();
}

/* ---------- logins tab (plain text, edited in the project window) ---------- */

function parseLogins(text) {
  const out = [];
  for (const raw of (text || "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^([^:=]{1,80}?)\s*[:=]\s*(.+)$/);
    out.push(m ? { label: m[1], value: m[2] } : { label: "Login", value: line });
  }
  return out;
}

function setDrawerTab(tab) {
  state.drawerTab = tab;
  $$("#drawerTabs .drawer-tab").forEach((b) =>
    b.classList.toggle("active", b.dataset.tab === tab)
  );
  $("#journalPane").classList.toggle("hidden", tab !== "journal");
  $("#loginsPane").classList.toggle("hidden", tab !== "logins");
  $("#apiPane").classList.toggle("hidden", tab !== "apis");
  if (tab === "logins") renderLoginsPane();
  if (tab === "apis") renderApiPane();
}

function renderDrawerCounts(p) {
  const loginCount = parseLogins(p.logins_text).length;
  $("#tabJournalCount").textContent = p.note_count;
  $("#tabLoginsCount").textContent = loginCount;
  $("#tabApisCount").textContent = connectionsFor(p.id).length;
}

async function copyText(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${label} copied`);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      toast(`${label} copied`);
    } catch {
      toast("Copy failed — select the text manually");
    }
    ta.remove();
  }
}

function renderLoginsPane() {
  const pane = $("#loginsContent");
  const p = state.projects.find((x) => x.id === state.journalId);
  if (!p) { pane.innerHTML = ""; return; }

  const entries = parseLogins(p.logins_text);
  currentEntries = entries;

  if (!entries.length) {
    pane.innerHTML = `
      <div class="login-empty">No logins saved for this project yet</div>
      <div class="login-foot-actions">
        <button type="button" class="btn btn-ghost" data-laction="openEdit">${ICONS.pencil} Add in project window</button>
      </div>`;
    return;
  }

  pane.innerHTML =
    entries
      .map(
        (e, i) => `
    <div class="login-item" data-idx="${i}">
      <div class="login-head">
        <h4 class="login-title">${esc(e.label)}</h4>
      </div>
      <div class="login-row">
        <span class="login-value login-secret" data-secret="${esc(e.value)}">••••••••••••</span>
        <button class="copy-btn" data-laction="reveal" title="Show / hide" aria-label="Show or hide">${ICONS.eye}</button>
        <button class="copy-btn" data-laction="copy" title="Copy value" aria-label="Copy value">${ICONS.copy}</button>
      </div>
    </div>`
      )
      .join("") +
    `<div class="login-foot mono">Edit these in the project window — ✎ on the card</div>`;
}

function handleLoginsClick(e) {
  const btn = e.target.closest("[data-laction]");
  if (!btn) return;
  const action = btn.dataset.laction;

  if (action === "openEdit") {
    closeJournal();
    openProjectModal(state.journalId);
    return;
  }

  const item = btn.closest(".login-item");
  if (!item) return;
  const entry = currentEntries[Number(item.dataset.idx)];
  if (!entry) return;

  if (action === "reveal") {
    const secretEl = $(".login-secret", item);
    if (!secretEl) return;
    const shown = secretEl.dataset.shown === "1";
    secretEl.dataset.shown = shown ? "0" : "1";
    secretEl.textContent = shown ? "••••••••••••" : secretEl.dataset.secret;
    btn.innerHTML = shown ? ICONS.eye : ICONS.eyeOff;
  } else if (action === "copy") {
    copyText(entry.value, entry.label);
  }
}

/* ---------- API monitor ---------- */

function connectionsFor(projectId) {
  return state.connections.filter((c) => c.project_id === projectId);
}

function providerMeta(providerId) {
  return state.providers.find((p) => p.id === providerId) || {
    id: providerId,
    name: providerId,
    short: providerId,
    secret_label: "",
    secret_required: false,
    secret_hint: "",
    help: "",
    fields: [],
  };
}

function fmtNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toFixed(1).replace(/\.0$/, "")}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (abs >= 1e4) return `${(n / 1e3).toFixed(1).replace(/\.0$/, "")}K`;
  if (Number.isInteger(n)) return n.toLocaleString();
  if (abs >= 100) return n.toLocaleString(undefined, { maximumFractionDigits: 1 });
  if (abs >= 1) return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  if (abs >= 0.01) return n.toLocaleString(undefined, { maximumFractionDigits: 3 });
  return n.toLocaleString(undefined, { maximumFractionDigits: 6 });
}

function fmtMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const digits = abs > 0 && abs < 0.01 ? 4 : abs > 0 && abs < 1 ? 3 : 2;
  return "$" + n.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtMetricNumber(value, unit) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  if (String(unit || "").toUpperCase() === "USD") return fmtMoney(n);
  const num = fmtNumber(n);
  return unit ? `${num} ${unit}` : num;
}

function metricValue(m) {
  const used = fmtMetricNumber(m.used, m.unit);
  if (m.limit !== null && m.limit !== undefined) {
    return `${used} / ${fmtMetricNumber(m.limit, m.unit)}`;
  }
  return used;
}

function metricShort(m) {
  if (m.limit !== null && m.limit !== undefined) {
    if (String(m.unit || "").toUpperCase() === "USD") {
      return `${fmtMoney(m.used)} / ${fmtMoney(m.limit)}`;
    }
    return `${fmtNumber(m.used)} / ${fmtNumber(m.limit)}`;
  }
  return fmtMetricNumber(m.used, m.unit);
}

function primaryMetric(latest) {
  if (!latest || !Array.isArray(latest.metrics) || !latest.metrics.length) return null;
  return latest.metrics.find((m) => m.key === latest.primary) || latest.metrics[0];
}

function connectionState(conn) {
  if (!conn.last_ok) return "err";
  const primary = primaryMetric(conn.latest);
  if (primary && primary.limit !== null && primary.limit !== undefined && Number(primary.limit) > 0) {
    const ratio = Number(primary.used) / Number(primary.limit);
    if (ratio >= 1) return "err";
    if (ratio >= 0.8) return "warn";
  }
  return "ok";
}

function apiScopeLabel(conn) {
  if (!conn.latest) return conn.provider === "manual" ? "Manual" : "Not checked";
  return conn.latest.scope === "app" ? "App scope" : "Shared account";
}

function apiStripHtml(conns) {
  if (!conns.length) return "";
  const shown = conns.slice(0, 3);
  const pills = shown.map((c) => {
    const pm = primaryMetric(c.latest);
    const stateCls = connectionState(c);
    let detail = c.last_error ? "check failed" : "not checked";
    if (pm) detail = metricShort(pm);
    const cls = stateCls === "ok" ? "" : ` ${stateCls}`;
    return `<button type="button" class="api-pill${cls}" data-action="apis" title="Open API monitor for ${esc(c.label)}">
      <span class="dot"></span><span>${esc(c.provider_short || c.provider_name || c.provider)} · ${esc(detail)}</span>
    </button>`;
  }).join("");
  const more = conns.length > shown.length
    ? `<span class="api-pill" title="More APIs in the monitor">+${conns.length - shown.length}</span>`
    : "";
  return `<div class="api-strip">${pills}${more}</div>`;
}

function renderApiMetric(m) {
  const hasLimit = m.limit !== null && m.limit !== undefined && Number(m.limit) > 0;
  let ratio = null;
  if (hasLimit) ratio = Math.max(0, Number(m.used) / Number(m.limit));
  let barCls = "";
  if (ratio !== null) {
    if (ratio >= 1) barCls = " high";
    else if (ratio >= 0.8) barCls = " mid";
  }
  const width = ratio === null ? 0 : Math.min(100, Math.max(0, ratio * 100));
  return `<div class="api-metric">
    <div class="api-metric-top">
      <span class="api-metric-label">${esc(m.label || m.key)}</span>
      <span class="api-metric-value">${esc(metricValue(m))}</span>
    </div>
    ${hasLimit ? `<div class="api-bar${barCls}"><span style="width:${width.toFixed(1)}%"></span></div>` : ""}
    ${m.detail ? `<div class="api-metric-detail">${esc(m.detail)}</div>` : ""}
  </div>`;
}

function renderApiSpark(latest) {
  if (!latest || !Array.isArray(latest.series) || latest.series.length < 2) return "";
  const primary = primaryMetric(latest);
  if (!primary) return "";
  const points = latest.series.slice(-14);
  const values = points.map((p) => Number((p.values || {})[primary.key] || 0));
  const max = Math.max(...values, 0);
  if (!(max > 0)) return "";
  const bars = points.map((p, i) => {
    const v = values[i];
    const h = v > 0 ? Math.max(4, (v / max) * 100) : 2;
    const label = `${p.label || p.date || ""}: ${fmtMetricNumber(v, primary.unit)}`;
    return `<div class="api-spark-bar" style="height:${h.toFixed(1)}%" title="${esc(label)}"></div>`;
  }).join("");
  const first = points[0].label || points[0].date || "";
  const last = points[points.length - 1].label || points[points.length - 1].date || "";
  return `<div class="api-spark">
    <div class="api-spark-bars">${bars}</div>
    <div class="api-spark-labels"><span>${esc(first)}</span><span>${esc(last)}</span></div>
  </div>`;
}

function renderApiCard(c) {
  const latest = c.latest;
  const metricsHtml = latest && Array.isArray(latest.metrics) && latest.metrics.length
    ? latest.metrics.map(renderApiMetric).join("")
    : `<div class="api-card-empty">No usage data yet. Press Refresh to check this API.</div>`;
  const notesHtml = latest && Array.isArray(latest.notes) && latest.notes.length
    ? `<div class="api-notes">${latest.notes.map((n) => `<p>${esc(n)}</p>`).join("")}</div>`
    : "";
  const checked = c.last_checked_at ? `Checked ${relTime(c.last_checked_at)}` : "Not checked yet";
  const keyText = c.provider === "manual" ? "Manual" : (c.has_secret ? "Key saved" : "No key");
  const sourceHref = safeHref((c.config || {}).source_url || "");
  const sourceHtml = sourceHref
    ? `<a class="api-source-link" href="${esc(sourceHref)}" target="_blank" rel="noopener" title="${esc(sourceHref)}">Open info site ↗</a>`
    : "";
  return `<article class="api-card" data-id="${c.id}">
    <div class="api-card-head">
      <div>
        <h4 class="api-card-title">${esc(c.label)}</h4>
        <div class="api-badges">
          <span class="api-badge">${esc(c.provider_name || c.provider)}</span>
          <span class="api-badge scope">${esc(apiScopeLabel(c))}</span>
          <span class="api-badge ${c.last_ok ? "state-ok" : "state-err"}">${c.last_ok ? "OK" : "Error"}</span>
        </div>
      </div>
    </div>
    <div class="api-status"><span>${esc(checked)}</span><span>${esc(keyText)}</span></div>
    ${c.last_error ? `<div class="api-error">${esc(c.last_error)}</div>` : ""}
    <div class="api-metrics">${metricsHtml}</div>
    ${renderApiSpark(latest)}
    ${notesHtml}
    ${sourceHtml}
    <div class="api-actions">
      <button type="button" class="btn btn-ghost" data-api-action="refresh">Refresh</button>
      <button type="button" class="btn btn-ghost" data-api-action="edit">Edit</button>
      <button type="button" class="btn btn-danger-ghost" data-api-action="delete">Delete</button>
    </div>
  </article>`;
}

function renderApiPane() {
  const wrap = $("#apiContent");
  const p = state.projects.find((x) => x.id === state.journalId);
  if (!p) { wrap.innerHTML = ""; return; }
  const conns = connectionsFor(p.id);
  if (!conns.length) {
    wrap.innerHTML = `<div class="api-empty">No APIs monitored for this app yet.<br>Press “Add API” to connect one.</div>`;
    return;
  }
  wrap.innerHTML = conns.map(renderApiCard).join("");
}

function openApis(id) {
  openJournal(id);
  setDrawerTab("apis");
}

async function refreshApiConnection(id) {
  const card = $(`.api-card[data-id="${id}"]`);
  if (card) $$("button", card).forEach((b) => { b.disabled = true; });
  try {
    const c = await api(`/api/connections/${id}/refresh`, { method: "POST" });
    await refresh();
    toast(c.last_ok ? "Usage updated" : "Check failed. See the connection card.");
  } catch (err) {
    toast(err.message);
    if (card) $$("button", card).forEach((b) => { b.disabled = false; });
  }
}

async function refreshProjectConnections(projectId) {
  const btn = $("#refreshApisBtn");
  if (btn) { btn.disabled = true; btn.textContent = "Checking..."; }
  try {
    const list = await api(`/api/projects/${projectId}/connections/refresh`, { method: "POST" });
    await refresh();
    const ok = list.filter((c) => c.last_ok).length;
    toast(`Checked ${list.length} connection${list.length === 1 ? "" : "s"} · ${ok} OK`);
  } catch (err) {
    toast(err.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Refresh all"; }
  }
}

async function deleteApiConnection(id) {
  const c = state.connections.find((x) => x.id === id);
  if (!c) return;
  if (!confirm(`Delete the API monitor "${c.label}"?`)) return;
  try {
    await api(`/api/connections/${id}`, { method: "DELETE" });
    toast("API connection deleted");
    await refresh();
  } catch (err) {
    toast(err.message);
  }
}

async function refreshStaleConnections() {
  const stale = state.connections.some((c) => c.enabled && c.provider !== "manual" &&
    (!c.last_checked_at || Date.now() - new Date(c.last_checked_at).getTime() > 15 * 60 * 1000));
  if (!stale) return;
  try {
    await api("/api/connections/refresh-stale", { method: "POST" });
    await refresh();
  } catch { /* keep the cached data */ }
}

function populateProviderSelect() {
  const sel = $("#apiProvider");
  if (!sel) return;
  sel.innerHTML = state.providers.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
}

function currentEditingApi() {
  const raw = $("#apiConnectionId").value;
  if (!raw) return null;
  return state.connections.find((c) => c.id === Number(raw)) || null;
}

function renderApiProviderFields(providerId, config = {}) {
  const meta = providerMeta(providerId);
  const wrap = $("#apiDynamicFields");
  $("#apiProviderHelp").textContent = meta.help || "";
  const fields = meta.fields || [];
  wrap.innerHTML = fields.map((f) => {
    let value = config[f.key];
    if (value === null || value === undefined || value === "") value = f.default ?? "";
    const wide = f.wide ? " field-wide" : "";
    const type = f.type === "number" ? "number" : (f.type === "url" ? "url" : "text");
    return `<label class="field${wide}">
      <span class="field-label">${esc(f.label)}${f.required ? ' <i>*</i>' : ""}</span>
      <input data-cfg-key="${esc(f.key)}" type="${type}" ${type === "number" ? 'step="any" min="0"' : ""} value="${esc(value)}" placeholder="${esc(f.placeholder || "")}">
      ${f.hint ? `<span class="field-hint">${esc(f.hint)}</span>` : ""}
    </label>`;
  }).join("");

  const secretField = $("#apiSecretField");
  if (meta.secret_label) {
    secretField.classList.remove("hidden");
    $("#apiSecretLabel").innerHTML = `${esc(meta.secret_label)}${meta.secret_required ? ' <i>*</i>' : ""}`;
    $("#apiSecretHint").textContent = meta.secret_hint || "";
    $("#apiSecret").placeholder = meta.secret_label;
  } else {
    secretField.classList.add("hidden");
    $("#apiSecretHint").textContent = "";
  }
  const editing = currentEditingApi();
  const keep = editing && editing.provider === providerId && editing.has_secret && !!meta.secret_label;
  $("#apiSecretKeep").textContent = keep ? "Leave this blank to keep the saved key." : "";
  $("#apiSecret").required = !!(meta.secret_required && !keep);
}

function openApiModal(id = null, projectId = null) {
  const c = id ? state.connections.find((x) => x.id === id) : null;
  const pid = c ? c.project_id : (projectId ?? state.journalId);
  if (!pid) { toast("Open a project first"); return; }
  state.apiProjectId = pid;
  populateProviderSelect();
  $("#apiConnectionId").value = c ? c.id : "";
  $("#apiModalTitle").textContent = c ? "Edit API connection" : "Add API connection";
  $("#apiLabel").value = c ? c.label : "";
  const defaultProvider = c ? c.provider : (state.providers[0] ? state.providers[0].id : "openai");
  $("#apiProvider").value = defaultProvider;
  $("#apiSecret").value = "";
  renderApiProviderFields(defaultProvider, c ? (c.config || {}) : {});
  $("#apiOverlay").classList.remove("hidden");
  setTimeout(() => {
    const target = c ? $("#apiLabel") : $("#apiProvider");
    if (target) target.focus();
  }, 60);
}

function closeApiModal() {
  $("#apiOverlay").classList.add("hidden");
  $("#apiConnectionId").value = "";
  $("#apiSecret").value = "";
}

async function saveApiConnection(e) {
  e.preventDefault();
  const id = $("#apiConnectionId").value;
  const provider = $("#apiProvider").value;
  const meta = providerMeta(provider);
  const config = {};
  $$("#apiDynamicFields [data-cfg-key]").forEach((el) => {
    config[el.dataset.cfgKey] = el.value.trim();
  });
  const secretRaw = $("#apiSecret").value.trim();
  if (!id && meta.secret_required && !secretRaw) {
    toast(`${meta.secret_label || "API key"} is required`);
    return;
  }
  const payload = {
    provider,
    label: $("#apiLabel").value.trim(),
    config,
    secret: secretRaw || null,
  };
  const btn = $("#saveApiBtn");
  const oldText = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Saving & checking...";
  try {
    let saved;
    if (id) {
      saved = await api(`/api/connections/${id}`, { method: "PUT", body: JSON.stringify(payload) });
    } else {
      saved = await api(`/api/projects/${state.apiProjectId}/connections`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }
    closeApiModal();
    await refresh();
    if (state.journalId !== saved.project_id) openJournal(saved.project_id);
    setDrawerTab("apis");
    toast(saved.last_ok ? "API connection saved" : "Saved, but the usage check failed");
  } catch (err) {
    toast(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = oldText;
  }
}

function handleApiContentClick(e) {
  const btn = e.target.closest("[data-api-action]");
  if (!btn) return;
  const card = btn.closest(".api-card");
  if (!card) return;
  const id = Number(card.dataset.id);
  const action = btn.dataset.apiAction;
  if (action === "refresh") refreshApiConnection(id);
  else if (action === "edit") openApiModal(id);
  else if (action === "delete") deleteApiConnection(id);
}

/* ---------- events ---------- */

function bindEvents() {
  $("#newProjectBtn").addEventListener("click", () => openProjectModal());
  $("#closeProjectModal").innerHTML = ICONS.close;
  $("#closeProjectModal").addEventListener("click", closeProjectModal);
  $("#cancelProject").addEventListener("click", closeProjectModal);
  $("#projectForm").addEventListener("submit", saveProject);
  $("#projectOverlay").addEventListener("mousedown", (e) => {
    if (e.target === e.currentTarget) closeProjectModal();
  });

  $("#closeApiModal").innerHTML = ICONS.close;
  $("#closeApiModal").addEventListener("click", closeApiModal);
  $("#cancelApi").addEventListener("click", closeApiModal);
  $("#apiForm").addEventListener("submit", saveApiConnection);
  $("#apiOverlay").addEventListener("mousedown", (e) => {
    if (e.target === e.currentTarget) closeApiModal();
  });
  $("#apiProvider").addEventListener("change", (e) => {
    $("#apiSecret").value = "";
    renderApiProviderFields(e.target.value, {});
  });

  $("#statusChips").addEventListener("click", (e) => {
    if (suppressChipClick) { suppressChipClick = false; return; }
    const chip = e.target.closest(".chip");
    if (!chip) return;
    state.filter = chip.dataset.status;
    renderChips();
    renderGrid();
  });

  // drag-to-reorder status chips (pointer-based: reliable for mouse on buttons)
  let chipDrag = null;
  let suppressChipClick = false;
  const chipsEl = $("#statusChips");

  chipsEl.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const chip = e.target.closest(".chip");
    if (!chip || chip.dataset.status === "All") return;
    chipDrag = { status: chip.dataset.status, started: false, x: e.clientX, y: e.clientY };
  });

  window.addEventListener("pointermove", (e) => {
    if (!chipDrag) return;
    if (!chipDrag.started && Math.hypot(e.clientX - chipDrag.x, e.clientY - chipDrag.y) < 6) return;
    chipDrag.started = true;
    const chip = chipsEl.querySelector(`.chip[data-status="${CSS.escape(chipDrag.status)}"]`);
    if (chip) chip.classList.add("dragging");
    const over = document.elementFromPoint(e.clientX, e.clientY);
    const target = over && over.closest ? over.closest(".chip") : null;
    $$(".chip.drag-over", chipsEl).forEach((c) => c.classList.remove("drag-over"));
    if (target && target.dataset.status !== chipDrag.status && target.dataset.status !== "All") {
      target.classList.add("drag-over");
    }
  });

  window.addEventListener("pointerup", (e) => {
    if (!chipDrag) return;
    const drag = chipDrag;
    chipDrag = null;
    $$(".chip", chipsEl).forEach((c) => c.classList.remove("dragging", "drag-over"));
    if (!drag.started) return; // plain click — the click handler filters
    suppressChipClick = true;
    const over = document.elementFromPoint(e.clientX, e.clientY);
    const target = over && over.closest ? over.closest(".chip") : null;
    if (target && target.dataset.status && target.dataset.status !== "All" && target.dataset.status !== drag.status) {
      const order = orderedStatuses();
      order.splice(order.indexOf(drag.status), 1);
      order.splice(order.indexOf(target.dataset.status), 0, drag.status);
      state.chipOrder = order;
      saveChipOrder();
      syncChipMode();
      renderChips();
    }
  });

  $("#chipMode").addEventListener("change", (e) => {
    if (e.target.value === "default") {
      state.chipOrder = null;
      try { localStorage.removeItem("abd_chip_order"); } catch { /* ignore */ }
    } else {
      state.chipOrder = state.chipOrder && state.chipOrder.length ? [...state.chipOrder] : [...STATUSES];
      saveChipOrder();
    }
    renderChips();
  });

  let searchTimer;
  $("#search").addEventListener("input", (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.search = e.target.value;
      renderGrid();
    }, 120);
  });

  $("#sort").addEventListener("change", (e) => {
    state.sort = e.target.value;
    renderGrid();
  });

  $("#grid").addEventListener("click", (e) => {
    // Preview links can load in the panel; cards flagged "new tab" (games,
    // full-screen apps) plus Builder and GitHub links always open in the
    // default browser — those need logins/scripts an embedded frame can't give.
    const link = e.target.closest("a.btn-preview:not(.newtab)");
    if (link && state.embed.open && state.embed.linksHere) {
      e.preventDefault();
      openEmbed(link.href);
      return;
    }
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const id = Number(btn.closest(".card").dataset.id);
    const action = btn.dataset.action;
    if (action === "journal") openJournal(id);
    if (action === "apis") openApis(id);
    if (action === "edit") openProjectModal(id);
    if (action === "delete") deleteProject(id);
    if (action === "toggle-mini") toggleMini(id);
    if (action === "run") launchProject(id);
  });

  $("#embedBtn").addEventListener("click", () => {
    if (state.embed.open) closeEmbed(); else openEmbed();
  });
  $("#embedCollapseBtn").addEventListener("click", toggleEmbedCollapse);
  $("#embedClose").addEventListener("click", closeEmbed);
  $("#embedLinks").addEventListener("change", (e) => {
    state.embed.linksHere = e.target.checked;
    saveEmbedState();
    if (state.embed.linksHere) toast("Card links open in the panel");
  });

  $("#closeJournal").innerHTML = ICONS.close;
  $("#closeJournal").addEventListener("click", closeJournal);
  $("#journalOverlay").addEventListener("mousedown", (e) => {
    if (e.target === e.currentTarget) closeJournal();
  });

  $("#addNoteBtn").addEventListener("click", addNote);
  $("#noteInput").addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") addNote();
  });

  $("#drawerTabs").addEventListener("click", (e) => {
    const tab = e.target.closest(".drawer-tab");
    if (tab) setDrawerTab(tab.dataset.tab);
  });
  $("#loginsContent").addEventListener("click", handleLoginsClick);
  $("#addApiBtn").addEventListener("click", () => openApiModal());
  $("#refreshApisBtn").addEventListener("click", () => {
    if (state.journalId === null) return;
    refreshProjectConnections(state.journalId);
  });
  $("#apiContent").addEventListener("click", handleApiContentClick);

  $("#miniAllBtn").addEventListener("click", toggleMiniAll);

  $("#closeAbout").innerHTML = ICONS.close;
  $("#aboutBtn").addEventListener("click", () =>
    $("#aboutOverlay").classList.remove("hidden")
  );
  $("#closeAbout").addEventListener("click", () =>
    $("#aboutOverlay").classList.add("hidden")
  );
  $("#aboutOverlay").addEventListener("mousedown", (e) => {
    if (e.target === e.currentTarget) $("#aboutOverlay").classList.add("hidden");
  });

  $("#notesList").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-note-action]");
    if (!btn) return;
    const noteEl = btn.closest(".note");
    const noteId = Number(noteEl.dataset.noteId);
    const action = btn.dataset.noteAction;

    if (action === "edit") {
      const p = state.projects.find((x) => x.id === state.journalId);
      const note = p && p.notes.find((n) => n.id === noteId);
      if (note) startNoteEdit(noteEl, note);
    } else if (action === "delete") {
      deleteNote(noteId);
    } else if (action === "save") {
      saveNoteEdit(noteId, noteEl);
    } else if (action === "cancel") {
      renderNotesIfOpen();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("#apiOverlay").classList.contains("hidden")) closeApiModal();
    else if (!$("#journalOverlay").classList.contains("hidden")) closeJournal();
    else if (!$("#projectOverlay").classList.contains("hidden")) closeProjectModal();
    else if (!$("#aboutOverlay").classList.contains("hidden")) $("#aboutOverlay").classList.add("hidden");
  });
}

/* ---------- theme switcher ---------- */

const THEMES = ["workbench", "blueprint", "moss", "carbon", "paper"];

function initTheme() {
  const sel = $("#themeSelect");
  let saved = "workbench";
  try { saved = localStorage.getItem("abd_theme") || "workbench"; } catch { /* default */ }
  if (!THEMES.includes(saved)) saved = "workbench";
  sel.value = saved;
  if (saved === "workbench") {
    document.documentElement.removeAttribute("data-theme");
  } else {
    document.documentElement.setAttribute("data-theme", saved);
  }
  sel.addEventListener("change", () => {
    const v = sel.value;
    if (v === "workbench") {
      document.documentElement.removeAttribute("data-theme");
    } else {
      document.documentElement.setAttribute("data-theme", v);
    }
    try { localStorage.setItem("abd_theme", v); } catch { /* private mode */ }
    toast(`Theme: ${sel.selectedOptions[0].text}`);
  });
}

/* ---------- init ---------- */

async function init() {
  try {
    state.miniCards = new Set(JSON.parse(localStorage.getItem("abd_mini_cards") || "[]"));
  } catch { state.miniCards = new Set(); }
  try {
    const co = JSON.parse(localStorage.getItem("abd_chip_order") || "null");
    if (Array.isArray(co)) state.chipOrder = co.filter((s) => STATUSES.includes(s));
  } catch { state.chipOrder = null; }
  try {
    const em = JSON.parse(localStorage.getItem("abd_embed") || "null");
    if (em && typeof em === "object") {
      state.embed = {
        open: !!em.open,
        collapsed: !!em.collapsed,
        linksHere: !!em.linksHere,
        url: typeof em.url === "string" ? em.url : "",
      };
    }
  } catch { /* defaults */ }
  if (location.protocol === "file:") {
    // Opened as a file — the app needs its local server running.
    document.body.innerHTML = `
      <div style="max-width:560px;margin:14vh auto 0;padding:0 20px;text-align:center;font-family:var(--font-display)">
        <h1 style="font-size:26px;letter-spacing:-0.02em">One step closer —</h1>
        <h1 style="font-size:26px;letter-spacing:-0.02em;margin-top:4px">don't open this file directly.</h1>
        <p style="color:var(--muted);margin:18px 0 0;line-height:1.6">
          This page is the face of the dashboard; it needs its engine running behind it.<br>
          Close this tab, go back to the folder, and double-click:<br>
          <b style="color:var(--text)">&nbsp;Start Dashboard&nbsp;</b> (Windows) or
          <b style="color:var(--text)">&nbsp;start-dashboard&nbsp;</b> (Mac).
        </p>
        <p style="color:var(--faint);margin-top:16px;font-size:13.5px">
          Your browser will open the dashboard by itself — then pin the tab.
        </p>
      </div>`;
    return;
  }
  const statusSelect = $("#fStatus");
  statusSelect.innerHTML = STATUSES.map(
    (s) => `<option value="${s}">${s}</option>`
  ).join("");
  initTheme();
  bindEvents();
  syncChipMode();
  syncEmbedUI();
  api("/api/config")
    .then((c) => {
      state.localLaunch = !!c.local_launch;
      // API monitor UI is only shown (and its routes only callable) on the local copy.
      document.documentElement.classList.toggle("local-monitor", state.localLaunch);
      if (state.localLaunch) renderGrid(); // show Run buttons
    })
    .catch(() => {});
  state.providers = await api("/api/providers").catch(() => []);
  populateProviderSelect();
  try {
    await refresh();
    refreshStaleConnections();
  } catch (err) {
    toast("Could not load projects — is the server running?");
    console.error(err);
  }
}

init();
window.__ABD_BUILD = "app-v21-api-monitor";
