/* LearnHub SPA — vanilla JS, fetch + Bearer token */
function resolveApiBase() {
  // Default: same-origin "/api" (works when Spring Boot serves this page on :8080).
  // Overrides, in priority order: ?api=<backend-url> query param (saved to
  // localStorage), localStorage "lh_api_base", window.LH_API_BASE.
  // On *.vercel.app the default backend is the Supabase Edge Functions API
  // (supabase/functions/api), so login works from the deployed site itself.
  // Anywhere else, point this at a separately hosted API, e.g.
  // https://your-backend.example.com  (a trailing /api is stripped).
  let base = "";
  try {
    const q = new URLSearchParams(location.search).get("api");
    if (q) localStorage.setItem("lh_api_base", q);
    base = localStorage.getItem("lh_api_base") || "";
  } catch (e) { /* localStorage unavailable - fall through to defaults */ }
  if (!base && window.LH_API_BASE) base = window.LH_API_BASE;
  if (!base) {
    if (location.hostname.endsWith(".vercel.app")) base = "https://kcwpjnkthebaejuwxwge.supabase.co/functions/v1";
    const isLocal = location.hostname === "localhost" || location.hostname === "127.0.0.1";
    // Separate static dev server (e.g. Live Server :5500) -> Spring Boot on :8080.
    if (isLocal && location.port && location.port !== "8080") base = "http://localhost:8080";
  }
  base = String(base || "").replace(/\/+$/, "");
  if (base.endsWith("/api")) base = base.slice(0, -4);
  return base + "/api";
}
let API = resolveApiBase();
const TOKEN_KEY = "lh_token";
const state = { token: localStorage.getItem(TOKEN_KEY), me: null };

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  Object.assign(n, props);
  (kids || []).forEach(k => n.append(k));
  return n;
};

async function api(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (state.token) headers["Authorization"] = "Bearer " + state.token;
  let res;
  try {
    res = await fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    throw new Error("Cannot reach the backend at " + API + " - is the backend running? Check the 'Backend API URL' below or run the backend (mvn spring-boot:run / Supabase Edge Function 'api').");
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 404) throw new Error("HTTP 404 - no backend at " + API + path + ". Set a reachable 'Backend API URL' below (default on vercel.app: the Supabase Edge Functions API).");
    throw new Error(data.message || data.error || ("HTTP " + res.status));
  }
  return data;
}

function toast(msg, type = "") {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "toast " + type;
  setTimeout(() => t.classList.add("hidden"), 3200);
}

function show(view) {
  document.querySelectorAll(".view").forEach(v => v.classList.add("hidden"));
  $("#view-" + view).classList.remove("hidden");
  document.querySelectorAll("#nav a").forEach(a => a.classList.toggle("active", a.dataset.view === view));
}

/* ---------------- AUTH ---------------- */
async function refreshMe() {
  if (!state.token) return false;
  try {
    state.me = await api("/auth/me");
    const authStatus = $("#auth-status");
    authStatus.textContent = `👤 ${state.me.fullName} (${state.me.role.replace("ROLE_", "")}) · `;
    authStatus.append(el("a", { href: "#", id: "logout", style: "color:var(--accent)", textContent: "Logout" }));
    const isAdminUser = state.me.role === "ROLE_ADMIN";
    $("#nav-admin").style.display = isAdminUser ? "" : "none";
    $("#nav-learn").style.display = isAdminUser ? "none" : "";
    $("#nav-quiz").style.display = isAdminUser ? "none" : "";
    $("#view-auth").classList.add("hidden");
    renderCourses();
    return true;
  } catch {
    logout();
    return false;
  }
}
function logout() {
  state.token = null; state.me = null; localStorage.removeItem(TOKEN_KEY);
  $("#auth-status").textContent = ""; $("#nav-admin").style.display = "none";
  $("#nav-learn").style.display = "";
  $("#nav-quiz").style.display = "";
  show("auth"); $("#view-auth").classList.remove("hidden");
}

