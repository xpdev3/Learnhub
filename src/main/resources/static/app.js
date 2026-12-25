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
  if (view === "ssc") {
    if (!state.me) { toast("Log in to enter the SSC Mock Test Centre — your attempts and bookmarks are saved to your account.", "error"); showView("auth"); return; }
    showView("ssc"); renderSscCentre(); return;
  }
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


/* ================= SSC MOCK TEST CENTRE ================= */
const SSC_LETTERS = ["A", "B", "C", "D"];
const SSC_ALL_SUBJECTS = ["QUANT", "REASONING", "ENGLISH", "GA", "COMPUTER", "TECHNICAL"];
const ssc = {
  exams: [], chaptersCache: {}, selectedExam: "", attempt: null, questions: [],
  bookmarked: new Set(), current: 0,
  lang: ["EN", "HI", "BOTH"].includes(localStorage.getItem("lh_ssc_lang")) ? localStorage.getItem("lh_ssc_lang") : "BOTH",
  responses: {}, marked: new Set(), visited: new Set(), timeSpent: {},
  enteredAt: 0, timerId: null, deadline: 0,
  sectionDeadlines: {}, lockedSections: new Set(),
  saveTimer: null, done: false, practiceTimeUpToast: false, lastResult: null,
};
const sscLangOf = (q) => (q && q.subject === "ENGLISH") ? "EN" : (["EN", "HI", "BOTH"].includes(ssc.lang) ? ssc.lang : "BOTH");
const sscLangLabel = () => ssc.lang === "HI" ? "हिन्दी" : ssc.lang === "EN" ? "English" : "EN + हिन्दी";
const sscPromptOf = (q) => { const L = sscLangOf(q); return (L === "HI" && q.promptHi ? q.promptHi : q.promptEn) || q.promptEn || ""; };
const sscExplOf = (q) => {
  const L = sscLangOf(q);
  if (L === "HI") return q.explanationHi || q.explanationEn || "";
  if (L === "BOTH" && q.explanationHi) return q.explanationEn ? `${q.explanationEn} | ${q.explanationHi}` : q.explanationHi;
  return q.explanationEn || "";
};
const sscFmtClock = (totalSec) => {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60), r = s % 60, h = Math.floor(m / 60);
  const mm = String(h ? m % 60 : m).padStart(2, "0"), ss = String(r).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};
const sscFmtDur = (sec) => {
  sec = Math.round(sec || 0);
  if (sec < 60) return sec + "s";
  const m = Math.floor(sec / 60), r = sec % 60;
  return r ? `${m}m ${r}s` : `${m}m`;
};
const sscSubjectLabel = (s) => ({ QUANT: "Quantitative Aptitude", REASONING: "General Reasoning", ENGLISH: "English", GA: "General Awareness", COMPUTER: "Computer Knowledge", TECHNICAL: "Technical" }[s] || s);

