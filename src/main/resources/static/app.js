/* LearnHub SPA — vanilla JS, fetch + Bearer token.
   Product surfaces: landing/auth, course catalogue (public browsing),
   chapter reader ("My Learning"), quiz runner, admin student insights. */
function resolveApiBase() {
  // Default: same-origin "/api" (works when Spring Boot serves this page on :8080).
  // Overrides, in priority order: ?api=<backend-url> query param (saved to
  // localStorage), localStorage "lh_api_base", window.LH_API_BASE.
  // On *.vercel.app (and Arena preview hosts) the default backend is the
  // Supabase Edge Functions API, so the deployed site works standalone.
  let base = "";
  try {
    const q = new URLSearchParams(location.search).get("api");
    if (q) localStorage.setItem("lh_api_base", q);
    base = localStorage.getItem("lh_api_base") || "";
  } catch (e) { /* localStorage unavailable - fall through to defaults */ }
  if (!base && window.LH_API_BASE) base = window.LH_API_BASE;
  if (!base) {
    const host = location.hostname || "";
    if (host.endsWith(".vercel.app") || host.includes(".e2b.app")) base = "https://kcwpjnkthebaejuwxwge.supabase.co/functions/v1";
    const isLocal = host === "localhost" || host === "127.0.0.1";
    // Separate static dev server (e.g. Live Server :5500) -> Spring Boot on :8080.
    if (isLocal && location.port && location.port !== "8080") base = "http://localhost:8080";
  }
  base = String(base || "").replace(/\/+$/, "");
  if (base.endsWith("/api")) base = base.slice(0, -4);
  return base + "/api";
}
let API = resolveApiBase();
const TOKEN_KEY = "lh_token";
const state = {
  token: localStorage.getItem(TOKEN_KEY),
  me: null,
  courses: null,        // cached catalogue
  enrollments: null,    // null = unknown; [] = none
  filter: { q: "", cat: "ALL", sort: "featured" },
  reader: null,         // { enrollment|null, courseId, courseTitle, lessons, progress:Map, currentId, preview }
  quiz: null,           // { enrollment, quiz, idx, answers:Map, attemptId }
  adminStudents: null,
};

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  Object.assign(n, props);
  (kids || []).forEach(k => n.append(k));
  return n;
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* Inline SVG icon set (stroke style, inherits currentColor). */
const ICONS = {
  book: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  play: '<path d="m6 4 14 8-14 8V4z" fill="currentColor" stroke="none"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  trophy: '<path d="M8 21h8M12 17v4"/><path d="M7 4h10v6a5 5 0 0 1-10 0V4z"/><path d="M7 6H4a1 1 0 0 0-1 1c0 2.2 1.8 4 4 4h1M17 6h3a1 1 0 0 1 1 1c0 2.2-1.8 4-4 4h-1"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  arrowR: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  spark: '<path d="M12 3l1.9 5.7L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.3L12 3z"/>',
  code: '<path d="m16 18 6-6-6-6M8 6l-6 6 6 6"/>',
};
function icon(name) {
  return `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
}
function safeScrollTo(y) { try { window.scrollTo(0, y); } catch (e) { /* noop */ } }

async function api(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (state.token) headers["Authorization"] = "Bearer " + state.token;
  let res;
  try {
    res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    throw new Error("Cannot reach the backend at " + API + " — check the “Backend API URL” under Advanced on the login panel, or the backend may be down.");
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 404) throw new Error("No backend route at " + API + path + ". Set a reachable Backend API URL under Advanced on the login panel.");
    throw new Error(data.message || data.error || ("HTTP " + res.status));
  }
  return data;
}

let toastTimer = null;
function toast(msg, type = "") {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "toast " + type;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 3400);
}

/* ---------------- VIEW SWITCHING ---------------- */
function showView(view) {
  document.querySelectorAll(".view").forEach(v => v.classList.add("hidden"));
  const target = $("#view-" + view);
  if (target) target.classList.remove("hidden");
  document.querySelectorAll("#nav a").forEach(a => a.classList.toggle("active", a.dataset.view === view));
  document.querySelectorAll(".tabbar-btn").forEach(b => b.classList.toggle("active", b.dataset.view === view));
  safeScrollTo(0);
}
function navigate(view) {
  if (view === "courses") { showView("courses"); renderCourses(); return; }
  if (view === "learn" || view === "quiz") {
    if (!state.me) { toast("Log in to see your learning — it only takes a moment.", "error"); showView("auth"); return; }
    if (state.me.role === "ROLE_ADMIN") {
      toast("You're signed in as admin — student progress lives in Admin insights.", "ok");
      showView("admin"); renderAdmin(); return;
    }
    showView(view);
    if (view === "learn") renderLearn(); else renderQuizCourses();
    return;
  }
  if (view === "admin") {
    if (state.me?.role !== "ROLE_ADMIN") { toast("Admin only", "error"); return; }
    showView("admin"); renderAdmin(); return;
  }
  if (view === "auth") { showView("auth"); return; }
}
// One delegated handler for every [data-view] / [data-goto] control (nav links,
// mobile tab bar, brand, in-page CTAs).
document.addEventListener("click", (e) => {
  if (e.target.id === "logout") { e.preventDefault(); logout(); return; }
  const copyBtn = e.target.closest ? e.target.closest(".copy-btn") : null;
  if (copyBtn) {
    const code = copyBtn.closest(".codeblock")?.querySelector("code");
    if (code && navigator.clipboard) navigator.clipboard.writeText(code.textContent).then(() => toast("Code copied to clipboard", "ok")).catch(() => toast("Could not copy — select the code manually.", "error"));
    return;
  }
  const navEl = e.target.closest ? e.target.closest("[data-view]") : null;
  if (navEl) { e.preventDefault(); navigate(navEl.dataset.view); return; }
  const gotoEl = e.target.closest ? e.target.closest("[data-goto]") : null;
  if (gotoEl) { e.preventDefault(); navigate(gotoEl.dataset.goto); }
});

/* ---------------- THEME ---------------- */
$("#theme-toggle").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("lh_theme", next); } catch (e) { /* noop */ }
  toast(next === "dark" ? "Dark theme on — easy on the eyes at night." : "Light theme on.", "ok");
});

/* ---------------- AUTH ---------------- */
function initials(name) {
  return (name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
}
function setAuthUI() {
  const box = $("#auth-status");
  box.innerHTML = "";
  const isAdminUser = state.me?.role === "ROLE_ADMIN";
  $("#nav-admin").style.display = isAdminUser ? "" : "none";
  $("#nav-learn").style.display = isAdminUser ? "none" : "";
  $("#nav-quiz").style.display = isAdminUser ? "none" : "";
  $("#tabbar-learn").style.display = isAdminUser ? "none" : "";
  $("#tabbar-quiz").style.display = isAdminUser ? "none" : "";
  $("#tabbar-admin").classList.toggle("hidden", !isAdminUser);
  if (state.me) {
    const chip = el("div", { className: "user-chip" },
      el("span", { className: "avatar", textContent: initials(state.me.fullName), title: state.me.fullName }),
      el("span", { className: "user-meta" },
        el("span", { className: "who", textContent: state.me.fullName }),
        el("span", { className: "role", textContent: state.me.role.replace("ROLE_", "") })));
    const out = el("button", { className: "btn btn-ghost btn-small", id: "logout", type: "button", textContent: "Logout" });
    box.append(chip, out);
  } else {
    box.append(el("button", { className: "btn btn-primary btn-small", type: "button", textContent: "Log in" }));
    box.querySelector("button").setAttribute("data-goto", "auth");
  }
}
async function refreshMe() {
  if (!state.token) return false;
  try {
    state.me = await api("/auth/me");
    setAuthUI();
    $("#view-auth").classList.add("hidden");
    if (state.me.role === "ROLE_STUDENT") ensureEnrollments();
    renderCourses();
    return true;
  } catch {
    logout();
    return false;
  }
}
function logout() {
  state.token = null; state.me = null; state.enrollments = null; state.courses = null; state.reader = null;
  try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* noop */ }
  setAuthUI();
  showView("auth");
}

$("#form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const r = await api("/auth/login", { method: "POST", body: {
      email: $("#login-email").value, password: $("#login-password").value } });
    state.token = r.token; localStorage.setItem(TOKEN_KEY, r.token);
    toast("Welcome back!", "ok");
    if (await refreshMe()) showView("courses");
  } catch (err) { toast(err.message, "error"); }
});
$("#form-register").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const r = await api("/auth/register", { method: "POST", body: {
      fullName: $("#reg-name").value, email: $("#reg-email").value, password: $("#reg-password").value } });
    state.token = r.token; localStorage.setItem(TOKEN_KEY, r.token);
    toast("Account created — welcome to LearnHub!", "ok");
    if (await refreshMe()) showView("courses");
  } catch (err) { toast(err.message, "error"); }
});
$("#demo-fill").addEventListener("click", () => {
  $("#login-email").value = "aarav@learnhub.com";
  $("#login-password").value = "password";
  toast("Demo student filled in — hit Login.", "ok");
  $("#login-password").focus();
});

/* backend API URL override (for frontend-only hosting such as Vercel) */
const apiInput = $("#api-base");
if (apiInput && $("#api-save")) {
  try { apiInput.value = localStorage.getItem("lh_api_base") || ""; } catch (e) { /* noop */ }
  $("#api-save").addEventListener("click", () => {
    const v = apiInput.value.trim();
    try {
      if (v) localStorage.setItem("lh_api_base", v); else localStorage.removeItem("lh_api_base");
    } catch (e) { /* noop */ }
    API = resolveApiBase();
    state.courses = null; state.enrollments = null;
    toast("Backend API URL saved: " + API, "ok");
  });
}

/* auth tabs */
function activateTab(name) {
  document.querySelectorAll(".tab").forEach(x => {
    const on = x.dataset.tab === name;
    x.classList.toggle("active", on);
    x.setAttribute("aria-selected", on ? "true" : "false");
  });
  const isLogin = name === "login";
  $("#form-login").classList.toggle("hidden", !isLogin);
  $("#form-register").classList.toggle("hidden", isLogin);
}
document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => activateTab(t.dataset.tab)));
$("#cta-start").addEventListener("click", () => {
  activateTab("register");
  const f = $("#reg-name"); if (f && f.focus) f.focus();
});
$("#cta-browse").addEventListener("click", () => navigate("courses"));

/* ---------------- SHARED DATA HELPERS ---------------- */
async function ensureEnrollments(force = false) {
  if (!state.me || state.me.role !== "ROLE_STUDENT") { state.enrollments = []; return state.enrollments; }
  if (state.enrollments && !force) return state.enrollments;
  try {
    const list = await api("/enrollments/me");
    state.enrollments = Array.isArray(list) ? list : [];
  } catch (e) { state.enrollments = []; }
  return state.enrollments;
}
const enrollmentFor = (courseId) => (state.enrollments || []).find((en) => en.courseId === courseId) || null;
function fmtPrice(p) {
  const n = Number(p);
  return n > 0 ? "₹" + n.toLocaleString("en-IN") : "Free";
}
const CAT_GLYPH = { JAVA: "Ja", JAVASCRIPT: "JS", DSA: "Δ" };
function coverEl(c, mini = false) {
  const cover = el("div", { className: "cover cat-" + (c.category || "JAVA") + (mini ? " mini" : "") },
    el("span", { className: "cover-glyph", textContent: CAT_GLYPH[c.category] || "L", "aria-hidden": "true" }),
    el("span", { className: "cover-tag", textContent: (c.category || "").replace("JAVASCRIPT", "JavaScript") }));
  cover.querySelector(".cover-glyph").setAttribute("aria-hidden", "true");
  if (c.level) cover.append(el("span", { className: "cover-level", textContent: c.level.charAt(0) + c.level.slice(1).toLowerCase() }));
  return cover;
}
function progressBar(pct) {
  const bar = el("div", { className: "progress" });
  bar.append(el("span", { style: "width:" + Math.max(0, Math.min(100, pct || 0)) + "%" }));
  return bar;
}
function emptyState(title, text, btnLabel, onClick) {
  const box = el("div", { className: "empty-state" },
    el("h3", { textContent: title }),
    el("p", { className: "muted", textContent: text }));
  if (btnLabel) { const b = el("button", { className: "btn btn-primary", type: "button", textContent: btnLabel }); b.onclick = onClick; box.append(b); }
  return box;
}

/* ---------------- COURSES ---------------- */
async function renderCourses() {
  const grid = $("#courses-grid");
  const title = $("#courses-title");
  if (state.me) title.textContent = state.me.role === "ROLE_ADMIN" ? "Course catalogue" : "Pick your next chapter";
  else title.textContent = "Course catalogue";
  if (!state.courses) {
    grid.innerHTML = "";
    for (let i = 0; i < 6; i++) grid.append(el("div", { className: "skel skel-card" }));
    try {
      const list = await api("/courses");
      state.courses = Array.isArray(list) ? list : [];
    } catch (e) {
      grid.innerHTML = "";
      grid.append(emptyState("Couldn't load courses", e.message, "Try again", () => { state.courses = null; renderCourses(); }));
      renderContinueRail();
      return;
    }
  }
  if (state.me?.role === "ROLE_STUDENT") await ensureEnrollments();
  renderContinueRail();
  paintCourseGrid();
}
function visibleCourses() {
  const { q, cat, sort } = state.filter;
  let list = (state.courses || []).filter((c) => {
    if (cat !== "ALL" && c.category !== cat) return false;
    if (!q) return true;
    const hay = `${c.title} ${c.description || ""} ${c.category}`.toLowerCase();
    return hay.includes(q.toLowerCase());
  });
  list = [...list];
  if (sort === "title") list.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === "price-asc") list.sort((a, b) => a.price - b.price);
  if (sort === "price-desc") list.sort((a, b) => b.price - a.price);
  if (sort === "lessons") list.sort((a, b) => b.lessonCount - a.lessonCount);
  return list;
}
function paintCourseGrid() {
  const grid = $("#courses-grid");
  const list = visibleCourses();
  grid.innerHTML = "";
  if (!list.length) {
    grid.append(emptyState("No courses match your search", "Try a different word, or clear the category filter to see everything.", "Clear filters", () => {
      state.filter = { q: "", cat: "ALL", sort: "featured" };
      $("#course-search").value = ""; $("#course-sort").value = "featured";
      document.querySelectorAll(".chip").forEach(ch => ch.classList.toggle("active", ch.dataset.cat === "ALL"));
      paintCourseGrid();
    }));
    return;
  }
  list.forEach((c) => {
    const en = enrollmentFor(c.id);
    const card = el("div", { className: "course-card" }, coverEl(c));
    const body = el("div", { className: "card-body" },
      el("h3", { className: "card-title", textContent: c.title }),
      el("p", { className: "card-desc muted", textContent: c.description || "" }),
      el("p", { className: "card-meta" },
        el("span", { className: "meta-chip", innerHTML: icon("list") + `<span>${c.lessonCount} chapter${c.lessonCount === 1 ? "" : "s"}</span>` }),
        el("span", { className: "meta-chip", innerHTML: icon("book") + `<span>${(c.category || "").replace("JAVASCRIPT", "JavaScript").replace("JAVA", "Java").replace("DSA", "DSA")}</span>` })));
    if (en) {
      body.append(progressBar(en.progressPercent),
        el("p", { className: "muted small", style: "margin:0", textContent: `${en.completedLessons}/${en.totalLessons} chapters read · ${en.progressPercent}%` }));
    }
    const foot = el("div", { className: "card-foot" },
      el("span", { className: "price" + (Number(c.price) === 0 ? " free" : ""), textContent: fmtPrice(c.price) }));
    const actions = el("span", { style: "display:flex;gap:8px;flex-wrap:wrap" });
    const previewBtn = el("button", { className: "btn btn-ghost btn-small", type: "button", textContent: "Preview" });
    previewBtn.onclick = () => openReader(null, c);
    actions.append(previewBtn);
    if (state.me?.role === "ROLE_STUDENT") {
      if (en) {
        const cont = el("button", { className: "btn btn-primary btn-small", type: "button", textContent: en.progressPercent >= 100 ? "Review" : "Continue" });
        cont.onclick = () => openReader(en, null);
        actions.append(cont);
      } else {
        const enrollBtn = el("button", { className: "btn btn-primary btn-small", type: "button", textContent: "Enrol" });
        enrollBtn.onclick = async () => {
          enrollBtn.disabled = true; enrollBtn.textContent = "Enrolling…";
          try {
            const created = await api("/enrollments", { method: "POST", body: { courseId: c.id } });
            toast("Enrolled in " + c.title + " — happy reading!", "ok");
            await ensureEnrollments(true);
            if (created && created.id) openReader(enrollmentFor(c.id) || created, c);
            else { paintCourseGrid(); }
          } catch (e2) { toast(e2.message, "error"); enrollBtn.disabled = false; enrollBtn.textContent = "Enrol"; }
        };
        actions.append(enrollBtn);
      }
    } else if (!state.me) {
      const loginBtn = el("button", { className: "btn btn-primary btn-small", type: "button", textContent: "Log in to start" });
      loginBtn.onclick = () => { toast("Log in (or create a free account) to start this course.", "ok"); showView("auth"); };
      actions.append(loginBtn);
    }
    foot.append(actions);
    body.append(foot);
    card.append(body);
    grid.append(card);
  });
}
function renderContinueRail() {
  const wrap = $("#continue-wrap");
  wrap.innerHTML = "";
  if (!state.me || state.me.role !== "ROLE_STUDENT" || !state.enrollments) return;
  const inProgress = state.enrollments.filter((en) => (en.progressPercent || 0) < 100);
  if (!inProgress.length) return;
  const section = el("div", { className: "continue-wrap" },
    el("div", { className: "continue-head" },
      el("h2", { textContent: "Continue learning" }),
      el("span", { className: "muted small", textContent: "Pick up right where you left off." })));
  const track = el("div", { className: "continue-track" });
  inProgress.forEach((en) => {
    const course = (state.courses || []).find((c) => c.id === en.courseId) || { title: en.courseTitle, category: en.courseCategory, level: null };
    const card = el("div", { className: "continue-card" },
      el("h3", { textContent: en.courseTitle || course.title || "Course" }),
      progressBar(en.progressPercent),
      el("span", { className: "muted small", textContent: `${en.completedLessons}/${en.totalLessons} chapters · ${en.progressPercent}% read` }));
    const row = el("div", { className: "row" }, el("span", { className: "pill" + (en.status === "COMPLETED" ? " pill-ok" : ""), textContent: en.status === "COMPLETED" ? "Completed" : "In progress" }));
    const btn = el("button", { className: "btn btn-primary btn-small", type: "button", textContent: "Resume →" });
    btn.onclick = () => openReader(en, null);
    row.append(btn);
    card.append(row);
    track.append(card);
  });
  section.append(track);
  wrap.append(section);
}
$("#course-search").addEventListener("input", (e) => { state.filter.q = e.target.value.trim(); if (state.courses) paintCourseGrid(); });
$("#course-sort").addEventListener("change", (e) => { state.filter.sort = e.target.value; if (state.courses) paintCourseGrid(); });
document.querySelectorAll(".chip").forEach(ch => ch.addEventListener("click", () => {
  document.querySelectorAll(".chip").forEach(x => x.classList.toggle("active", x === ch));
  state.filter.cat = ch.dataset.cat;
  if (state.courses) paintCourseGrid();
}));

/* ---------------- MY LEARNING (shelf) ---------------- */
async function renderLearn() {
  const listRoot = $("#learn-list");
  listRoot.innerHTML = "";
  $("#learn-home").classList.remove("hidden");
  $("#reader").classList.add("hidden");
  closeChapterDrawer();
  const skelWrap = el("div", { className: "grid" });
  for (let i = 0; i < 3; i++) skelWrap.append(el("div", { className: "skel skel-card" }));
  listRoot.append(skelWrap);
  let enrollments;
  try { enrollments = await ensureEnrollments(true); }
  catch (e) { enrollments = []; }
  listRoot.innerHTML = "";
  if (!enrollments.length) {
    listRoot.append(emptyState("No courses yet — your shelf is empty", "Enrol in a course and it will appear here with your reading progress, chapter by chapter.", "Browse courses", () => navigate("courses")));
    return;
  }
  if (!state.courses) { try { state.courses = await api("/courses"); } catch (e) { state.courses = []; } }
  const grid = el("div", { className: "grid" });
  enrollments.forEach((en) => {
    const course = (state.courses || []).find((c) => c.id === en.courseId) || { title: en.courseTitle, category: en.courseCategory, level: null, lessonCount: en.totalLessons };
    const done = en.status === "COMPLETED" || en.progressPercent >= 100;
    const card = el("div", { className: "course-card" }, coverEl(course, true));
    const body = el("div", { className: "card-body" },
      el("div", { style: "display:flex;gap:8px;align-items:center" },
        el("h3", { className: "card-title", textContent: en.courseTitle || course.title, style: "flex:1" }),
        el("span", { className: "pill " + (done ? "pill-ok" : "pill-warn"), textContent: done ? "Completed" : "In progress" })),
      progressBar(en.progressPercent),
      el("p", { className: "muted small", style: "margin:0", textContent: `${en.completedLessons}/${en.totalLessons} chapters read · ${en.progressPercent}%` }));
    const foot = el("div", { className: "card-foot" },
      el("span", { className: "muted small", textContent: en.enrolledAt ? "Started " + fmtDate(en.enrolledAt) : "" }),
      el("button", { className: "btn btn-primary btn-small", type: "button", textContent: done ? "Review course" : "Continue reading" }));
    foot.querySelector("button").onclick = () => openReader(en, null);
    body.append(foot);
    card.append(body);
    grid.append(card);
  });
  listRoot.append(grid);
}

/* ---------------- READER ---------------- */
function fmtDate(v) { return v ? new Date(v).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "-"; }
function fmtDateTime(v) { return v ? new Date(v).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "-"; }

function inlineFmt(rawEscaped) {
  const codeSpans = [];
  let s = String(rawEscaped).replace(/`([^`]+)`/g, (m, c) => { codeSpans.push(c); return "\u0001" + (codeSpans.length - 1) + "\u0002"; });
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  s = s.replace(/\u0001(\d+)\u0002/g, (m, i) => "<code>" + codeSpans[Number(i)] + "</code>");
  return s;
}
function contentToHtml(content) {
  const lines = String(content || "").split(/\r?\n/);
  const blocks = [];
  let i = 0;
  let firstPara = true;
  const flushPara = (buf) => { if (buf.length) { blocks.push(`<p${firstPara ? ' class="lead"' : ""}>${inlineFmt(esc(buf.join(" ")))}</p>`); firstPara = false; } };
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim().split(/\s+/)[0] || "code";
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) { codeLines.push(lines[i]); i++; }
      i++;
      blocks.push(`<div class="codeblock"><div class="code-head"><span>${esc(lang)}</span><button type="button" class="copy-btn">Copy</button></div><pre><code>${esc(codeLines.join("\n"))}</code></pre></div>`);
      continue;
    }
    if (!trimmed) { i++; continue; }
    if (trimmed.startsWith("## ") || trimmed.startsWith("##\t")) {
      blocks.push(`<h3>${inlineFmt(esc(trimmed.slice(3).trim()))}</h3>`); i++; continue;
    }
    if (trimmed.startsWith("# ")) {
      blocks.push(`<h2>${inlineFmt(esc(trimmed.slice(2).trim()))}</h2>`); i++; continue;
    }
    if (trimmed.startsWith(">")) {
      const quote = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) { quote.push(lines[i].trim().replace(/^>\s?/, "")); i++; }
      blocks.push(`<blockquote class="callout"><p>${inlineFmt(esc(quote.join(" ")))}</p></blockquote>`);
      continue;
    }
    if (/^[-*•]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) { items.push(lines[i].trim().replace(/^[-*•]\s+/, "")); i++; }
      blocks.push("<ul>" + items.map((it) => `<li>${inlineFmt(esc(it))}</li>`).join("") + "</ul>");
      continue;
    }
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) { items.push(lines[i].trim().replace(/^\d+[.)]\s+/, "")); i++; }
      blocks.push("<ol>" + items.map((it) => `<li>${inlineFmt(esc(it))}</li>`).join("") + "</ol>");
      continue;
    }
    const para = [];
    while (i < lines.length) {
      const t = lines[i].trim();
      if (!t || t.startsWith("#") || t.startsWith(">") || t.startsWith("```") || /^[-*•]\s+/.test(t) || /^\d+[.)]\s+/.test(t)) break;
      para.push(t); i++;
    }
    flushPara(para);
  }
  return blocks.join("\n");
}
function readMinutes(lesson) {
  if (lesson.durationMinutes) return Number(lesson.durationMinutes);
  const words = String(lesson.content || "").replace(/[#>*`\-]/g, " ").split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 180));
}

async function openReader(enrollment, courseHint) {
  showView("learn");
  $("#learn-home").classList.add("hidden");
  const reader = $("#reader");
  reader.classList.remove("hidden");
  closeChapterDrawer();
  const courseId = enrollment ? enrollment.courseId : courseHint.id;
  const courseTitle = enrollment ? (enrollment.courseTitle || courseHint?.title || "Course") : courseHint.title;
  state.reader = {
    enrollment: enrollment || null,
    courseId, courseTitle,
    lessons: [], progress: new Map(), currentId: null,
    preview: !enrollment,
  };
  $("#reader-course-title").textContent = courseTitle;
  $("#lesson-body").innerHTML = '<div class="skel" style="height:180px"></div><div class="skel" style="height:120px;margin-top:14px"></div>';
  $("#lesson-title").textContent = "Loading chapters…";
  $("#reader-chapters").innerHTML = "";
  $("#lesson-actions").classList.toggle("hidden", state.reader.preview);
  $("#lesson-preview-note").classList.toggle("hidden", !state.reader.preview);
  $("#reader-back").textContent = state.reader.preview ? "← All courses" : "← All my courses";
  let lessons, progress = [];
  try {
    const jobs = [api(`/courses/${courseId}/lessons`)];
    if (enrollment) jobs.push(api(`/enrollments/${enrollment.id}/progress`));
    [lessons, progress] = await Promise.all(jobs);
  } catch (e) {
    $("#lesson-body").innerHTML = "";
    $("#lesson-body").append(el("p", { className: "muted", textContent: "Could not load this course: " + e.message }));
    toast(e.message, "error");
    return;
  }
  state.reader.lessons = (lessons || []).slice().sort((a, b) => a.position - b.position);
  state.reader.progress = new Map((progress || []).map((p) => [p.lessonId, p]));
  paintChapterIndex();
  updateReaderOverall();
  const start = state.reader.lessons.find((l) => {
    const p = state.reader.progress.get(l.id);
    return p && p.status !== "COMPLETED";
  }) || state.reader.lessons.find((l) => {
    const p = state.reader.progress.get(l.id);
    return p && p.status === "IN_PROGRESS";
  }) || state.reader.lessons[0];
  if (start) renderLesson(start.id);
  else {
    $("#lesson-title").textContent = "No chapters yet";
    $("#lesson-body").innerHTML = "<p>This course has no chapters yet. Check back soon.</p>";
  }
}
function statusOf(lessonId) {
  return state.reader?.progress.get(lessonId)?.status || "NOT_STARTED";
}
function paintChapterIndex() {
  const ol = $("#reader-chapters");
  ol.innerHTML = "";
  (state.reader?.lessons || []).forEach((l) => {
    const st = statusOf(l.id);
    const isCurrent = l.id === state.reader.currentId;
    const circle = el("span", { className: "chapter-status" });
    if (st === "COMPLETED") circle.innerHTML = icon("check");
    else if (st === "IN_PROGRESS") circle.innerHTML = icon("play");
    else circle.textContent = l.position;
    const btn = el("button", {
      type: "button",
      className: "chapter-item" + (st === "COMPLETED" ? " done" : "") + (isCurrent ? " active" : ""),
    }, circle,
      el("span", { className: "ch-title", textContent: l.title }),
      el("span", { className: "ch-dur", textContent: readMinutes(l) + "m" }));
    btn.onclick = () => { renderLesson(l.id); closeChapterDrawer(); };
    ol.append(el("li", {}, btn));
  });
}
function updateReaderOverall() {
  const r = state.reader;
  if (!r) return;
  const total = r.lessons.length;
  const done = r.lessons.filter((l) => statusOf(l.id) === "COMPLETED").length;
  const pct = total ? Math.round((done * 100) / total) : 0;
  $("#reader-progress-fill").style.width = pct + "%";
  $("#reader-progress-text").textContent = r.preview ? `${total} chapters · preview` : `${done} of ${total} chapters read · ${pct}%`;
}
function renderLesson(lessonId) {
  const r = state.reader;
  if (!r) return;
  const idx = r.lessons.findIndex((l) => l.id === lessonId);
  if (idx < 0) return;
  const lesson = r.lessons[idx];
  r.currentId = lessonId;
  paintChapterIndex();
  $("#lesson-kicker").textContent = `Chapter ${lesson.position} of ${r.lessons.length} · ${r.courseTitle}`;
  $("#lesson-title").textContent = lesson.title;
  $("#lesson-readtime").innerHTML = icon("clock") + `<span>~${readMinutes(lesson)} min read</span>`;
  const p = r.progress.get(lessonId);
  const st = p?.status || "NOT_STARTED";
  const pill = $("#lesson-status");
  pill.textContent = st === "COMPLETED" ? "Completed ✓" : st === "IN_PROGRESS" ? "In progress" : "Not started";
  pill.className = "pill " + (st === "COMPLETED" ? "pill-ok" : st === "IN_PROGRESS" ? "pill-warn" : "pill-muted");
  $("#lesson-body").innerHTML = contentToHtml(lesson.content);
  const pct = p?.progressPercent || 0;
  const range = $("#lesson-range");
  range.value = pct;
  $("#lesson-range-out").textContent = pct + "%";
  syncStatusButtons(st);
  const prev = $("#lesson-prev"), next = $("#lesson-next");
  prev.disabled = idx === 0;
  next.disabled = idx >= r.lessons.length - 1;
  next.querySelector("span").textContent = idx >= r.lessons.length - 1 ? "Course complete 🎉" : "Next chapter";
  prev.querySelector("span").textContent = idx === 0 ? "First chapter" : "Previous chapter";
  const wrap = $("#reader");
  safeScrollTo((wrap.offsetTop || 0) - 64);
  updateScrollProgress();
}
function syncStatusButtons(status) {
  document.querySelectorAll(".status-btn").forEach((b) => {
    const on = b.dataset.status === status;
    b.classList.toggle("selected", on);
    if (on) b.classList.add("pop"); else b.classList.remove("pop");
  });
}
async function saveLessonProgress(status, pct, silent = false) {
  const r = state.reader;
  if (!r || r.preview || !r.enrollment) return;
  const lessonId = r.currentId;
  try {
    const saved = await api(`/enrollments/${r.enrollment.id}/progress?lessonId=${lessonId}`, {
      method: "POST", body: { status, progressPercent: pct },
    });
    r.progress.set(lessonId, saved || { lessonId, status, progressPercent: pct });
    // keep the shelf/catalogue cache honest
    const total = r.lessons.length;
    const doneCount = r.lessons.filter((l) => statusOf(l.id) === "COMPLETED").length;
    r.enrollment.completedLessons = doneCount;
    r.enrollment.totalLessons = total;
    r.enrollment.progressPercent = total ? Math.round((doneCount * 100) / total) : 0;
    r.enrollment.status = doneCount === total && total > 0 ? "COMPLETED" : "ACTIVE";
    paintChapterIndex();
    updateReaderOverall();
    syncStatusButtons(status);
    const lesson = r.lessons.find((l) => l.id === lessonId);
    $("#lesson-status").textContent = status === "COMPLETED" ? "Completed ✓" : status === "IN_PROGRESS" ? "In progress" : "Not started";
    $("#lesson-status").className = "pill " + (status === "COMPLETED" ? "pill-ok" : status === "IN_PROGRESS" ? "pill-warn" : "pill-muted");
    if (status === "COMPLETED" && !silent) {
      toast("Chapter complete — nice work!", "ok");
      const next = $("#lesson-next");
      if (next && !next.disabled) { next.classList.remove("pop"); void next.offsetWidth; next.classList.add("pop"); }
    }
    if (lesson) { /* keep title/meta in sync */ }
  } catch (e) {
    toast(e.message, "error");
  }
}
$("#lesson-range").addEventListener("input", (e) => {
  $("#lesson-range-out").textContent = e.target.value + "%";
});
$("#lesson-range").addEventListener("change", (e) => {
  const pct = Number(e.target.value);
  const status = pct >= 100 ? "COMPLETED" : pct <= 0 ? "NOT_STARTED" : "IN_PROGRESS";
  saveLessonProgress(status, pct);
});
document.querySelectorAll(".status-btn").forEach((b) => b.addEventListener("click", () => {
  const status = b.dataset.status;
  let pct = status === "COMPLETED" ? 100 : status === "NOT_STARTED" ? 0 : (Number($("#lesson-range").value) || 0);
  if (status === "IN_PROGRESS" && pct === 0) pct = 50;
  $("#lesson-range").value = pct;
  $("#lesson-range-out").textContent = pct + "%";
  saveLessonProgress(status, pct);
}));
$("#lesson-prev").addEventListener("click", () => stepLesson(-1));
$("#lesson-next").addEventListener("click", () => stepLesson(1));
function stepLesson(dir) {
  const r = state.reader;
  if (!r) return;
  const idx = r.lessons.findIndex((l) => l.id === r.currentId);
  const target = r.lessons[idx + dir];
  if (target) renderLesson(target.id);
}
$("#reader-back").addEventListener("click", () => {
  if (state.reader?.preview) navigate("courses");
  else { showView("learn"); renderLearn(); }
});
function closeChapterDrawer() {
  $("#reader-index").classList.remove("open");
  $("#reader-backdrop").classList.add("hidden");
}
$("#reader-chapters-btn").addEventListener("click", () => {
  $("#reader-index").classList.add("open");
  $("#reader-backdrop").classList.remove("hidden");
});
$("#reader-backdrop").addEventListener("click", closeChapterDrawer);
/* reader text size */
const READER_SIZES = ["0.98rem", "1.07rem", "1.18rem", "1.3rem"];
let readerSizeIdx = 1;
try { const saved = parseInt(localStorage.getItem("lh_reader_size") || "1", 10); if (saved >= 0 && saved < READER_SIZES.length) readerSizeIdx = saved; } catch (e) { /* noop */ }
function applyReaderSize() { $("#reader-article").style.setProperty("--reader-size", READER_SIZES[readerSizeIdx]); }
$("#font-inc").addEventListener("click", () => { readerSizeIdx = Math.min(READER_SIZES.length - 1, readerSizeIdx + 1); applyReaderSize(); try { localStorage.setItem("lh_reader_size", String(readerSizeIdx)); } catch (e) { /* noop */ } });
$("#font-dec").addEventListener("click", () => { readerSizeIdx = Math.max(0, readerSizeIdx - 1); applyReaderSize(); try { localStorage.setItem("lh_reader_size", String(readerSizeIdx)); } catch (e) { /* noop */ } });
applyReaderSize();
/* scroll progress hairline */
function updateScrollProgress() {
  const bar = $("#read-progress > span");
  const article = $("#reader-article");
  if (!bar || !article || $("#reader").classList.contains("hidden")) { if (bar) bar.style.width = "0%"; return; }
  const rect = article.getBoundingClientRect();
  const total = article.offsetHeight - window.innerHeight * 0.6;
  const read = Math.min(Math.max(-rect.top + 120, 0), Math.max(total, 1));
  const pct = total > 0 ? Math.round((read / total) * 100) : 100;
  bar.style.width = Math.max(0, Math.min(100, pct)) + "%";
}
window.addEventListener("scroll", () => { if (state.reader) updateScrollProgress(); }, { passive: true });
document.addEventListener("keydown", (e) => {
  if (!state.reader || $("#reader").classList.contains("hidden")) return;
  const tag = (document.activeElement && document.activeElement.tagName) || "";
  if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
  if (e.key === "ArrowRight") stepLesson(1);
  if (e.key === "ArrowLeft") stepLesson(-1);
});

/* ---------------- QUIZZES ---------------- */
async function renderQuizCourses() {
  const grid = $("#quiz-courses");
  $("#quiz-home").classList.remove("hidden");
  $("#quiz-runner").classList.add("hidden");
  $("#quiz-result").classList.add("hidden");
  grid.innerHTML = "";
  for (let i = 0; i < 3; i++) grid.append(el("div", { className: "skel skel-card" }));
  const enrollments = await ensureEnrollments(true);
  grid.innerHTML = "";
  if (!enrollments.length) {
    grid.append(emptyState("Quizzes unlock once you enrol", "Pick a course you want to test yourself on, enrol, and its quiz will appear here.", "Browse courses", () => navigate("courses")));
    return;
  }
  if (!state.courses) { try { state.courses = await api("/courses"); } catch (e) { state.courses = []; } }
  enrollments.forEach((en) => {
    const course = (state.courses || []).find((c) => c.id === en.courseId) || { title: en.courseTitle, category: en.courseCategory, level: null };
    const card = el("div", { className: "course-card" }, coverEl(course, true));
    const body = el("div", { className: "card-body" },
      el("h3", { className: "card-title", textContent: en.courseTitle || course.title }),
      el("p", { className: "card-desc muted", textContent: "A short quiz on this course. You get instant feedback with the right answers afterwards — win or learn." }));
    const foot = el("div", { className: "card-foot" },
      el("span", { className: "muted small", textContent: en.progressPercent >= 100 ? "Course finished — test it all!" : `${en.completedLessons}/${en.totalLessons} chapters read` }),
      el("button", { className: "btn btn-primary btn-small", type: "button", textContent: "Open quiz" }));
    foot.querySelector("button").onclick = () => openQuiz(en);
    body.append(foot);
    card.append(body);
    grid.append(card);
  });
}
async function openQuiz(en) {
  $("#quiz-home").classList.add("hidden");
  $("#quiz-result").classList.add("hidden");
  $("#quiz-runner").classList.remove("hidden");
  const qbox = $("#quiz-question");
  qbox.innerHTML = '<div class="skel" style="height:220px;margin-top:18px"></div>';
  $("#quiz-title").textContent = "Loading quiz…";
  $("#quiz-meta").textContent = "";
  $("#quiz-dots").innerHTML = "";
  $("#quiz-prev").classList.add("hidden"); $("#quiz-next").classList.add("hidden"); $("#quiz-submit").classList.add("hidden");
  let quiz;
  try { quiz = await api(`/quizzes/course/${en.courseId}`); }
  catch (e) {
    $("#quiz-title").textContent = en.courseTitle || "Quiz";
    qbox.innerHTML = "";
    qbox.append(emptyState("No quiz for this course yet", e.message, "Back to quizzes", () => { $("#quiz-runner").classList.add("hidden"); $("#quiz-home").classList.remove("hidden"); }));
    return;
  }
  quiz.questions = (quiz.questions || []).slice().sort((a, b) => (a.position || 0) - (b.position || 0));
  state.quiz = { enrollment: en, quiz, idx: 0, answers: new Map(), attemptId: null };
  $("#quiz-title").textContent = quiz.title;
  $("#quiz-meta").textContent = quiz.description || "";
  renderQuizStart();
}
function renderQuizStart() {
  const Q = state.quiz;
  const totalPts = Q.quiz.questions.reduce((s, q) => s + (q.points || 0), 0);
  $("#quiz-progress-fill").style.width = "0%";
  $("#quiz-progress-text").textContent = `${Q.quiz.questions.length} questions · pass at ${Q.quiz.passingScore}%`;
  $("#quiz-prev").classList.add("hidden"); $("#quiz-next").classList.add("hidden"); $("#quiz-submit").classList.add("hidden");
  $("#quiz-dots").innerHTML = "";
  const box = $("#quiz-question");
  box.innerHTML = "";
  const start = el("div", { className: "card-flat q-card quiz-start" },
    el("p", { className: "q-kicker", textContent: "Ready when you are" }),
    el("p", { className: "muted", style: "max-width:34em;margin:10px auto 0", textContent: quizIntro(Q.quiz) }));
  const meta = el("div", { className: "meta-row" },
    el("span", { className: "meta-chip", innerHTML: icon("list") + `<span>${Q.quiz.questions.length} questions</span>` }),
    el("span", { className: "meta-chip", innerHTML: icon("target") + `<span>Pass at ${Q.quiz.passingScore}%</span>` }),
    el("span", { className: "meta-chip", innerHTML: icon("trophy") + `<span>${totalPts} points</span>` }));
  if (Q.quiz.timeLimitMinutes) meta.append(el("span", { className: "meta-chip", innerHTML: icon("clock") + `<span>${Q.quiz.timeLimitMinutes} min suggested</span>` }));
  const btn = el("button", { className: "btn btn-primary", type: "button", textContent: "Start attempt" });
  btn.onclick = startQuizAttempt;
  start.append(meta, btn);
  box.append(start);
}
function quizIntro(quiz) {
  return `Answer every question, then submit once. You'll see your score and the correct answers right away — no pressure, just feedback.`;
}
async function startQuizAttempt() {
  const Q = state.quiz;
  if (!Q) return;
  try {
    const attempt = await api(`/quizzes/${Q.quiz.id}/attempts?enrollmentId=${Q.enrollment.id}`, { method: "POST" });
    Q.attemptId = attempt.id;
    Q.answers = new Map();
    Q.idx = 0;
    renderQuestion();
  } catch (e) { toast(e.message, "error"); }
}
function renderQuestion() {
  const Q = state.quiz;
  if (!Q) return;
  const { quiz, idx } = Q;
  const q = quiz.questions[idx];
  if (!q) return;
  $("#quiz-prev").classList.remove("hidden");
  $("#quiz-prev").disabled = idx === 0;
  const last = idx === quiz.questions.length - 1;
  $("#quiz-next").classList.toggle("hidden", last);
  $("#quiz-submit").classList.toggle("hidden", !last);
  paintQuizDots();
  paintQuizProgress();
  const box = $("#quiz-question");
  box.innerHTML = "";
  const card = el("div", { className: "card-flat q-card" },
    el("p", { className: "q-kicker", textContent: `Question ${idx + 1} of ${quiz.questions.length} · ${q.points} pt${q.points === 1 ? "" : "s"}` }),
    el("p", { className: "q-prompt", textContent: q.prompt }));
  ["A", "B", "C", "D"].forEach((opt) => {
    const label = el("label", { className: "option-card" + (Q.answers.get(q.id) === opt ? " selected" : "") });
    const input = el("input", { type: "radio", name: "q" + q.id, value: opt });
    if (Q.answers.get(q.id) === opt) input.checked = true;
    input.addEventListener("change", () => {
      Q.answers.set(q.id, opt);
      label.parentElement.querySelectorAll(".option-card").forEach((x) => x.classList.remove("selected"));
      label.classList.add("selected");
      paintQuizDots();
      paintQuizProgress();
    });
    label.append(input,
      el("span", { className: "opt-key", textContent: opt }),
      el("span", { className: "opt-text", textContent: q["option" + opt] || "" }));
    card.append(label);
  });
  box.append(card);
}
function paintQuizDots() {
  const Q = state.quiz;
  const dots = $("#quiz-dots");
  dots.innerHTML = "";
  Q.quiz.questions.forEach((q, i) => {
    const d = el("button", {
      type: "button",
      className: "dot" + (Q.answers.has(q.id) ? " answered" : "") + (i === Q.idx ? " current" : ""),
      textContent: i + 1,
      "aria-label": `Go to question ${i + 1}`,
    });
    d.onclick = () => { Q.idx = i; renderQuestion(); };
    dots.append(d);
  });
}
function paintQuizProgress() {
  const Q = state.quiz;
  const total = Q.quiz.questions.length;
  const answered = Q.answers.size;
  $("#quiz-progress-fill").style.width = (total ? Math.round((answered * 100) / total) : 0) + "%";
  $("#quiz-progress-text").textContent = `Question ${Q.idx + 1} of ${total} · ${answered} answered`;
}
$("#quiz-prev").addEventListener("click", () => { const Q = state.quiz; if (Q && Q.idx > 0) { Q.idx--; renderQuestion(); } });
$("#quiz-next").addEventListener("click", () => { const Q = state.quiz; if (Q && Q.idx < Q.quiz.questions.length - 1) { Q.idx++; renderQuestion(); } });
$("#quiz-back").addEventListener("click", () => { $("#quiz-runner").classList.add("hidden"); $("#quiz-home").classList.remove("hidden"); });
$("#quiz-submit").addEventListener("click", submitQuiz);
async function submitQuiz() {
  const Q = state.quiz;
  if (!Q || !Q.attemptId) return;
  const missing = Q.quiz.questions.findIndex((q) => !Q.answers.has(q.id));
  if (missing >= 0) {
    const left = Q.quiz.questions.length - Q.answers.size;
    toast(`You still have ${left} unanswered question${left === 1 ? "" : "s"} — here's the first one.`, "error");
    Q.idx = missing;
    renderQuestion();
    return;
  }
  const btn = $("#quiz-submit");
  btn.disabled = true; btn.textContent = "Grading…";
  try {
    const answers = Q.quiz.questions.map((q) => ({ questionId: q.id, selectedOption: Q.answers.get(q.id) || null }));
    const res = await api(`/quizzes/${Q.quiz.id}/attempts/submit`, { method: "POST", body: { attemptId: Q.attemptId, answers } });
    renderQuizResult(res);
  } catch (e) { toast(e.message, "error"); }
  btn.disabled = false; btn.textContent = "Submit quiz";
}
function renderQuizResult(res) {
  const Q = state.quiz;
  $("#quiz-runner").classList.add("hidden");
  $("#quiz-result").classList.remove("hidden");
  const pct = Number(res.percentage) || 0;
  const fill = $("#result-ring-fill");
  fill.style.stroke = res.passed ? "var(--green)" : "var(--red)";
  const C = 439.82;
  fill.style.strokeDashoffset = C;
  requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.strokeDashoffset = String(C * (1 - Math.min(100, pct) / 100)); }));
  $("#result-pct").textContent = pct + "%";
  const title = $("#result-title");
  title.textContent = res.passed ? "Passed — great work!" : "Not passed yet";
  title.className = res.passed ? "pass" : "fail";
  $("#result-sub").textContent = `You scored ${res.score} of ${res.totalPoints} points (${pct}%). Passing mark is ${Q.quiz.passingScore}%. ${res.passed ? "You've mastered this course's quiz." : "Review the correct answers below, then try again."}`;
  const list = $("#result-list");
  list.innerHTML = "";
  const head = el("h3", { style: "font-family:var(--font-display);font-size:1.3rem;margin:26px 0 4px", textContent: "Review: the right answers" });
  list.append(head);
  (res.results || []).forEach((r, i) => {
    const q = Q.quiz.questions[i];
    if (!q) return;
    const card = el("div", { className: "card-flat review-card " + (r.correct ? "correct" : "wrong") },
      el("p", { className: "q-kicker", textContent: `Question ${i + 1}${r.correct ? " · correct" : " · worth another look"}` }),
      el("p", { className: "q-prompt", textContent: q.prompt }));
    const yourLine = el("p", { className: "rv-line" });
    yourLine.innerHTML = (r.correct ? icon("check") : icon("x")) +
      `<span class="${r.correct ? "rv-correct" : "rv-wrong"}">Your answer: ${r.selectedOption ? r.selectedOption + " — " + esc(q["option" + r.selectedOption] || "") : "— (skipped)"}</span>`;
    const pts = el("span", { className: "rv-points", textContent: `+${r.pointsAwarded} pt${r.pointsAwarded === 1 ? "" : "s"}` });
    yourLine.append(pts);
    card.append(yourLine);
    if (!r.correct) {
      const right = el("p", { className: "rv-line" });
      right.innerHTML = icon("check") + `<span class="rv-correct">Correct answer: ${r.correctOption} — ${esc(q["option" + r.correctOption] || "")}</span>`;
      card.append(right);
    }
    list.append(card);
  });
  const rEl = $("#quiz-result");
  safeScrollTo((rEl.offsetTop || 0) - 64);
}
$("#result-retake").addEventListener("click", () => {
  const Q = state.quiz;
  if (!Q) return;
  $("#quiz-result").classList.add("hidden");
  $("#quiz-runner").classList.remove("hidden");
  renderQuizStart();
});
$("#result-back").addEventListener("click", () => { $("#quiz-result").classList.add("hidden"); $("#quiz-home").classList.remove("hidden"); });