$("#form-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const r = await api("/auth/login", { method: "POST", body: {
      email: $("#login-email").value, password: $("#login-password").value } });
    state.token = r.token; localStorage.setItem(TOKEN_KEY, r.token);
    toast("Logged in", "ok");
    if (await refreshMe()) show("courses");
  } catch (err) { toast(err.message, "error"); }
});

$("#form-register").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const r = await api("/auth/register", { method: "POST", body: {
      fullName: $("#reg-name").value, email: $("#reg-email").value, password: $("#reg-password").value } });
    state.token = r.token; localStorage.setItem(TOKEN_KEY, r.token);
    toast("Account created", "ok");
    if (await refreshMe()) show("courses");
  } catch (err) { toast(err.message, "error"); }
});

/* backend API URL override (for frontend-only hosting such as Vercel) */
const apiInput = $("#api-base");
if (apiInput && $("#api-save")) {
  apiInput.value = localStorage.getItem("lh_api_base") || "";
  $("#api-save").addEventListener("click", () => {
    const v = apiInput.value.trim();
    if (v) localStorage.setItem("lh_api_base", v); else localStorage.removeItem("lh_api_base");
    API = resolveApiBase();
    toast("Backend API URL saved: " + API, "ok");
  });
}

/* tab switching */
document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach(x => x.classList.remove("active"));
  t.classList.add("active");
  const isLogin = t.dataset.tab === "login";
  $("#form-login").classList.toggle("hidden", !isLogin);
  $("#form-register").classList.toggle("hidden", isLogin);
}));

/* ---------------- NAV ---------------- */
document.querySelectorAll("#nav a").forEach(a => a.addEventListener("click", (e) => {
  e.preventDefault();
  const v = a.dataset.view;
  if (!state.token && v !== "auth") { toast("Please login first", "error"); show("auth"); return; }
  if (v === "admin" && state.me?.role !== "ROLE_ADMIN") { toast("Admin only", "error"); return; }
  show(v);
  if (v === "courses") renderCourses();
  if (v === "learn") renderLearn();
  if (v === "quiz") renderQuizCourses();
  if (v === "admin") renderAdmin();
}));
document.addEventListener("click", (e) => { if (e.target.id === "logout") { e.preventDefault(); logout(); } });

/* ---------------- COURSES ---------------- */
async function renderCourses() {
  const grid = $("#courses-grid"); grid.innerHTML = "<p class='muted'>Loading…</p>";
  let courses;
  try { courses = await api("/courses"); } catch (e) { grid.innerHTML = ""; grid.append(el("p", { className: "muted", textContent: "Could not load courses: " + e.message })); toast(e.message, "error"); return; }
  if (!Array.isArray(courses) || !courses.length) { grid.innerHTML = "<p class='muted'>No courses available yet.</p>"; return; }
  grid.innerHTML = "";
  courses.forEach(c => {
    const card = el("div", { className: "card course" },
      el("span", { className: "badge " + (c.category === "DSA" ? "dsa" : ""), textContent: c.category }),
      el("h3", { textContent: c.title }),
      el("p", { className: "muted", textContent: (c.description || "").slice(0, 90) }),
      el("p", { innerHTML: `<span class="price">₹${Number(c.price).toLocaleString("en-IN")}</span> · ${c.lessonCount} lessons` })
    );
    if (state.me?.role === "ROLE_STUDENT") {
      const btn = el("button", { className: "btn primary small", textContent: "Enroll" });
      btn.onclick = async () => {
        try { await api("/enrollments", { method: "POST", body: { courseId: c.id } });
          toast("Enrolled in " + c.title, "ok"); } catch (e2) { toast(e2.message, "error"); }
      };
      card.append(btn);
    }
    grid.append(card);
  });
}