async function renderSscCentre() {
  if (!$("#ssc-exams")) return;
  try {
    if (!ssc.exams.length) ssc.exams = await api("/ssc/exams");
  } catch (e) { toast(e.message, "error"); return; }
  sscRenderExamCards();
  sscPopulateExamSelect();
  sscBuilderSync();
  try {
    const stats = await api("/ssc/stats");
    sscRenderStats(stats);
    sscRenderResume(stats);
    sscRenderWeak(stats.weakChapters || []);
  } catch (e) { /* stats are best-effort */ }
  try {
    const attempts = await api("/ssc/attempts");
    sscRenderHistory(attempts);
  } catch (e) { /* best-effort */ }
  if (state.me?.role === "ROLE_ADMIN") {
    $("#ssc-admin-import").classList.remove("hidden");
    sscLoadAdminCounts();
  } else {
    $("#ssc-admin-import").classList.add("hidden");
  }
}
function sscRenderExamCards() {
  const box = $("#ssc-exams");
  box.innerHTML = "";
  for (const e of ssc.exams) {
    const papers = (e.config && e.config.papers) || [];
    const paperLine = papers.map((p) => `${esc(p.name || "Paper")}: ${((p.sections || []).reduce((a, s) => a + (s.questions || 0), 0))}Q · ${p.durationMinutes || "?"} min · +${p.marksPerQuestion ?? "?"} / −${p.negative ?? "?"}`).join("<br>");
    const card = el("button", { className: "ssc-exam-card" + (ssc.selectedExam === e.code ? " selected" : ""), type: "button" },
      el("span", { className: "exam-code", textContent: e.code }),
      el("h3", { textContent: e.name }),
      el("p", {}));
    card.querySelector("p").innerHTML = paperLine + (e.patternNote ? `<br><span class="muted">${esc(e.patternNote)}</span>` : "");
    card.addEventListener("click", () => { ssc.selectedExam = e.code; sscRenderExamCards(); sscPopulateExamSelect(); sscBuilderSync(); });
    box.append(card);
  }
}
function sscPopulateExamSelect() {
  const sel = $("#ssc-exam-select");
  const prev = sel.value || ssc.selectedExam;
  sel.innerHTML = ssc.exams.map((e) => `<option value="${esc(e.code)}">${esc(e.name)}</option>`).join("");
  const want = ssc.exams.some((e) => e.code === prev) ? prev : (ssc.exams[0]?.code || "");
  sel.value = want;
  ssc.selectedExam = want;
}
const sscExamByCode = (code) => ssc.exams.find((e) => e.code === code) || null;
function sscPaperOf(code, idx = 0) {
  const e = sscExamByCode(code);
  const papers = (e && e.config && e.config.papers) || [];
  return papers[idx] || papers[0] || null;
}
function sscBuilderSync() {
  const kind = $("#ssc-kind").value;
  const show = (id, on) => $(id).classList.toggle("hidden", !on);
  const isPool = ["INCORRECT", "BOOKMARK"].includes(kind);
  show("#ssc-row-exam", !isPool);
  show("#ssc-row-paper", kind === "MOCK");
  show("#ssc-row-subject", ["SUBJECT", "CHAPTER", "TOPIC", "DIFFICULTY", "CUSTOM"].includes(kind));
  show("#ssc-row-chapter", ["CHAPTER", "TOPIC"].includes(kind));
  show("#ssc-row-topic", kind === "TOPIC");
  show("#ssc-row-difficulty", ["DIFFICULTY", "CUSTOM"].includes(kind));
  show("#ssc-row-count", true);
  show("#ssc-row-duration", kind !== "MOCK");
  show("#ssc-row-marks", kind !== "MOCK");
  show("#ssc-row-negative", kind !== "MOCK");
  // paper select
  const exam = sscExamByCode(ssc.selectedExam);
  const papers = (exam && exam.config && exam.config.papers) || [];
  const paperSel = $("#ssc-paper-select");
  paperSel.innerHTML = papers.map((p, i) => `<option value="${i}">${esc(p.name || "Paper " + (i + 1))} — ${((p.sections || []).reduce((a, s) => a + (s.questions || 0), 0))} questions, ${p.durationMinutes || "?"} min</option>`).join("");
  // subject select
  const subjSel = $("#ssc-subject");
  const allowAny = ["DIFFICULTY", "CUSTOM"].includes(kind);
  if (kind === "MOCK") {
    // hidden anyway
  } else {
    const paper = sscPaperOf(ssc.selectedExam, Number(paperSel.value) || 0);
    const fromPaper = [...new Set((paper?.sections || []).map((s) => s.subject))];
    const list = fromPaper.length ? fromPaper : SSC_ALL_SUBJECTS;
    const prevSubj = subjSel.value;
    subjSel.innerHTML = (allowAny ? `<option value="">Any subject</option>` : "") + list.map((s) => `<option value="${esc(s)}">${esc(sscSubjectLabel(s))}</option>`).join("");
    if (list.includes(prevSubj) || (allowAny && prevSubj === "")) subjSel.value = prevSubj;
    else if (!allowAny) subjSel.value = list[0] || "";
  }
  // marks/negative placeholders from pattern
  const p0 = sscPaperOf(ssc.selectedExam, Number(paperSel.value) || 0);
  if (p0) {
    $("#ssc-marks").placeholder = `Auto (+${p0.marksPerQuestion ?? 2})`;
    $("#ssc-negative").placeholder = `Auto (−${p0.negative ?? 0})`;
    $("#ssc-duration").placeholder = `Auto (${p0.durationMinutes || 60} min)`;
  }
  const hints = {
    MOCK: "A full paper in the official SSC pattern of the selected exam and paper — question mix, duration, marks and negative marking come from the exam configuration.",
    SUBJECT: "Only the chosen subject, sampled from the whole question bank for this exam.",
    CHAPTER: "Focused practice on one chapter of the chosen subject.",
    TOPIC: "Drill a single topic inside a chapter.",
    DIFFICULTY: "Questions at one difficulty level (optionally within a subject).",
    INCORRECT: "Every question you have ever answered incorrectly, gathered from all your submitted tests.",
    BOOKMARK: "Only the questions you have bookmarked.",
    CUSTOM: "Mix freely — set marks and negative marking to match any pattern.",
  };
  $("#ssc-build-hint").textContent = hints[kind] || "";
  if (["CHAPTER", "TOPIC"].includes(kind)) sscLoadChapters(kind);
}
async function sscLoadChapters(kind) {
  const exam = ssc.selectedExam, subject = $("#ssc-subject").value;
  if (!exam || !subject) return;
  const key = exam + "|" + subject;
  let data = ssc.chaptersCache[key];
  if (!data) {
    try { data = await api("/ssc/chapters?exam=" + encodeURIComponent(exam) + "&subject=" + encodeURIComponent(subject)); ssc.chaptersCache[key] = data; }
    catch (e) { toast(e.message, "error"); return; }
  }
  const entry = (data.subjects || []).find((s) => s.subject === subject);
  const chapters = entry ? entry.chapters : [];
  const chSel = $("#ssc-chapter");
  const prevCh = chSel.value;
  chSel.innerHTML = chapters.map((c) => `<option value="${esc(c.chapter)}">${esc(c.chapter)} (${c.count})</option>`).join("") || `<option value="">No chapters yet</option>`;
  if (chapters.some((c) => c.chapter === prevCh)) chSel.value = prevCh;
  sscSyncTopics(chapters);
}
function sscSyncTopics(chapters) {
  const tSel = $("#ssc-topic");
  const ch = $("#ssc-chapter").value;
  const entry = (chapters || []).find((c) => c.chapter === ch);
  const topics = entry ? entry.topics : [];
  tSel.innerHTML = topics.map((t) => `<option value="${esc(t.topic)}">${esc(t.topic)} (${t.count})</option>`).join("") || `<option value="">No topics yet</option>`;
}
function sscNum(input, fallback = undefined) {
  const v = Number(input.value);
  return input.value.trim() !== "" && Number.isFinite(v) ? v : fallback;
}
async function sscStartFromBuilder(payload) {
  const btn = $("#ssc-start");
  btn.disabled = true;
  try {
    const data = await api("/ssc/attempts", { method: "POST", body: payload });
    enterSscRun(data.attempt, data.questions, data.bookmarkedIds || []);
    toast("Test started — all the best!", "ok");
  } catch (e) {
    toast(e.message, "error");
  } finally { btn.disabled = false; }
}
function sscStart() {
  const kind = $("#ssc-kind").value;
  const mode = (document.querySelector('input[name="ssc-mode"]:checked') || {}).value || "EXAM";
  const body = { testKind: kind, mode };
  if (!["INCORRECT", "BOOKMARK"].includes(kind)) body.examCode = ssc.selectedExam;
  if (kind === "MOCK") body.paperIndex = Number($("#ssc-paper-select").value) || 0;
  const subj = $("#ssc-subject").value;
  if (["SUBJECT", "CHAPTER", "TOPIC"].includes(kind)) body.subject = subj;
  if (["DIFFICULTY", "CUSTOM"].includes(kind) && subj) body.subject = subj;
  if (["CHAPTER", "TOPIC"].includes(kind)) body.chapter = $("#ssc-chapter").value;
  if (kind === "TOPIC") body.topic = $("#ssc-topic").value;
  if (kind === "DIFFICULTY") body.difficulty = $("#ssc-difficulty").value || undefined;
  if (kind === "CUSTOM") {
    body.difficulty = $("#ssc-difficulty").value || undefined;
    body.marksPerQuestion = sscNum($("#ssc-marks"));
    body.negative = sscNum($("#ssc-negative"));
  }
  if (kind === "SUBJECT" || kind === "CHAPTER" || kind === "TOPIC") {
    body.marksPerQuestion = sscNum($("#ssc-marks"));
    body.negative = sscNum($("#ssc-negative"));
  }
  body.count = sscNum($("#ssc-count"));
  body.durationMinutes = sscNum($("#ssc-duration"));
  sscStartFromBuilder(body);
}
function sscRenderStats(stats) {
  const box = $("#ssc-stats");
  const tile = (v, k) => `<div class="stat-card"><span class="stat-v">${v}</span><span class="stat-k">${k}</span></div>`;
  box.innerHTML = [
    tile(stats.submittedAttempts ?? 0, "Tests submitted"),
    tile(stats.inProgressAttempts ?? 0, "In progress"),
    tile(stats.averageAccuracy != null ? stats.averageAccuracy + "%" : "—", "Avg. accuracy"),
    tile(stats.bookmarkCount ?? 0, "Bookmarked questions"),
  ].join("");
}
function sscRenderResume(stats) {
  const box = $("#ssc-resume");
  const list = stats.inProgress || [];
  if (!list.length) { box.classList.add("hidden"); box.innerHTML = ""; return; }
  box.classList.remove("hidden");
  box.innerHTML = "";
  for (const a of list) {
    const row = el("div", { className: "spacer-row" },
      el("span", {}, el("strong", { textContent: "Resume: " + (a.title || "Untitled test") }),
        el("span", { className: "muted small", textContent: ` · ${a.examCode || ""} · ${a.totalQuestions} questions · started ${fmtDateTime(a.startedAt)}` })));
    const btn = el("button", { className: "btn btn-primary btn-small", type: "button", textContent: "Resume test" });
    btn.addEventListener("click", () => sscOpenAttempt(a.id, true));
    row.append(btn);
    box.append(row);
  }
}
function sscRenderWeak(weak) {
  const box = $("#ssc-weak");
  if (!weak.length) { box.innerHTML = `<p class="muted">No weak topics detected yet — submit a few tests and LearnHub will point you to the chapters that need revision.</p>`; return; }
  box.innerHTML = weak.map((w) => `<span class="weak-chip">${esc(w.subject)} · ${esc(w.chapter)} <strong>${esc(w.accuracy)}%</strong> accuracy over ${w.attempted} questions</span>`).join("");
}
function sscRenderHistory(attempts) {
  const box = $("#ssc-history");
  if (!attempts.length) { box.innerHTML = `<p class="muted">No tests yet. Build your first test above and it will appear here.</p>`; return; }
  box.innerHTML = "";
  for (const a of attempts.slice(0, 15)) {
    const statusPill = a.status === "SUBMITTED" ? `<span class="pill pill-ok">Submitted</span>` : `<span class="pill pill-amber">In progress</span>`;
    const scoreTxt = a.status === "SUBMITTED" ? ` · Score <strong>${a.score ?? 0}</strong>/${a.maxScore ?? 0} · Accuracy ${a.accuracy ?? 0}%` : "";
    const item = el("button", { className: "hist-item", type: "button" },
      el("span", { className: "hist-title", textContent: a.title || "Untitled test" }),
      el("span", { className: "hist-meta", textContent: `${a.examCode || ""} · ${a.testKind || ""} · ${a.mode || ""} · ${a.totalQuestions} questions${scoreTxt.replace(/<[^>]+>/g, "")} · ${fmtDateTime(a.startedAt)}` }),
      el("span", { className: "spacer" }));
    item.insertAdjacentHTML("beforeend", statusPill);
    item.addEventListener("click", () => sscOpenAttempt(a.id, a.status !== "SUBMITTED"));
    box.append(item);
  }
}
async function sscOpenAttempt(id, resume) {
  try {
    const data = await api("/ssc/attempts/" + id);
    if (data.attempt.status === "SUBMITTED") renderSscResult(data);
    else enterSscRun(data.attempt, data.questions, data.bookmarkedIds || []);
  } catch (e) { toast(e.message, "error"); }
}

