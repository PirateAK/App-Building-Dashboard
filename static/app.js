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
  state.projects = await api("/api/projects");
  renderStats();
  renderChips();
  renderGrid();
  if (state.journalId !== null) {
    const p = state.projects.find((x) => x.id === state.journalId);
    if (p) {
      renderNotes(p);
      renderDrawerCounts(p);
      if (state.drawerTab === "logins") renderLoginsPane();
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
        <div class="card-actions">
          ${previewHref
            ? `<a class="btn btn-preview${p.preview_newtab ? " newtab" : ""}" href="${esc(previewHref)}" target="_blank" rel="noopener">${isMini ? "Preview" : "Open preview"} ${ICONS.arrow}</a>`
            : `<span class="btn btn-preview is-disabled">No preview yet</span>`}
          ${buildHref
            ? `<a class="btn btn-builder" href="${esc(buildHref)}" target="_blank" rel="noopener">${ICONS.wrench} ${isMini ? "Builder" : `Open builder ${ICONS.arrow}`}</a>`
            : ""}
          <button class="btn btn-ghost" data-action="journal">Journal · ${p.note_count}</button>
          ${state.localLaunch && (p.launch_cmd || "").trim()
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
  if (tab === "logins") renderLoginsPane();
}

function renderDrawerCounts(p) {
  const loginCount = parseLogins(p.logins_text).length;
  $("#tabJournalCount").textContent = p.note_count;
  $("#tabLoginsCount").textContent = loginCount;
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
    if (!$("#journalOverlay").classList.contains("hidden")) closeJournal();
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

function init() {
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
      if (state.localLaunch) renderGrid(); // show Run buttons
    })
    .catch(() => {});
  refresh().catch((err) => {
    toast("Could not load projects — is the server running?");
    console.error(err);
  });
}

init();
window.__ABD_BUILD = "app-v20-7ffb139";