/* ---------------- LEARN ---------------- */
async function renderLearn() {
  const list = $("#learn-list"); list.innerHTML = "<p class='muted'>Loading…</p>";
  let enrollments;
  try { enrollments = await api("/enrollments/me"); if (!Array.isArray(enrollments)) throw new Error("Unexpected response from server"); } catch (e) { list.innerHTML = ""; list.append(el("p", { className: "muted", textContent: "Could not load your learning: " + e.message })); toast(e.message, "error"); return; }
  list.innerHTML = "";
  if (!enrollments.length) { list.innerHTML = "<p class='muted'>You are not enrolled in any course yet.</p>"; return; }
  for (const en of enrollments) {
    const card = el("div", { className: "card enroll" },
      el("h3", { textContent: en.courseTitle }),
      el("p", { className: "muted", textContent: `${en.status} · ${en.completedLessons}/${en.totalLessons} lessons` }),
      (() => { const p = el("div", { className: "progress" }); p.append(el("span", { style: `width:${en.progressPercent}%` })); return p; })()
    );
    const btn = el("button", { className: "btn small", textContent: "View lessons" });
    btn.onclick = () => loadLessons(en);
    card.append(btn);
    list.append(card);
  }
}

async function loadLessons(en) {
  const [lessons, progress] = await Promise.all([
    api(`/courses/${en.courseId}/lessons`),
    api(`/enrollments/${en.id}/progress`)
  ]);
  const done = new Map(progress.map(p => [p.lessonId, p.status]));
  const wrap = el("div", { className: "card enroll", style: "margin-top:14px" },
    el("h3", { textContent: "Lessons — " + en.courseTitle }));
  lessons.forEach(l => {
    const status = done.get(l.id) || "NOT_STARTED";
    const row = el("div", { className: "lesson" },
      el("span", { className: "title", textContent: `${l.position}. ${l.title}` }));
    const done2 = el("button", { className: "btn small", textContent: status === "COMPLETED" ? "✓ Done" : "Mark done" });
    done2.onclick = async () => {
      try {
        await api(`/enrollments/${en.id}/progress?lessonId=${l.id}`, {
          method: "POST", body: { status: "COMPLETED", progressPercent: 100 } });
        toast("Progress saved", "ok"); renderLearn();
      } catch (e2) { toast(e2.message, "error"); }
    };
    row.append(done2); wrap.append(row);
  });
  $("#learn-list").append(wrap);
}

/* ---------------- QUIZ ---------------- */
async function renderQuizCourses() {
  const grid = $("#quiz-courses"); grid.innerHTML = "<p class='muted'>Loading…</p>";
  $("#quiz-panel").innerHTML = "";
  let enrollments;
  try { enrollments = await api("/enrollments/me"); if (!Array.isArray(enrollments)) throw new Error("Unexpected response from server"); } catch (e) { grid.innerHTML = ""; grid.append(el("p", { className: "muted", textContent: "Could not load quizzes: " + e.message })); toast(e.message, "error"); return; }
  grid.innerHTML = "";
  enrollments.forEach(en => {
    const card = el("div", { className: "card course" },
      el("h3", { textContent: en.courseTitle }),
      el("p", { className: "muted", textContent: "Attempt the course quiz" }));
    const btn = el("button", { className: "btn primary small", textContent: "Open quiz" });
    btn.onclick = () => loadQuiz(en);
    card.append(btn); grid.append(card);
  });
}