/* ---------- Simulator ---------- */
function sscBackupKey(id) { return "lh_ssc_attempt_" + id; }
function sscSectionsOf() {
  const order = [], map = {};
  ssc.questions.forEach((q, i) => {
    const key = q.subject || "—";
    if (!map[key]) { map[key] = []; order.push(key); }
    map[key].push(i);
  });
  return order.map((s) => ({ subject: s, indexes: map[s] }));
}
function sscSectionalMinutes() {
  const cfg = ssc.attempt?.summary?.config || {};
  return cfg.sectionalMinutes || null;
}
function sscCurrentSection() {
  const secs = sscSectionsOf();
  return secs.findIndex((s) => s.indexes.includes(ssc.current));
}
function enterSscRun(attempt, questions, bookmarkedIds) {
  sscStopTimer();
  ssc.attempt = attempt;
  ssc.questions = questions || [];
  ssc.bookmarked = new Set((bookmarkedIds || []).map(Number));
  ssc.current = 0;
  ssc.responses = {};
  for (const [k, v] of Object.entries(attempt.responses || {})) if (v) ssc.responses[String(k)] = v;
  ssc.marked = new Set((attempt.marked || []).map(Number));
  ssc.visited = new Set((attempt.visited || []).map(Number));
  ssc.timeSpent = {};
  for (const [k, v] of Object.entries(attempt.timeSpent || {})) ssc.timeSpent[String(k)] = Number(v) || 0;
  ssc.sectionDeadlines = {};
  ssc.lockedSections = new Set();
  ssc.done = false;
  ssc.practiceTimeUpToast = false;
  ssc.deadline = new Date(attempt.startedAt).getTime() + (attempt.durationSeconds || 3600) * 1000;
  // Restore a newer local backup if present (interruption safety net).
  try {
    const raw = localStorage.getItem(sscBackupKey(attempt.id));
    if (raw) {
      const b = JSON.parse(raw);
      if (b.savedAt > new Date(attempt.updatedAt || 0).getTime()) {
        ssc.responses = b.responses || ssc.responses;
        ssc.marked = new Set(b.marked || []);
        ssc.visited = new Set(b.visited || []);
        ssc.timeSpent = b.timeSpent || ssc.timeSpent;
        ssc.sectionDeadlines = b.sectionDeadlines || {};
        ssc.lockedSections = new Set(b.lockedSections || []);
        if (Number.isInteger(b.current) && b.current >= 0 && b.current < ssc.questions.length) ssc.current = b.current;
      }
    }
  } catch (e) { /* ignore corrupt backup */ }
  $("#ssc-run-title").textContent = attempt.title || "Mock test";
  const cfg = attempt.summary?.config || {};
  $("#ssc-run-meta").textContent = `${attempt.examCode || ""} · ${attempt.testKind || ""} · ${attempt.totalQuestions} questions · +${cfg.marksPerQuestion ?? "?"} / −${cfg.negative ?? "?"}${cfg.paperName ? " · " + cfg.paperName : ""}`;
  const badge = $("#ssc-mode-badge");
  badge.textContent = attempt.mode === "PRACTICE" ? "Practice mode" : "Examination mode";
  badge.className = "pill " + (attempt.mode === "PRACTICE" ? "pill-ok" : "pill-muted");
  $("#ssc-lang-toggle").textContent = sscLangLabel(); const rt2 = $("#ssc-lang-toggle-2"); if (rt2) rt2.textContent = sscLangLabel();
  sscRenderSections();
  sscMarkVisited(ssc.current);
  sscRenderQuestion();
  sscRenderPalette();
  sscTouchQuestionTime();
  showView("ssc-run");
  ssc.timerId = setInterval(sscTick, 500);
  sscTick();
}
function sscStopTimer() { if (ssc.timerId) { clearInterval(ssc.timerId); ssc.timerId = null; } }
function sscSectionDeadline(secs, si) {
  const mins = sscSectionalMinutes();
  if (!mins) return null;
  if (!ssc.sectionDeadlines[si]) {
    ssc.sectionDeadlines[si] = Date.now() + mins * 60 * 1000;
    sscSaveLocal();
  }
  return ssc.sectionDeadlines[si];
}
function sscTick() {
  if (!ssc.attempt || ssc.done) return;
  const now = Date.now();
  const overall = Math.max(0, Math.floor((ssc.deadline - now) / 1000));
  const secs = sscSectionsOf();
  const si = sscCurrentSection();
  let shown = overall;
  let sectionLeft = null;
  if (sscSectionalMinutes() && si >= 0) {
    const dl = sscSectionDeadline(secs, si);
    sectionLeft = Math.max(0, Math.floor((dl - now) / 1000));
    shown = Math.min(overall, sectionLeft);
    if (sectionLeft <= 0 && !ssc.lockedSections.has(si)) {
      ssc.lockedSections.add(si);
      sscAccumulateTime();
      const next = secs.findIndex((s, i) => i > si && !ssc.lockedSections.has(i));
      toast(`Section “${secs[si].subject}” time is over — moving on.`, "error");
      if (next >= 0) { sscGoTo(secs[next].indexes[0]); }
      else if (ssc.attempt.mode !== "PRACTICE") { sscSubmit(true); return; }
      else toast("All section timers are over — submit when ready.", "ok");
    }
  }
  const t = $("#ssc-timer");
  t.textContent = sscFmtClock(shown);
  t.classList.toggle("low", shown <= 60);
  const answered = Object.keys(ssc.responses).filter((k) => ssc.responses[k]).length;
  $("#ssc-progress-text").textContent = `${answered} answered · ${ssc.marked.size} marked`;
  $("#ssc-side-meta").textContent = `Overall time left: ${sscFmtClock(overall)}${sectionLeft !== null ? ` · Section time left: ${sscFmtClock(sectionLeft)}` : ""}`;
  if (overall <= 0) {
    if (ssc.attempt.mode !== "PRACTICE") { sscSubmit(true); }
    else if (!ssc.practiceTimeUpToast) { ssc.practiceTimeUpToast = true; toast("Time is up — in practice mode you can keep going and submit when ready.", "ok"); }
  }
}
function sscRenderSections() {
  const box = $("#ssc-sections");
  const secs = sscSectionsOf();
  box.innerHTML = "";
  box.classList.toggle("hidden", secs.length < 2);
  secs.forEach((sec, si) => {
    const active = sec.indexes.includes(ssc.current);
    const locked = ssc.lockedSections.has(si);
    const b = el("button", { className: "ssc-section-tab" + (active ? " active" : "") + (locked ? " locked" : ""), type: "button", textContent: `${sscSubjectLabel(sec.subject)} (${sec.indexes.length})${locked ? " · locked" : ""}` });
    b.addEventListener("click", () => {
      if (locked) { toast("This section's time is over and it is locked.", "error"); return; }
      sscGoTo(sec.indexes[0]);
    });
    box.append(b);
  });
}
function sscMarkVisited(i) {
  const q = ssc.questions[i];
  if (q) ssc.visited.add(q.id);
}
function sscTouchQuestionTime() { ssc.enteredAt = Date.now(); }
function sscAccumulateTime() {
  const q = ssc.questions[ssc.current];
  if (!q || !ssc.enteredAt) return;
  const add = Math.round((Date.now() - ssc.enteredAt) / 1000);
  if (add > 0) ssc.timeSpent[String(q.id)] = (ssc.timeSpent[String(q.id)] || 0) + add;
  ssc.enteredAt = Date.now();
}
function sscRenderQuestion() {
  const q = ssc.questions[ssc.current];
  if (!q) return;
  sscMarkVisited(ssc.current);
  $("#ssc-q-count").textContent = `Question ${ssc.current + 1} of ${ssc.questions.length}`;
  $("#ssc-q-chips").innerHTML = `<span class="meta-chip">${esc(sscSubjectLabel(q.subject))}</span> <span class="meta-chip">${esc(q.chapter || "")}</span> <span class="meta-chip">${esc(q.topic || "")}</span> <span class="meta-chip">${esc(q.difficulty || "")}</span>`;
  const qt = $("#ssc-q-text");
  if (sscLangOf(q) === "BOTH" && q.promptHi && q.promptEn && q.promptHi !== q.promptEn) {
    qt.innerHTML = `<span>${esc(q.promptEn)}</span><span class="q-hi">${esc(q.promptHi)}</span>`;
  } else {
    qt.textContent = sscPromptOf(q);
  }
  const opts = $("#ssc-options");
  opts.innerHTML = "";
  const sel = ssc.responses[String(q.id)] || null;
  const optLang = sscLangOf(q);
  (q.options || []).forEach((opt, i) => {
    const letter = SSC_LETTERS[i];
    const optHi = optLang !== "EN" && Array.isArray(q.optionsHi) ? q.optionsHi[i] : null;
    const optMain = optLang === "HI" && optHi ? String(optHi) : String(opt);
    const optSpan = el("span", { textContent: optMain });
    if (optLang === "BOTH" && optHi && String(optHi) !== String(opt)) optSpan.append(el("span", { className: "opt-hi", textContent: String(optHi) }));
    const b = el("button", { className: "sim-option" + (sel === letter ? " selected" : ""), type: "button" },
      el("span", { className: "opt-letter", textContent: letter }),
      optSpan);
    b.dataset.idx = String(i);
    if (ssc.attempt.mode === "PRACTICE" && q.answer) {
      if (letter === q.answer) b.classList.add("opt-correct");
      if (sel === letter && sel !== q.answer) b.classList.add("opt-wrong");
    }
    opts.append(b);
  });
  sscRenderFeedback();
  const bm = $("#ssc-bookmark-btn");
  bm.textContent = ssc.bookmarked.has(q.id) ? "★ Bookmarked" : "☆ Bookmark";
  $("#ssc-prev").disabled = ssc.current === 0;
  $("#ssc-next").textContent = ssc.current === ssc.questions.length - 1 ? "Save · last question" : "Save & next →";
  sscRenderSections();
  sscRenderPalette();
}
function sscRenderFeedback() {
  const fb = $("#ssc-feedback");
  const q = ssc.questions[ssc.current];
  if (!q || ssc.attempt.mode !== "PRACTICE" || !q.answer) { fb.classList.add("hidden"); fb.innerHTML = ""; return; }
  const sel = ssc.responses[String(q.id)] || null;
  if (!sel) { fb.classList.add("hidden"); fb.innerHTML = ""; return; }
  const ok = sel === q.answer;
  fb.className = "ssc-feedback " + (ok ? "ok" : "bad");
  fb.innerHTML = `<strong>${ok ? "Correct!" : "Not quite."}</strong> Correct answer: <strong>${esc(q.answer)}</strong>. ${esc(sscExplOf(q))}`;
}
function sscPaletteState(q) {
  const answered = !!ssc.responses[String(q.id)];
  const marked = ssc.marked.has(q.id);
  if (marked && answered) return "pal-marked-answered";
  if (marked) return "pal-marked";
  if (answered) return "pal-answered";
  if (ssc.visited.has(q.id)) return "pal-blank";
  return "pal-unvisited";
}
function sscRenderPalette() {
  const box = $("#ssc-palette");
  if (!box) return;
  box.innerHTML = "";
  const si = sscCurrentSection();
  const secs = sscSectionsOf();
  const indexes = si >= 0 ? secs[si].indexes : ssc.questions.map((_, i) => i);
  const locked = si >= 0 && ssc.lockedSections.has(si);
  for (const gi of indexes) {
    const q = ssc.questions[gi];
    const b = el("button", { className: `pal-btn ${sscPaletteState(q)}` + (gi === ssc.current ? " current" : "") + (locked ? " locked" : ""), type: "button", textContent: String(gi + 1), title: `Question ${gi + 1} — ${q.subject || ""}` });
    b.addEventListener("click", () => { if (!locked) sscGoTo(gi); else toast("This section is locked.", "error"); });
    box.append(b);
  }
}
function sscGoTo(i) {
  if (i < 0 || i >= ssc.questions.length) return;
  const si = sscCurrentSection();
  const targetQ = ssc.questions[i];
  const targetSec = sscSectionsOf().findIndex((s) => s.indexes.includes(i));
  if (targetSec !== si && ssc.lockedSections.has(si) && sscSectionalMinutes()) { /* leaving locked handled by timer */ }
  if (ssc.lockedSections.has(targetSec) && sscSectionalMinutes()) { toast("That section is locked — its time is over.", "error"); return; }
  sscAccumulateTime();
  ssc.current = i;
  sscMarkVisited(i);
  sscRenderQuestion();
  sscTouchQuestionTime();
  sscScheduleSave();
  if (targetQ) { /* noop */ }
}
function sscSelectOption(i) {
  const q = ssc.questions[ssc.current];
  if (!q) return;
  ssc.responses[String(q.id)] = SSC_LETTERS[i];
  sscRenderQuestion();
  sscScheduleSave();
}
function sscClear() {
  const q = ssc.questions[ssc.current];
  if (!q) return;
  delete ssc.responses[String(q.id)];
  sscRenderQuestion();
  sscScheduleSave();
}
function sscMarkNext() {
  const q = ssc.questions[ssc.current];
  if (q) ssc.marked.add(q.id);
  if (ssc.current < ssc.questions.length - 1) sscGoTo(ssc.current + 1);
  else { sscRenderQuestion(); sscScheduleSave(); }
}
async function sscToggleBookmark(qid) {
  try {
    if (ssc.bookmarked.has(qid)) {
      await api("/ssc/bookmarks/" + qid, { method: "DELETE" });
      ssc.bookmarked.delete(qid);
      toast("Bookmark removed.");
    } else {
      await api("/ssc/bookmarks", { method: "POST", body: { questionId: qid } });
      ssc.bookmarked.add(qid);
      toast("Bookmarked — find it anytime under Bookmark practice.", "ok");
    }
    sscRenderQuestion();
  } catch (e) { toast(e.message, "error"); }
}
function sscSaveLocal() {
  if (!ssc.attempt) return;
  try {
    localStorage.setItem(sscBackupKey(ssc.attempt.id), JSON.stringify({
      responses: ssc.responses, marked: [...ssc.marked], visited: [...ssc.visited],
      timeSpent: ssc.timeSpent, current: ssc.current,
      sectionDeadlines: ssc.sectionDeadlines, lockedSections: [...ssc.lockedSections],
      savedAt: Date.now(),
    }));
  } catch (e) { /* storage unavailable */ }
}
function sscScheduleSave() {
  sscSaveLocal();
  clearTimeout(ssc.saveTimer);
  ssc.saveTimer = setTimeout(() => sscSaveNow(false), 700);
}
async function sscSaveNow(beacon) {
  if (!ssc.attempt || ssc.done) return true;
  sscAccumulateTime();
  const payload = {
    responses: ssc.responses, marked: [...ssc.marked], visited: [...ssc.visited], timeSpent: ssc.timeSpent,
  };
  sscSaveLocal();
  if (beacon) {
    try {
      fetch(API + "/ssc/attempts/" + ssc.attempt.id + "/progress", {
        method: "POST", keepalive: true,
        headers: { "Content-Type": "application/json", ...(state.token ? { Authorization: "Bearer " + state.token } : {}) },
        body: JSON.stringify(payload),
      });
    } catch (e) { /* best effort */ }
    return true;
  }
  try {
    const updated = await api("/ssc/attempts/" + ssc.attempt.id + "/progress", { method: "POST", body: payload });
    if (updated) ssc.attempt = { ...ssc.attempt, updatedAt: updated.updatedAt };
    return true;
  } catch (e) {
    return false;
  }
}
function sscCounts() {
  let answered = 0, markedAnswered = 0;
  for (const q of ssc.questions) {
    const has = !!ssc.responses[String(q.id)];
    if (has) answered++;
    if (has && ssc.marked.has(q.id)) markedAnswered++;
  }
  const total = ssc.questions.length;
  const markedOnly = ssc.marked.size - markedAnswered;
  const notAnswered = ssc.visited.size - answered - Math.max(0, markedOnly);
  const notVisited = total - ssc.visited.size;
  return { total, answered, markedAnswered, markedOnly: Math.max(0, markedOnly), notAnswered: Math.max(0, notAnswered), notVisited: Math.max(0, notVisited) };
}
function sscOpenConfirm() {
  sscAccumulateTime();
  const c = sscCounts();
  $("#ssc-confirm-counts").innerHTML =
    `<span>Answered</span><strong>${c.answered}</strong>` +
    `<span>Marked for review</span><strong>${c.markedOnly + c.markedAnswered}</strong>` +
    `<span>Visited, not answered</span><strong>${c.notAnswered}</strong>` +
    `<span>Not visited</span><strong>${c.notVisited}</strong>`;
  $("#ssc-confirm").classList.remove("hidden");
}
async function sscSubmit(auto = false) {
  if (!ssc.attempt || ssc.done) return;
  ssc.done = true;
  sscStopTimer();
  if (document.fullscreenElement) { try { document.exitFullscreen(); } catch (e) { /* noop */ } }
  $("#ssc-confirm").classList.add("hidden");
  sscAccumulateTime();
  try {
    const data = await api("/ssc/attempts/" + ssc.attempt.id + "/submit", {
      method: "POST",
      body: { responses: ssc.responses, marked: [...ssc.marked], visited: [...ssc.visited], timeSpent: ssc.timeSpent },
    });
    try { localStorage.removeItem(sscBackupKey(ssc.attempt.id)); } catch (e) { /* noop */ }
    ssc.lastResult = data;
    renderSscResult(data);
    toast(auto ? "Time up — your test was submitted automatically." : "Submitted! Here's your detailed review.", "ok");
  } catch (e) {
    ssc.done = false;
    if (ssc.attempt) { ssc.timerId = setInterval(sscTick, 500); }
    toast(e.message, "error");
  }
}

