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
  vaultMeta: null, // { salt, hint } from server
};

const vault = { key: null }; // derived CryptoKey — never persisted outside sessionStorage
let currentEntries = {}; // login id -> decrypted {title, username, secret, url}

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
  lock:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  key:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m11 12 10-10M17 6l3 3M14 9l2 2"/></svg>',
  copy:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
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
  const res = await fetch(path, {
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
  const list = ["All", ...STATUSES];
  $("#statusChips").innerHTML = list
    .map((s) => {
      const cls = s === "All" ? "chip-all" : `chip-${s.toLowerCase()}`;
      const active = state.filter === s ? "active" : "";
      return `<button class="chip ${cls} ${active}" data-status="${s}">
        <span class="led"></span>${s} <b>${counts[s]}</b></button>`;
    })
    .join("");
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
  grid.innerHTML = list
    .map((p, i) => {
      const statusLower = p.status.toLowerCase();
      const previewHref = safeHref(p.preview_url);
      const githubHref = safeHref(p.github_url);
      const meta =
        (p.note_count
          ? `<b>${p.note_count} entr${p.note_count === 1 ? "y" : "ies"}</b> · last ${relTime(p.last_note_at)}`
          : `no entries yet · added ${relTime(p.created_at)}`) +
        (p.login_count ? ` · ${p.login_count} login${p.login_count === 1 ? "" : "s"}` : "");
      return `
      <article class="card" data-id="${p.id}" style="--i:${i}">
        <div class="card-top">
          <h3 class="proj-name">${esc(p.name)}</h3>
          <span class="status-chip st-${statusLower}"><span class="led"></span>${esc(p.status)}</span>
        </div>
        <p class="pitch">${esc(p.pitch) || "<span style='color:var(--faint)'>No pitch yet.</span>"}</p>
        <div class="card-meta mono">${meta}</div>
        <div class="card-actions">
          ${previewHref
            ? `<a class="btn btn-preview" href="${esc(previewHref)}" target="_blank" rel="noopener">Open preview ${ICONS.arrow}</a>`
            : `<span class="btn btn-preview is-disabled">No preview yet</span>`}
          ${githubHref
            ? `<a class="btn btn-gh" href="${esc(githubHref)}" target="_blank" rel="noopener">${ICONS.github} GitHub</a>`
            : `<span class="btn btn-gh is-disabled">${ICONS.github} GitHub</span>`}
          <button class="btn btn-ghost" data-action="journal">Journal · ${p.note_count}</button>
          <button class="icon-btn" data-action="edit" title="Edit project" aria-label="Edit project">${ICONS.pencil}</button>
          <button class="icon-btn danger" data-action="delete" title="Delete project" aria-label="Delete project">${ICONS.trash}</button>
        </div>
      </article>`;
    })
    .join("");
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
  $("#projectOverlay").classList.remove("hidden");
  setTimeout(() => $("#fName").focus(), 60);
}

function closeProjectModal() {
  $("#projectOverlay").classList.add("hidden");
}

async function saveProject(e) {
  e.preventDefault();
  const id = $("#projectId").value;
  const payload = {
    name: $("#fName").value.trim(),
    pitch: $("#fPitch").value.trim(),
    status: $("#fStatus").value,
    github_url: normalizeUrlClient($("#fGithub").value),
    preview_url: normalizeUrlClient($("#fPreview").value),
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

/* ---------- logins vault (client-side encrypted) ---------- */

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
  $("#tabJournalCount").textContent = p.note_count;
  $("#tabLoginsCount").textContent = p.login_count ?? 0;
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

async function ensureVaultMeta() {
  if (!state.vaultMeta) state.vaultMeta = await api("/api/vault");
  return state.vaultMeta;
}

async function deriveAndVerify(passphrase, meta) {
  const key = await VaultCrypto.deriveKey(passphrase, meta.salt);
  const all = await api("/api/logins");
  if (all.length) {
    // Throws if the passphrase is wrong (AES-GCM auth failure).
    await VaultCrypto.decryptJSON(key, all[0].ciphertext, all[0].iv);
  }
  return key;
}

async function trySilentUnlock() {
  if (vault.key) return;
  const saved = sessionStorage.getItem("abd_vault_pass");
  if (!saved) return;
  const meta = await ensureVaultMeta();
  if (!meta.salt) return;
  try {
    vault.key = await deriveAndVerify(saved, meta);
  } catch {
    sessionStorage.removeItem("abd_vault_pass");
  }
}

function unlockHTML(meta) {
  return `
  <div class="vault-lock">
    <span class="glyph">${ICONS.lock}</span>
    <h3>Logins are locked</h3>
    <p class="sub">Enter your master passphrase to see saved logins.</p>
    ${meta.hint ? `<p class="vault-hint">Hint: ${esc(meta.hint)}</p>` : ""}
    <form id="vaultUnlockForm">
      <input type="password" id="vaultPass" placeholder="Master passphrase" autocomplete="off" required>
      <button type="submit" class="btn btn-primary">Unlock</button>
    </form>
    <p class="vault-warn">Your passphrase is used <b>only inside your browser</b> — it is never sent to the server.</p>
  </div>`;
}

function createHTML() {
  return `
  <div class="vault-lock">
    <span class="glyph">${ICONS.key}</span>
    <h3>Create master passphrase</h3>
    <p class="sub">One passphrase protects every saved login, on all projects.</p>
    <form id="vaultCreateForm">
      <input type="password" id="vaultNewPass" placeholder="New passphrase (min 8 characters)" autocomplete="new-password" required minlength="8">
      <input type="password" id="vaultNewPass2" placeholder="Repeat passphrase" autocomplete="new-password" required>
      <input type="text" id="vaultHint" placeholder="Hint to help you remember (optional)" maxlength="200" autocomplete="off">
      <button type="submit" class="btn btn-primary">Create passphrase</button>
    </form>
    <p class="vault-warn"><b>Important:</b> if you ever forget this passphrase, saved logins cannot be recovered. Write the hint, or keep the passphrase somewhere safe.</p>
  </div>`;
}

function unlockedHTML(entries) {
  const rows = entries.length
    ? entries
        .map((e) => {
          const d = e.data || {};
          return `
    <div class="login-item" data-id="${e.id}">
      <div class="login-head">
        <h4 class="login-title">${esc(d.title) || "Untitled login"}</h4>
        <span class="login-actions">
          <button class="icon-btn small" data-laction="edit" title="Edit login" aria-label="Edit login">${ICONS.pencil}</button>
          <button class="icon-btn small danger" data-laction="delete" title="Delete login" aria-label="Delete login">${ICONS.trash}</button>
        </span>
      </div>
      ${d.username ? `
      <div class="login-row">
        <span class="login-label">User</span>
        <span class="login-value">${esc(d.username)}</span>
        <button class="copy-btn" data-laction="copy" data-field="username" title="Copy username" aria-label="Copy username">${ICONS.copy}</button>
      </div>` : ""}
      ${d.secret ? `
      <div class="login-row">
        <span class="login-label">Secret</span>
        <span class="login-value login-secret" data-secret="${esc(d.secret)}">••••••••••••</span>
        <button class="copy-btn" data-laction="reveal" title="Show / hide secret" aria-label="Show or hide secret">${ICONS.eye}</button>
        <button class="copy-btn" data-laction="copy" data-field="secret" title="Copy secret" aria-label="Copy secret">${ICONS.copy}</button>
      </div>` : ""}
      ${safeHref(d.url) ? `
      <div class="login-row">
        <span class="login-label">URL</span>
        <a class="login-link login-value" href="${esc(safeHref(d.url))}" target="_blank" rel="noopener">${esc(d.url)}</a>
      </div>` : ""}
      <div class="login-row"><span class="login-label">Saved</span><span>${fullStamp(e.created_at)}${e.updated_at ? " · edited" : ""}</span></div>
    </div>`;
        })
        .join("")
    : `<div class="login-empty">No logins saved for this project yet</div>`;

  return `
  <div class="vault-bar mono">
    <span class="vault-dot"></span> Unlocked
    <span class="spacer"></span>
    <button type="button" class="btn btn-ghost" data-laction="lock">${ICONS.lock} Lock</button>
  </div>
  <details class="vault-change">
    <summary>Change passphrase</summary>
    <form id="vaultChangeForm">
      <input type="password" id="vaultCurPass" placeholder="Current passphrase" autocomplete="off" required>
      <input type="password" id="vaultNewPass" placeholder="New passphrase (min 8 characters)" autocomplete="new-password" required minlength="8">
      <input type="password" id="vaultNewPass2" placeholder="Repeat new passphrase" autocomplete="new-password" required>
      <button type="submit" class="btn btn-ghost">Update passphrase</button>
    </form>
  </details>
  <form class="login-form" id="loginAddForm">
    <input id="loginTitle" placeholder="Title — e.g. Stripe dashboard, admin login" maxlength="200" required>
    <div class="row2">
      <input id="loginUsername" placeholder="Username / email (optional)" autocomplete="off">
      <input id="loginUrl" inputmode="url" placeholder="URL (optional)">
    </div>
    <input type="password" id="loginSecret" placeholder="Password / token / key" autocomplete="new-password" required>
    <button type="submit" class="btn btn-primary">Save login (encrypted)</button>
  </form>
  <div class="login-list">${rows}</div>`;
}

async function renderLoginsPane() {
  const pane = $("#loginsContent");
  let meta;
  try {
    meta = await ensureVaultMeta();
  } catch {
    pane.innerHTML = `<div class="login-empty">Could not reach the server</div>`;
    return;
  }

  await trySilentUnlock();

  if (!vault.key) {
    pane.innerHTML = meta.salt ? unlockHTML(meta) : createHTML();
    return;
  }

  let rows = [];
  try {
    rows = await api(`/api/projects/${state.journalId}/logins`);
  } catch (err) {
    pane.innerHTML = `<div class="login-empty">${esc(err.message)}</div>`;
    return;
  }

  currentEntries = {};
  const decrypted = [];
  for (const e of rows) {
    try {
      const data = await VaultCrypto.decryptJSON(vault.key, e.ciphertext, e.iv);
      currentEntries[e.id] = data;
      decrypted.push({ ...e, data });
    } catch {
      decrypted.push({ ...e, data: { title: "⚠ Could not decrypt this entry" } });
    }
  }
  pane.innerHTML = unlockedHTML(decrypted);
}

async function handleLoginsSubmit(e) {
  e.preventDefault();
  const form = e.target;
  try {
    if (form.id === "vaultCreateForm") {
      const pass = $("#vaultNewPass").value;
      const hint = $("#vaultHint").value.trim();
      if (pass.length < 8) { toast("Use at least 8 characters"); return; }
      if (pass !== $("#vaultNewPass2").value) { toast("Passphrases do not match"); return; }
      const salt = VaultCrypto.newSaltB64();
      await api("/api/vault", { method: "PUT", body: JSON.stringify({ salt, hint }) });
      state.vaultMeta = { salt, hint };
      vault.key = await VaultCrypto.deriveKey(pass, salt);
      sessionStorage.setItem("abd_vault_pass", pass);
      toast("Passphrase created — vault unlocked");
      renderLoginsPane();
    } else if (form.id === "vaultUnlockForm") {
      vault.key = await deriveAndVerify($("#vaultPass").value, state.vaultMeta);
      sessionStorage.setItem("abd_vault_pass", $("#vaultPass").value);
      toast("Vault unlocked");
      renderLoginsPane();
    } else if (form.id === "loginAddForm") {
      if (state.journalId === null) return;
      const data = {
        title: $("#loginTitle").value.trim(),
        username: $("#loginUsername").value.trim(),
        secret: $("#loginSecret").value,
        url: normalizeUrlClient($("#loginUrl").value),
      };
      if (!data.title && !data.secret) { toast("Add a title and the secret"); return; }
      const blob = await VaultCrypto.encryptJSON(vault.key, data);
      await api(`/api/projects/${state.journalId}/logins`, {
        method: "POST",
        body: JSON.stringify(blob),
      });
      toast("Login saved (encrypted)");
      await refresh();
    } else if (form.id === "loginEditForm") {
      const id = Number(form.dataset.id);
      const data = {
        title: $("#editTitle").value.trim(),
        username: $("#editUsername").value.trim(),
        secret: $("#editSecret").value,
        url: normalizeUrlClient($("#editUrl").value),
      };
      const blob = await VaultCrypto.encryptJSON(vault.key, data);
      await api(`/api/logins/${id}`, { method: "PUT", body: JSON.stringify(blob) });
      toast("Login updated");
      await refresh();
    } else if (form.id === "vaultChangeForm") {
      const cur = $("#vaultCurPass").value;
      const next = $("#vaultNewPass").value;
      if (next.length < 8) { toast("New passphrase: min 8 characters"); return; }
      if (next !== $("#vaultNewPass2").value) { toast("New passphrases do not match"); return; }
      const oldKey = await VaultCrypto.deriveKey(cur, state.vaultMeta.salt);
      const all = await api("/api/logins");
      const plaintexts = [];
      for (const l of all) {
        // Throws if the current passphrase is wrong.
        plaintexts.push(await VaultCrypto.decryptJSON(oldKey, l.ciphertext, l.iv));
      }
      const salt = VaultCrypto.newSaltB64();
      const newKey = await VaultCrypto.deriveKey(next, salt);
      for (let i = 0; i < all.length; i++) {
        const blob = await VaultCrypto.encryptJSON(newKey, plaintexts[i]);
        await api(`/api/logins/${all[i].id}`, { method: "PUT", body: JSON.stringify(blob) });
      }
      const hint = state.vaultMeta.hint || "";
      await api("/api/vault", { method: "PUT", body: JSON.stringify({ salt, hint }) });
      state.vaultMeta = { salt, hint };
      vault.key = newKey;
      sessionStorage.setItem("abd_vault_pass", next);
      toast("Passphrase changed — all logins re-encrypted");
      renderLoginsPane();
    }
  } catch {
    if (form.id === "vaultUnlockForm" || form.id === "vaultChangeForm") {
      toast("Wrong passphrase");
    } else {
      toast("Something went wrong — try again");
    }
  }
}

async function handleLoginsClick(e) {
  const btn = e.target.closest("[data-laction]");
  if (!btn) return;
  const action = btn.dataset.laction;

  if (action === "lock") {
    vault.key = null;
    sessionStorage.removeItem("abd_vault_pass");
    toast("Vault locked");
    renderLoginsPane();
    return;
  }

  const item = btn.closest(".login-item");
  const id = item ? Number(item.dataset.id) : null;

  if (action === "reveal") {
    const secretEl = $(".login-secret", item);
    if (!secretEl) return;
    const shown = secretEl.dataset.shown === "1";
    secretEl.dataset.shown = shown ? "0" : "1";
    secretEl.textContent = shown ? "••••••••••••" : secretEl.dataset.secret;
    btn.innerHTML = shown ? ICONS.eye : ICONS.eyeOff;
  } else if (action === "copy") {
    const field = btn.dataset.field;
    const value = (currentEntries[id] || {})[field];
    if (value) {
      copyText(value, field === "secret" ? "Secret" : field === "username" ? "Username" : "URL");
    }
  } else if (action === "edit") {
    const d = currentEntries[id] || {};
    item.innerHTML = `
      <form class="login-form" id="loginEditForm" data-id="${id}">
        <input id="editTitle" placeholder="Title" maxlength="200" value="${esc(d.title || "")}" required>
        <div class="row2">
          <input id="editUsername" placeholder="Username (optional)" autocomplete="off" value="${esc(d.username || "")}">
          <input id="editUrl" inputmode="url" placeholder="URL (optional)" value="${esc(d.url || "")}">
        </div>
        <input type="password" id="editSecret" placeholder="Password / token / key" autocomplete="new-password" value="${esc(d.secret || "")}" required>
        <div class="note-edit-actions">
          <button type="submit" class="btn btn-primary">Save</button>
          <button type="button" class="btn btn-ghost" data-laction="cancelEdit">Cancel</button>
        </div>
      </form>`;
  } else if (action === "cancelEdit") {
    renderLoginsPane();
  } else if (action === "delete") {
    if (!confirm("Delete this login entry?")) return;
    try {
      await api(`/api/logins/${id}`, { method: "DELETE" });
      toast("Login deleted");
      await refresh();
    } catch (err) {
      toast(err.message);
    }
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
    const chip = e.target.closest(".chip");
    if (!chip) return;
    state.filter = chip.dataset.status;
    renderChips();
    renderGrid();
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
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const id = Number(btn.closest(".card").dataset.id);
    const action = btn.dataset.action;
    if (action === "journal") openJournal(id);
    if (action === "edit") openProjectModal(id);
    if (action === "delete") deleteProject(id);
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
  $("#loginsContent").addEventListener("submit", handleLoginsSubmit);
  $("#loginsContent").addEventListener("click", handleLoginsClick);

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
  });
}

/* ---------- init ---------- */

function init() {
  const statusSelect = $("#fStatus");
  statusSelect.innerHTML = STATUSES.map(
    (s) => `<option value="${s}">${s}</option>`
  ).join("");
  bindEvents();
  refresh().catch((err) => {
    toast("Could not load projects — is the server running?");
    console.error(err);
  });
}

init();