async function loadQuiz(en) {
  const panel = $("#quiz-panel"); panel.innerHTML = "<p class='muted'>Loading quiz…</p>";
  let quiz;
  try { quiz = await api(`/quizzes/course/${en.courseId}`); }
  catch (e) { panel.innerHTML = `<p class='muted'>${e.message}</p>`; return; }

  panel.innerHTML = "";
  panel.append(el("h3", { textContent: quiz.title }));
  const startBtn = el("button", { className: "btn primary", textContent: "Start attempt" });
  panel.append(startBtn);
  const form = el("div", { style: "margin-top:14px" });
  panel.append(form);

  startBtn.onclick = async () => {
    try {
      const attempt = await api(`/quizzes/${quiz.id}/attempts?enrollmentId=${en.id}`, { method: "POST" });
      form.innerHTML = "";
      quiz.questions.forEach((q, i) => {
        const qBlock = el("div", { className: "card", style: "margin:10px 0;padding:14px" },
          el("p", { innerHTML: `<strong>${i + 1}.</strong> ${q.prompt}` }));
        ["A", "B", "C", "D"].forEach(opt => {
          const label = el("label", { className: "option" });
          const input = el("input", { type: "radio", name: "q" + q.id, value: opt, style: "width:auto;margin-right:8px" });
          label.append(input, document.createTextNode(` (${opt}) ${q["option" + opt]}`));
          qBlock.append(label);
        });
        form.append(qBlock);
      });
      const submit = el("button", { className: "btn primary", textContent: "Submit answers" });
      submit.onclick = async () => {
        const answers = quiz.questions.map(q => {
          const sel = form.querySelector(`input[name="q${q.id}"]:checked`);
          return { questionId: q.id, selectedOption: sel ? sel.value : null };
        });
        try {
          const res = await api(`/quizzes/${quiz.id}/attempts/submit`, { method: "POST", body: { attemptId: attempt.id, answers } });
          showResult(res);
        } catch (e2) { toast(e2.message, "error"); }
      };
      form.append(submit);
      startBtn.disabled = true;
    } catch (e2) { toast(e2.message, "error"); }
  };

  function showResult(res) {
    form.innerHTML = "";
    const pass = res.passed
      ? el("p", { className: "result-pass", textContent: `✓ PASSED — ${res.percentage}%` })
      : el("p", { className: "result-fail", textContent: `✗ FAILED — ${res.percentage}% (need ${quiz.passingScore}%)` });
    panel.append(pass);
    res.results.forEach((r, i) => {
      panel.append(el("p", { className: "muted", innerHTML: `Q${i + 1}: you chose <b>${r.selectedOption || "—"}</b> — ${r.correct ? "✔ correct" : "✘ wrong (ans: " + r.correctOption + ")"}` }));
    });
  }
}