/* ---------- Results ---------- */
function renderSscResult(data) {
  const a = data.attempt;
  ssc.lastResult = data;
  const results = new Map((data.results || a.summary?.review || []).map((r) => [r.questionId, r]));
  const qById = new Map((data.questions || []).map((q) => [q.id, q]));
  $("#ssc-result-title").textContent = a.title || "Result";
  $("#ssc-result-sub").textContent = `${a.examCode || ""} · ${a.testKind || ""} · ${a.mode === "PRACTICE" ? "Practice mode" : "Examination mode"} · submitted ${fmtDateTime(a.submittedAt)}`;
  const max = a.maxScore ?? 0;
  const pct = max > 0 ? Math.max(0, Math.min(100, ((a.score ?? 0) / max) * 100)) : 0;
  const circ = 2 * Math.PI * 52;
  const summary = a.summary || {};
  const totalTime = Object.values(ssc.timeSpent || {}).reduce((x, y) => x + (Number(y) || 0), 0);
  const tile = (v, k) => `<div class="ssc-stat"><div class="v">${v}</div><div class="k">${k}</div></div>`;
  let html = `<div class="ssc-result-grid">
    <div class="ssc-ring-wrap">
      <svg viewBox="0 0 120 120" width="150" height="150" role="img" aria-label="Score ${pct.toFixed(1)} percent">
        <circle cx="60" cy="60" r="52" fill="none" stroke="var(--surface-2)" stroke-width="11"></circle>
        <circle cx="60" cy="60" r="52" fill="none" stroke="var(--accent)" stroke-width="11" stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${(circ * (1 - pct / 100)).toFixed(1)}" transform="rotate(-90 60 60)"></circle>
        <text x="60" y="58" text-anchor="middle" font-size="24" font-weight="700" fill="var(--ink)">${Math.round(pct)}%</text>
        <text x="60" y="78" text-anchor="middle" font-size="10.5" fill="var(--muted)">of max score</text>
      </svg>
      <p class="muted small">Score is shown only against your paper's maximum — no ranks or percentiles are fabricated; comparisons appear only when real cohort data exists.</p>
      <p><strong>${a.score ?? 0}</strong> / ${max} marks</p>
    </div>
    <div>
      <div class="ssc-stats-grid">
        ${tile(`${a.score ?? 0} / ${max}`, "Score")}
        ${tile((a.accuracy ?? 0) + "%", "Accuracy")}
        ${tile(a.correctCount ?? 0, "Correct")}
        ${tile(a.incorrectCount ?? 0, "Incorrect")}
        ${tile(a.skippedCount ?? 0, "Skipped")}
        ${tile("−" + (a.negativeMarks ?? 0), "Negative marks")}
        ${tile(sscFmtDur(a.timeUsedSeconds ?? totalTime), "Time spent")}
        ${tile(a.totalQuestions ?? 0, "Questions")}
      </div>
      <h2 class="ssc-h2">Subject breakdown</h2>
      ${sscBreakdownHtml(summary.bySubject || {})}
      <h2 class="ssc-h2">Revision recommendations</h2>
      ${sscRecommendationsHtml(summary, a)}
    </div>
  </div>`;
  $("#ssc-result-body").innerHTML = html;
  // Review list
  const list = $("#ssc-review-list");
  list.innerHTML = "";
  const order = a.questionIds && a.questionIds.length ? a.questionIds : [...qById.keys()];
  const bookmarked = new Set((data.bookmarkedIds || ssc.bookmarked || []).map(Number));
  for (const qid of order) {
    const q = qById.get(qid);
    const r = results.get(qid);
    if (!q || !r) continue;
    const verdict = r.selected == null ? "Skipped" : r.correct ? "Correct" : "Incorrect";
    const cls = r.selected == null ? "skipped" : r.correct ? "right" : "wrong";
    const item = el("div", { className: "review-item " + cls });
    item.innerHTML = `
      <div class="sim-qmeta"><span>${esc(sscSubjectLabel(q.subject))} · ${esc(q.chapter || "")} · ${esc(q.topic || "")}</span><span class="pill ${cls === "right" ? "pill-ok" : cls === "wrong" ? "pill-bad" : "pill-amber"}">${verdict}</span></div>
      <p class="qtext">${esc(sscPromptOf(q))}${sscLangOf(q) === "BOTH" && q.promptHi && q.promptHi !== q.promptEn ? `<span class="q-hi">${esc(q.promptHi)}</span>` : ""}</p>
      <p class="small">Your answer: <strong>${r.selected ? esc(r.selected) : "— skipped —"}</strong> · Correct answer: <strong>${esc(r.answer)}</strong> · Time on question: ${sscFmtDur(r.timeSpent || 0)}</p>
      <p class="small muted">Options: ${esc((q.options || []).map((o, i) => `${SSC_LETTERS[i]}. ${o}`).join(" · "))}${sscLangOf(q) !== "EN" && Array.isArray(q.optionsHi) ? `<br>${esc(q.optionsHi.map((o, i) => `${SSC_LETTERS[i]}. ${o}`).join(" · "))}` : ""}</p>
      ${q.explanationEn ? `<div class="expl"><strong>Solution:</strong> ${esc(sscExplOf(q))}</div>` : ""}
      ${q.sourceType ? `<p class="small muted">Source: ${esc(q.sourceType)}${q.sourceRef ? " · " + esc(q.sourceRef) : ""}${q.licence ? " · Licence: " + esc(q.licence) : ""}</p>` : ""}`;
    const bmBtn = el("button", { className: "btn btn-ghost btn-small", type: "button", textContent: bookmarked.has(qid) ? "★ Bookmarked" : "☆ Bookmark" });
    bmBtn.addEventListener("click", async () => {
      try {
        if (bookmarked.has(qid)) { await api("/ssc/bookmarks/" + qid, { method: "DELETE" }); bookmarked.delete(qid); }
        else { await api("/ssc/bookmarks", { method: "POST", body: { questionId: qid } }); bookmarked.add(qid); }
        bmBtn.textContent = bookmarked.has(qid) ? "★ Bookmarked" : "☆ Bookmark";
      } catch (e) { toast(e.message, "error"); }
    });
    item.append(bmBtn);
    list.append(item);
  }
  showView("ssc-result");
}
function sscBreakdownHtml(bySubject) {
  const entries = Object.entries(bySubject || {});
  if (!entries.length) return `<p class="muted">No subject data recorded for this test.</p>`;
  return entries.map(([subj, s]) => {
    const acc = s.attempted ? Math.round((s.correct * 100) / s.attempted) : 0;
    const weak = s.attempted >= 3 && acc < 60;
    return `<div class="bar-row">
      <div class="bar-label"><span>${esc(sscSubjectLabel(subj))}</span><span>${s.correct} correct · ${s.incorrect} wrong · ${s.skipped} skipped · <strong>${acc}%</strong></span></div>
      <div class="bar-track"><div class="bar-fill${weak ? " weak" : ""}" style="width:${acc}%"></div></div>
    </div>`;
  }).join("");
}
function sscRecommendationsHtml(summary, a) {
  const byChapter = Object.entries(summary.byChapter || {})
    .map(([k, v]) => ({ key: k, ...v }))
    .filter((c) => c.attempted >= 3)
    .map((c) => ({ ...c, acc: Math.round((c.correct * 100) / Math.max(1, c.attempted)) }))
    .sort((x, y) => x.acc - y.acc);
  const weak = byChapter.filter((c) => c.acc < 60).slice(0, 5);
  const strong = byChapter.filter((c) => c.acc >= 80).slice(0, 3);
  let html = "";
  if (weak.length) {
    html += `<p>Revise these first — your accuracy here is below 60%:</p>` + weak.map((c) => `<span class="weak-chip">${esc(c.key)} <strong>${c.acc}%</strong></span>`).join("");
    html += `<p class="small muted">Tip: open these chapters from the test builder (Chapter test) in Practice mode to read the solution after every question.</p>`;
  } else {
    html += `<p class="muted">No chapter is below 60% accuracy yet (among chapters with at least 3 attempts).`;
    if ((a.incorrectCount || 0) > 0) html += ` Re-attempt the ${a.incorrectCount} incorrect question(s) below to lock the concepts in.</p>`;
    else html += ` Clean sheet — increase difficulty or try a full-length mock!</p>`;
  }
  if (strong.length) html += `<p class="small">Strongest areas: ` + strong.map((c) => `${esc(c.key)} (${c.acc}%)`).join(" · ") + `</p>`;
  if ((a.skippedCount || 0) >= Math.max(3, (a.totalQuestions || 0) / 4)) html += `<p class="small muted">You skipped many questions — in the real CBT, use Mark for Review to flag and return rather than leaving questions unseen.</p>`;
  return html;
}