/* ---------------- ADMIN ---------------- */
function adminTable(headers, rowsData) {
  const table = el("table", { className: "admin-table" });
  const head = el("tr");
  headers.forEach((h) => head.append(el("th", { textContent: h })));
  table.append(el("thead", {}, head));
  const body = el("tbody");
  rowsData.forEach((row) => {
    const tr = el("tr");
    row.forEach((cell) => {
      const td = el("td");
      if (cell && typeof cell === "object" && cell.__html) td.innerHTML = cell.__html;
      else td.textContent = cell === null || cell === undefined || cell === "" ? "-" : String(cell);
      tr.append(td);
    });
    body.append(tr);
  });
  table.append(body);
  const wrap = el("div", { className: "admin-table-wrap" });
  wrap.append(table);
  return wrap;
}
function statusPill(status) {
  const map = { COMPLETED: "ok", GRADED: "ok", IN_PROGRESS: "warn", ACTIVE: "warn", NOT_STARTED: "" };
  const label = { COMPLETED: "Completed", IN_PROGRESS: "In progress", NOT_STARTED: "Not started", ACTIVE: "Active", GRADED: "Graded" }[status] || status;
  return { __html: `<span class="status-pill ${map[status] || ""}">${esc(label)}</span>` };
}
async function loadAdminStudentDetail(userId, detailBox) {
  detailBox.innerHTML = '<div class="skel" style="height:160px"></div>';
  let d;
  try { d = await api(`/admin/students/${userId}`); }
  catch (e) { detailBox.innerHTML = ""; detailBox.append(el("p", { className: "muted", textContent: "Could not load student: " + e.message })); toast(e.message, "error"); return; }
  detailBox.innerHTML = "";
  detailBox.append(el("h2", { textContent: `${d.fullName} — ${d.email}` }));
  detailBox.append(el("p", { className: "muted", textContent: `Joined ${fmtDate(d.createdAt)} · ${d.role}` }));
  if (!d.enrollments.length) detailBox.append(el("p", { className: "muted", textContent: "Not enrolled in any course yet." }));
  d.enrollments.forEach((en) => {
    detailBox.append(el("h3", { textContent: `${en.courseTitle || "Course"} — ${en.completedLessons}/${en.totalLessons} chapters · ${en.progressPercent}%` }));
    detailBox.append(progressBar(en.progressPercent));
    detailBox.append(adminTable(
      ["#", "Chapter", "Read status", "Progress", "Last accessed", "Completed"],
      (en.lessons || []).map((l) => [l.position, l.lessonTitle, statusPill(l.status), l.progressPercent + "%", fmtDateTime(l.lastAccessedAt), fmtDateTime(l.completedAt)])));
  });
  detailBox.append(el("h2", { textContent: "Quiz attempts", style: "margin-top:34px" }));
  if (!d.quizAttempts.length) detailBox.append(el("p", { className: "muted", textContent: "No quiz attempts yet." }));
  else detailBox.append(adminTable(
    ["Quiz", "Course", "Score", "%", "Result", "Started", "Submitted"],
    d.quizAttempts.map((a) => [a.quizTitle || ("Quiz " + a.quizId), a.courseTitle || "-", `${a.score}/${a.totalPoints}`, a.percentage + "%",
      a.status === "GRADED" ? (a.passed ? statusPill("COMPLETED").__html.replace("Completed", "Passed") && { __html: '<span class="status-pill ok">Passed</span>' } : { __html: '<span class="status-pill warn">Failed</span>' }) : statusPill(a.status),
      fmtDateTime(a.startedAt), fmtDateTime(a.submittedAt)])));
  const top = detailBox.offsetTop || 0;
  safeScrollTo(top - 70);
}
function paintAdminStudents(students) {
  const box = $("#admin-students");
  const detailBox = $("#admin-student-detail");
  box.innerHTML = "";
  if (!students.length) { box.append(el("p", { className: "muted", textContent: "No students match your search." })); return; }
  students.forEach((s) => {
    const card = el("div", { className: "student-card" },
      el("span", { className: "avatar-lg", textContent: initials(s.fullName) }));
    const main = el("div", { className: "student-main" },
      el("h3", { textContent: s.fullName }),
      el("p", { className: "student-meta", textContent: `${s.email} · Joined ${fmtDate(s.createdAt)}` }));
    const stats = el("div", { className: "student-stats" });
    stats.innerHTML =
      `<span><strong>${s.enrollmentCount}</strong> course(s)</span>` +
      `<span>Overall progress <strong>${s.overallProgressPercent}%</strong></span>` +
      `<span>Last active <strong>${s.lastActiveAt ? fmtDateTime(s.lastActiveAt) : "never"}</strong></span>`;
    main.append(stats);
    if ((s.enrollments || []).length) {
      const ens = el("div", { className: "student-enrollments" });
      s.enrollments.forEach((en) => {
        ens.append(el("div", { innerHTML: `• <strong>${esc(en.courseTitle || "Course")}</strong> — ${en.completedLessons}/${en.totalLessons} chapters (${en.progressPercent}%)` }));
      });
      main.append(ens);
    } else {
      main.append(el("p", { className: "student-meta", style: "margin-top:8px", textContent: "Not enrolled in any course yet." }));
    }
    main.append(progressBar(s.overallProgressPercent));
    const btn = el("button", { className: "btn btn-primary btn-small", type: "button", textContent: "View full details", style: "margin-top:14px" });
    btn.onclick = () => loadAdminStudentDetail(s.userId, detailBox);
    main.append(btn);
    card.append(main);
    box.append(card);
  });
}
async function renderAdmin() {
  const grid = $("#admin-stats");
  grid.innerHTML = "";
  for (let i = 0; i < 6; i++) grid.append(el("div", { className: "skel", style: "height:98px" }));
  const studentsBox = $("#admin-students");
  const detailBox = $("#admin-student-detail");
  detailBox.innerHTML = "";
  studentsBox.innerHTML = '<div class="skel" style="height:120px"></div>';
  try {
    const stats = await api("/admin/stats");
    grid.innerHTML = "";
    Object.entries(stats).forEach(([k, v]) => {
      grid.append(el("div", { className: "stat-tile" },
        el("span", { className: "stat-num", textContent: v }),
        el("span", { className: "stat-label", textContent: k.replace(/([A-Z])/g, " $1") })));
    });
  } catch (e) { grid.innerHTML = ""; grid.append(el("p", { className: "muted", textContent: "Could not load statistics: " + e.message })); toast(e.message, "error"); }
  let students;
  try { students = await api("/admin/students"); if (!Array.isArray(students)) throw new Error("Unexpected response from server"); }
  catch (e) { studentsBox.innerHTML = ""; studentsBox.append(el("p", { className: "muted", textContent: "Could not load students: " + e.message })); toast(e.message, "error"); return; }
  state.adminStudents = students;
  if (!students.length) { studentsBox.innerHTML = ""; studentsBox.append(el("p", { className: "muted", textContent: "No students registered yet." })); return; }
  paintAdminStudents(students);
}
$("#admin-search").addEventListener("input", (e) => {
  const q = e.target.value.trim().toLowerCase();
  if (!state.adminStudents) return;
  paintAdminStudents(state.adminStudents.filter((s) => !q || `${s.fullName} ${s.email}`.toLowerCase().includes(q)));
});

/* ---------------- BOOT ---------------- */
setAuthUI();
(async () => {
  if (state.token) {
    if (await refreshMe()) showView("courses");
    else showView("auth");
  } else {
    showView("auth");
  }
})();