/* ---------------- ADMIN ---------------- */
function fmtDate(v) { return v ? new Date(v).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "-"; }
function fmtDateTime(v) { return v ? new Date(v).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "-"; }
function adminTable(headers, rowsData) {
  const table = el("table", { className: "admin-table" });
  const head = el("tr");
  headers.forEach((h) => head.append(el("th", { textContent: h })));
  table.append(el("thead", {}, head));
  const body = el("tbody");
  rowsData.forEach((row) => {
    const tr = el("tr");
    row.forEach((cell) => tr.append(el("td", { textContent: cell === null || cell === undefined || cell === "" ? "-" : String(cell) })));
    body.append(tr);
  });
  table.append(body);
  const wrap = el("div", { className: "admin-table-wrap" });
  wrap.append(table);
  return wrap;
}
async function loadAdminStudentDetail(userId, detailBox) {
  detailBox.innerHTML = "<p class='muted'>Loading student details…</p>";
  let d;
  try { d = await api(`/admin/students/${userId}`); } catch (e) { detailBox.innerHTML = ""; detailBox.append(el("p", { className: "muted", textContent: "Could not load student: " + e.message })); toast(e.message, "error"); return; }
  detailBox.innerHTML = "";
  detailBox.append(el("h2", { textContent: `${d.fullName} - ${d.email}` }));
  detailBox.append(el("p", { className: "muted", textContent: `Joined ${fmtDate(d.createdAt)} · ${d.role}` }));
  if (!d.enrollments.length) detailBox.append(el("p", { className: "muted", textContent: "Not enrolled in any course yet." }));
  d.enrollments.forEach((en) => {
    detailBox.append(el("h3", { textContent: `${en.courseTitle || "Course"} - ${en.status} · ${en.completedLessons}/${en.totalLessons} lessons · ${en.progressPercent}%` }));
    const bar = el("div", { className: "progress" });
    bar.append(el("span", { style: `width:${en.progressPercent || 0}%` }));
    detailBox.append(bar);
    detailBox.append(adminTable(
      ["#", "Lesson", "Read status", "Progress", "Last accessed", "Completed"],
      (en.lessons || []).map((l) => [l.position, l.lessonTitle, l.status, l.progressPercent + "%", fmtDateTime(l.lastAccessedAt), fmtDateTime(l.completedAt)])));
  });
  detailBox.append(el("h2", { textContent: "Quiz attempts" }));
  if (!d.quizAttempts.length) detailBox.append(el("p", { className: "muted", textContent: "No quiz attempts yet." }));
  else detailBox.append(adminTable(
    ["Quiz", "Course", "Score", "%", "Result", "Started", "Submitted"],
    d.quizAttempts.map((a) => [a.quizTitle || ("Quiz " + a.quizId), a.courseTitle || "-", `${a.score}/${a.totalPoints}`, a.percentage + "%", a.status === "GRADED" ? (a.passed ? "Passed" : "Failed") : a.status, fmtDateTime(a.startedAt), fmtDateTime(a.submittedAt)])));
  detailBox.scrollIntoView({ behavior: "smooth" });
}
async function renderAdmin() {
  const grid = $("#admin-stats"); grid.innerHTML = "<p class='muted'>Loading…</p>";
  const studentsBox = $("#admin-students");
  const detailBox = $("#admin-student-detail");
  detailBox.innerHTML = "";
  try {
    const stats = await api("/admin/stats");
    grid.innerHTML = "";
    Object.entries(stats).forEach(([k, v]) => {
      grid.append(el("div", { className: "card" },
        el("div", { className: "num", textContent: v }),
        el("div", { className: "label", textContent: k.replace(/([A-Z])/g, " $1") })));
    });
  } catch (e) { grid.innerHTML = ""; grid.append(el("p", { className: "muted", textContent: "Could not load statistics: " + e.message })); toast(e.message, "error"); }
  studentsBox.innerHTML = "<p class='muted'>Loading students…</p>";
  let students;
  try { students = await api("/admin/students"); if (!Array.isArray(students)) throw new Error("Unexpected response from server"); } catch (e) { studentsBox.innerHTML = ""; studentsBox.append(el("p", { className: "muted", textContent: "Could not load students: " + e.message })); toast(e.message, "error"); return; }
  studentsBox.innerHTML = "";
  if (!students.length) { studentsBox.append(el("p", { className: "muted", textContent: "No students registered yet." })); return; }
  students.forEach((s) => {
    const card = el("div", { className: "card" },
      el("h3", { textContent: s.fullName }),
      el("p", { className: "muted", textContent: `${s.email} · Joined ${fmtDate(s.createdAt)}` }),
      el("p", { textContent: `${s.enrollmentCount} course(s) · Overall progress ${s.overallProgressPercent}% · Last active ${fmtDateTime(s.lastActiveAt)}` }));
    const bar = el("div", { className: "progress" });
    bar.append(el("span", { style: `width:${s.overallProgressPercent || 0}%` }));
    card.append(bar);
    (s.enrollments || []).forEach((en) => {
      card.append(el("p", { className: "muted", textContent: `• ${en.courseTitle || "Course"} - ${en.completedLessons}/${en.totalLessons} lessons (${en.progressPercent}%) · ${en.status}` }));
    });
    if (!(s.enrollments || []).length) card.append(el("p", { className: "muted", textContent: "Not enrolled in any course yet." }));
    const btn = el("button", { className: "btn primary small", textContent: "View full details" });
    btn.style.marginTop = "10px";
    btn.onclick = () => loadAdminStudentDetail(s.userId, detailBox);
    card.append(btn);
    studentsBox.append(card);
  });
}

/* ---------------- BOOT ---------------- */
(async () => {
  if (state.token) { await refreshMe(); if (state.me) show("courses"); else show("auth"); }
  else show("auth");
})();