/* ---------- Admin import ---------- */
function sscLoadAdminCounts() {
  api("/ssc/admin/stats").then((st) => {
    const box = $("#ssc-admin-counts");
    const bySubj = Object.entries(st.bySubject || {}).map(([k, v]) => `${esc(sscSubjectLabel(k))}: ${v}`).join(" · ");
    box.innerHTML = `<p class="small"><strong>Question bank:</strong> ${st.totalQuestions} questions (${esc(bySubj || "none")}). <strong>SSC attempts:</strong> ${st.totalAttempts} (${st.submittedAttempts} submitted).</p>`;
  }).catch(() => { /* best effort */ });
}
async function sscDoImport() {
  const text = $("#ssc-import-text").value.trim();
  const out = $("#ssc-import-result");
  if (!text) { toast("Paste JSON or choose a .json file first.", "error"); return; }
  let parsed;
  try { parsed = JSON.parse(text); } catch (e) { toast("That is not valid JSON.", "error"); return; }
  const questions = Array.isArray(parsed) ? parsed : parsed.questions;
  if (!Array.isArray(questions) || !questions.length) { toast("Expected a JSON array of questions (or {\"questions\": [...]}).", "error"); return; }
  out.textContent = "Importing…";
  try {
    const res = await api("/ssc/admin/questions/import", { method: "POST", body: { questions } });
    const errs = (res.errors || []).slice(0, 5).map((e) => `#${e.index}: ${e.message}`).join("; ");
    out.textContent = `Imported ${res.inserted} new question(s); skipped ${res.skipped} (duplicates/invalid).${errs ? " First problems: " + errs : ""}`;
    toast(`Imported ${res.inserted} questions.`, "ok");
    ssc.chaptersCache = {};
    sscLoadAdminCounts();
  } catch (e) { out.textContent = ""; toast(e.message, "error"); }
}

/* ---------- Bindings ---------- */
function sscBind() {
  const on = (sel, ev, fn) => { const n = $(sel); if (n) n.addEventListener(ev, fn); };
  on("#ssc-kind", "change", sscBuilderSync);
  on("#ssc-exam-select", "change", (e) => { ssc.selectedExam = e.target.value; sscRenderExamCards(); sscBuilderSync(); });
  on("#ssc-paper-select", "change", sscBuilderSync);
  on("#ssc-subject", "change", () => { const kind = $("#ssc-kind").value; if (["CHAPTER", "TOPIC"].includes(kind)) sscLoadChapters(kind); });
  on("#ssc-chapter", "change", () => {
    const kind = $("#ssc-kind").value;
    if (kind === "TOPIC") sscLoadChapters(kind);
  });
  on("#ssc-start", "click", sscStart);
  on("#ssc-options", "click", (e) => {
    const b = e.target.closest("[data-idx]");
    if (!b) return;
    sscSelectOption(Number(b.dataset.idx));
  });
  on("#ssc-prev", "click", () => sscGoTo(Math.max(0, ssc.current - 1)));
  on("#ssc-next", "click", () => {
    if (ssc.current < ssc.questions.length - 1) sscGoTo(ssc.current + 1);
    else { sscAccumulateTime(); sscScheduleSave(); toast("That was the last question — submit when ready.", "ok"); }
  });
  on("#ssc-clear", "click", sscClear);
  on("#ssc-mark", "click", sscMarkNext);
  on("#ssc-bookmark-btn", "click", () => { const q = ssc.questions[ssc.current]; if (q) sscToggleBookmark(q.id); });
  const sscCycleLang = () => {
    ssc.lang = ssc.lang === "EN" ? "HI" : ssc.lang === "HI" ? "BOTH" : "EN";
    try { localStorage.setItem("lh_ssc_lang", ssc.lang); } catch (err) { /* noop */ }
    document.querySelectorAll("#ssc-lang-toggle, #ssc-lang-toggle-2").forEach((b) => { b.textContent = sscLangLabel(); });
    if (ssc.attempt && !ssc.done && !document.getElementById("view-ssc-run")?.classList.contains("hidden")) sscRenderQuestion();
    else if (ssc.lastResult) renderSscResult(ssc.lastResult);
  };
  on("#ssc-lang-toggle", "click", sscCycleLang);
  on("#ssc-lang-toggle-2", "click", sscCycleLang);
  on("#ssc-fs-btn", "click", () => {
    try {
      if (document.fullscreenElement) { document.exitFullscreen(); }
      else { const v = document.getElementById("view-ssc-run"); if (v && v.requestFullscreen) v.requestFullscreen(); }
    } catch (err) { /* fullscreen unsupported */ }
  });
  on("#ssc-help-btn", "click", () => { const p = $("#ssc-help-panel"); if (p) p.classList.toggle("hidden"); });
  on("#ssc-quit", "click", async () => {
    await sscSaveNow(false);
    sscStopTimer();
    ssc.attempt = null;
    toast("Progress saved — resume anytime from the SSC Centre.", "ok");
    navigate("ssc");
  });
  on("#ssc-submit-open", "click", sscOpenConfirm);
  on("#ssc-confirm-cancel", "click", () => $("#ssc-confirm").classList.add("hidden"));
  on("#ssc-confirm-submit", "click", () => sscSubmit(false));
  on("#ssc-reattempt-wrong", "click", async () => {
    const a = ssc.lastResult?.attempt;
    if (!a) return;
    try {
      const data = await api("/ssc/attempts", { method: "POST", body: { testKind: "INCORRECT", examCode: a.examCode, mode: a.mode || "PRACTICE" } });
      enterSscRun(data.attempt, data.questions, data.bookmarkedIds || []);
    } catch (e) { toast(e.message, "error"); }
  });
  on("#ssc-result-back", "click", () => navigate("ssc"));
  on("#ssc-import-btn", "click", sscDoImport);
  on("#ssc-import-file", "change", (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => { $("#ssc-import-text").value = String(reader.result || ""); };
    reader.readAsText(f);
  });
  window.addEventListener("beforeunload", () => {
    if (ssc.attempt && !ssc.done) { sscSaveLocal(); sscSaveNow(true); }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && ssc.attempt && !ssc.done) sscSaveNow(true);
  });
}
sscBind();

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
