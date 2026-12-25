// LearnHub API — Supabase Edge Function (Deno).
// Drop-in equivalent of the Spring Boot REST API for frontend-only hosting
// (Vercel cannot run Java). Same routes, DTO shapes, JWT claims
// (sub = email, userId, role; 24h expiry) and role rules as the Java backend.
// BCrypt password verification/hashing is done in Postgres via pgcrypto
// (see supabase/learnhub_auth_functions.sql). Data access uses the
// service-role key, which is only available inside Edge Functions.
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, apikey, x-client-info",
  "Access-Control-Max-Age": "86400",
};
const REASONS = { 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 409: "Conflict", 500: "Internal Server Error" };

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}
function errorBody(status, message, details = null) {
  return json({ status, error: REASONS[status] || "Error", message, timestamp: new Date().toISOString(), details }, status);
}
const isBlank = (v) => v === undefined || v === null || String(v).trim() === "";
const toId = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };

// ---------- JWT (HS256 via Web Crypto, key derived from the service-role key) ----------
let signingKeyPromise = null;
function getSigningKey() {
  if (!signingKeyPromise) {
    signingKeyPromise = (async () => {
      if (!SERVICE_KEY) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");
      const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("learnhub-jwt-hs256-v1:" + SERVICE_KEY));
      return crypto.subtle.importKey("raw", hash, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
    })();
  }
  return signingKeyPromise;
}
const b64urlEncode = (bytes) => {
  let bin = ""; bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
};
function b64urlDecode(s) {
  const padded = s.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(padded);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
async function signJwt(user) {
  const enc = new TextEncoder();
  const now = Math.floor(Date.now() / 1000);
  const input = b64urlEncode(enc.encode(JSON.stringify({ alg: "HS256", typ: "JWT" }))) + "." +
    b64urlEncode(enc.encode(JSON.stringify({ sub: user.email, userId: user.id, role: user.role, iat: now, exp: now + 86400 })));
  const sig = await crypto.subtle.sign("HMAC", await getSigningKey(), enc.encode(input));
  return input + "." + b64urlEncode(new Uint8Array(sig));
}
async function verifyJwt(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await getSigningKey(), b64urlDecode(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1])));
    if (!payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}
async function requireAuth(req) {
  const header = req.headers.get("Authorization") || "";
  const payload = header.startsWith("Bearer ") ? await verifyJwt(header.slice(7)) : null;
  if (!payload || !toId(payload.userId)) throw new ApiError(401, "Authentication required");
  return { userId: toId(payload.userId), email: payload.sub, role: payload.role };
}
function requireRole(user, role) {
  if (user.role !== role) throw new ApiError(403, "You are not allowed to perform this action");
}

// ---------- Supabase REST (service role) ----------
async function db(path, { method = "GET", body, prefer } = {}) {
  const headers = { apikey: SERVICE_KEY, Authorization: "Bearer " + SERVICE_KEY };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers["Prefer"] = prefer;
  const res = await fetch(SUPABASE_URL + "/rest/v1/" + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  return { ok: res.ok, status: res.status, data, headers: res.headers };
}
async function rpc(name, args) {
  const r = await db("rpc/" + name, { method: "POST", body: args });
  if (!r.ok) throw new ApiError(500, "Database RPC failed: " + name);
  return Array.isArray(r.data) ? r.data : [];
}
async function rows(path) {
  const r = await db(path);
  if (!r.ok) throw new ApiError(500, "Database query failed: " + path.split("?")[0]);
  return Array.isArray(r.data) ? r.data : [];
}
async function one(path) { const r = await rows(path); return r.length ? r[0] : null; }
async function countRows(path) {
  const r = await db(path, { prefer: "count=exact" });
  const range = r.headers.get("content-range") || "";
  const m = range.match(/\/(\d+)$/);
  return m ? Number(m[1]) : (Array.isArray(r.data) ? r.data.length : 0);
}
const eq = (col, v) => col + "=eq." + encodeURIComponent(v);

// ---------- DTO mappers (match Java response records) ----------
const userJson = (u) => ({ id: u.id, email: u.email, fullName: u.full_name, role: u.role, createdAt: u.created_at });
const courseJson = (c, lessonCount = 0) => ({ id: c.id, title: c.title, slug: c.slug, description: c.description, category: c.category, level: c.level, price: Number(c.price), published: c.published, instructorId: c.instructor_id, lessonCount, createdAt: c.created_at });
const lessonJson = (l) => ({ id: l.id, courseId: l.course_id, title: l.title, content: l.content, videoUrl: l.video_url, position: l.position, durationMinutes: l.duration_minutes, createdAt: l.created_at });
const progressJson = (p, lessonTitle = null) => ({ id: p.id, enrollmentId: p.enrollment_id, lessonId: p.lesson_id, lessonTitle, status: p.status, progressPercent: p.progress_percent, lastAccessedAt: p.last_accessed_at, completedAt: p.completed_at });
const enrollmentJson = (e, course, completedLessons, totalLessons) => ({
  id: e.id, userId: e.user_id, courseId: e.course_id,
  courseTitle: course ? course.title : null, courseCategory: course ? course.category : null,
  status: e.status, enrolledAt: e.enrolled_at, completedAt: e.completed_at,
  completedLessons, totalLessons,
  progressPercent: totalLessons === 0 ? 0 : Math.round((completedLessons * 100) / totalLessons),
});
const questionJson = (q, reveal) => ({ id: q.id, prompt: q.prompt, optionA: q.option_a, optionB: q.option_b, optionC: q.option_c, optionD: q.option_d, correctOption: reveal ? q.correct_option : null, points: q.points, position: q.position });
const quizJson = (quiz, questions, reveal) => ({ id: quiz.id, courseId: quiz.course_id, title: quiz.title, description: quiz.description, passingScore: quiz.passing_score, timeLimitMinutes: quiz.time_limit_minutes, questions: questions.map((q) => questionJson(q, reveal)) });
const attemptJson = (a, results = []) => ({ id: a.id, userId: a.user_id, quizId: a.quiz_id, score: a.score, totalPoints: a.total_points, percentage: Number(a.percentage), passed: a.passed, status: a.status, startedAt: a.started_at, submittedAt: a.submitted_at, results });
const adminEnrollmentJson = (e, course, completed, total) => ({ enrollmentId: e.id, courseId: e.course_id, courseTitle: course ? course.title : null, courseCategory: course ? course.category : null, status: e.status, progressPercent: total === 0 ? 0 : Math.round((completed * 100) / total), completedLessons: completed, totalLessons: total, enrolledAt: e.enrolled_at, completedAt: e.completed_at });
const authResponse = async (user, status = 200) => json({ token: await signJwt(user), tokenType: "Bearer", userId: user.id, email: user.email, role: user.role }, status);

async function lessonCountsByCourse() {
  const counts = {};
  for (const l of await rows("lessons?select=course_id&limit=10000")) counts[l.course_id] = (counts[l.course_id] || 0) + 1;
  return counts;
}
async function enrollmentResponse(e, course, counts) {
  if (course === undefined) course = await one("courses?select=*&" + eq("id", e.course_id));
  if (!counts) counts = lessonCountsByCourse();
  const done = await rows("lesson_progress?select=id&" + eq("enrollment_id", e.id) + "&" + eq("status", "COMPLETED"));
  const total = (await counts)[e.course_id] || 0;
  return enrollmentJson(e, course, done.length, total);
}
async function parseBody(req) {
  const text = await req.text();
  if (!text) return {};
  try { return JSON.parse(text); } catch { throw new ApiError(400, "Request body must be valid JSON"); }
}
function routeParts(url) {
  let seg = url.pathname.split("/").filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  if (seg[0] === "functions" && seg[1] === "v1") seg = seg.slice(3); // drop functions/v1/<function-name>
  if (seg[0] === "api") seg = seg.slice(1); // frontend calls .../api/<route>
  return seg;
}

// ---------- Handler ----------
Deno.serve(async (req) => {
  try {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const url = new URL(req.url);
    const parts = routeParts(url);
    const method = req.method;
    const [a, b, c] = parts;

    if (a === "health" && method === "GET" && parts.length === 1) {
      return json({ status: "ok", service: "learnhub-api", runtime: "supabase-edge-functions" });
    }

    // ----- Auth (public) -----
    if (a === "auth" && b === "login" && method === "POST") {
      const body = await parseBody(req);
      if (isBlank(body.email) || isBlank(body.password)) throw new ApiError(400, "Email and password are required");
      const found = await rpc("learnhub_verify_password", { p_email: String(body.email), p_password: String(body.password) });
      if (!found.length) throw new ApiError(401, "Invalid email or password");
      return authResponse(found[0]);
    }
    if (a === "auth" && b === "register" && method === "POST") {
      const body = await parseBody(req);
      if (isBlank(body.email) || !String(body.email).includes("@")) throw new ApiError(400, "A valid email is required");
      if (isBlank(body.password) || String(body.password).length < 8) throw new ApiError(400, "Password must be at least 8 characters");
      if (isBlank(body.fullName)) throw new ApiError(400, "Full name is required");
      const r = await db("rpc/learnhub_register_user", { method: "POST", body: { p_email: String(body.email), p_full_name: String(body.fullName), p_password: String(body.password) } });
      if (!r.ok) {
        if (r.status === 409 || (r.data && r.data.code === "23505")) throw new ApiError(409, "Email already registered: " + body.email);
        throw new ApiError(500, "Registration failed");
      }
      return authResponse((Array.isArray(r.data) ? r.data : [])[0], 201);
    }

    let user = null;
    try { user = await requireAuth(req); } catch { user = null; }
    const isAdmin = user?.role === "ROLE_ADMIN";
    // Public browsing: the published course catalogue + chapter lists are
    // readable without an account; everything else still requires a token.
    const isPublicCourseRead = method === "GET" && a === "courses" &&
      (parts.length === 1 || (toId(b) && (parts.length === 2 || c === "lessons")));
    if (!user && !isPublicCourseRead) throw new ApiError(401, "Authentication required");

    if (a === "auth" && b === "me" && method === "GET") {
      const u = await one("users?select=*&" + eq("id", user.userId));
      if (!u) throw new ApiError(404, "User not found: " + user.userId);
      return json(userJson(u));
    }

    // ----- Courses -----
    if (a === "courses" && parts.length === 1 && method === "GET") {
      const list = await rows("courses?select=*" + (isAdmin ? "" : "&" + eq("published", "true")) + "&order=id.asc");
      const counts = await lessonCountsByCourse();
      return json(list.map((c) => courseJson(c, counts[c.id] || 0)));
    }
    if (a === "courses" && parts.length === 1 && method === "POST") {
      requireRole(user, "ROLE_ADMIN");
      const body = await parseBody(req);
      if (isBlank(body.title) || isBlank(body.slug)) throw new ApiError(400, "Title and slug are required");
      if (!["JAVA", "JAVASCRIPT", "DSA"].includes(body.category)) throw new ApiError(400, "Category must be JAVA, JAVASCRIPT or DSA");
      if (body.price === undefined || Number(body.price) < 0) throw new ApiError(400, "Price must be 0 or more");
      if (await one("courses?select=id&" + eq("slug", body.slug))) throw new ApiError(409, "Slug already in use: " + body.slug);
      const r = await db("courses", { method: "POST", prefer: "return=representation", body: { title: body.title, slug: body.slug, description: body.description ?? null, category: body.category, level: body.level ?? null, price: Number(body.price), published: !!body.published, instructor_id: toId(body.instructorId ?? body.instructor_id) || user.userId } });
      if (!r.ok) throw new ApiError(500, "Could not create course");
      return json(courseJson(r.data[0], 0), 201);
    }
    if (a === "courses" && toId(b) && parts.length === 2) {
      const id = toId(b);
      const course = await one("courses?select=*&" + eq("id", id));
      if (!course) throw new ApiError(404, "Course not found: " + id);
      const counts = await lessonCountsByCourse();
      if (method === "GET") return json(courseJson(course, counts[id] || 0));
      if (method === "PUT") {
        requireRole(user, "ROLE_ADMIN");
        const body = await parseBody(req);
        if (body.slug && body.slug !== course.slug && await one("courses?select=id&" + eq("slug", body.slug))) throw new ApiError(409, "Slug already in use: " + body.slug);
        const patch = {};
        for (const k of ["title", "slug", "description", "category", "level", "published"]) if (body[k] !== undefined) patch[k] = body[k];
        if (body.price !== undefined) patch.price = Number(body.price);
        const iid = toId(body.instructorId ?? body.instructor_id); if (iid) patch.instructor_id = iid;
        const r = await db("courses?" + eq("id", id), { method: "PATCH", prefer: "return=representation", body: patch });
        if (!r.ok) throw new ApiError(500, "Could not update course");
        return json(courseJson(r.data[0], counts[id] || 0));
      }
      if (method === "DELETE") {
        requireRole(user, "ROLE_ADMIN");
        const r = await db("courses?" + eq("id", id), { method: "DELETE" });
        if (!r.ok) throw new ApiError(500, "Could not delete course");
        return new Response(null, { status: 204, headers: CORS });
      }
    }
    if (a === "courses" && toId(b) && c === "lessons") {
      const id = toId(b);
      const course = await one("courses?select=id&" + eq("id", id));
      if (!course) throw new ApiError(404, "Course not found: " + id);
      if (method === "GET") return json((await rows("lessons?select=*&" + eq("course_id", id) + "&order=position.asc")).map(lessonJson));
      if (method === "POST") {
        requireRole(user, "ROLE_ADMIN");
        const body = await parseBody(req);
        if (isBlank(body.title)) throw new ApiError(400, "Title is required");
        const r = await db("lessons", { method: "POST", prefer: "return=representation", body: { course_id: id, title: body.title, content: body.content ?? null, video_url: body.videoUrl ?? body.video_url ?? null, position: Number(body.position) || 1, duration_minutes: body.durationMinutes ?? body.duration_minutes ?? null } });
        if (!r.ok) {
          if (r.data && r.data.code === "23505") throw new ApiError(409, "Lesson position already in use for this course");
          throw new ApiError(500, "Could not add lesson");
        }
        return json(lessonJson(r.data[0]), 201);
      }
    }

    // ----- Enrollments -----
    if (a === "enrollments" && parts.length === 1 && method === "POST") {
      requireRole(user, "ROLE_STUDENT");
      const body = await parseBody(req);
      const courseId = toId(body.courseId ?? body.course_id);
      if (!courseId) throw new ApiError(400, "Course id is required");
      const course = await one("courses?select=*&" + eq("id", courseId));
      if (!course) throw new ApiError(404, "Course not found: " + courseId);
      if (await one("enrollments?select=id&" + eq("user_id", user.userId) + "&" + eq("course_id", courseId))) throw new ApiError(409, "Already enrolled in course: " + course.slug);
      const r = await db("enrollments", { method: "POST", prefer: "return=representation", body: { user_id: user.userId, course_id: courseId, status: "ACTIVE" } });
      if (!r.ok) throw new ApiError(500, "Could not enroll");
      return json(await enrollmentResponse(r.data[0], course), 201);
    }
    if (a === "enrollments" && b === "me" && method === "GET" && parts.length === 2) {
      requireRole(user, "ROLE_STUDENT");
      const list = await rows("enrollments?select=*&" + eq("user_id", user.userId) + "&order=id.asc");
      const courses = await rows("courses?select=*");
      const byId = Object.fromEntries(courses.map((c) => [c.id, c]));
      const counts = lessonCountsByCourse();
      const out = [];
      for (const e of list) out.push(await enrollmentResponse(e, byId[e.course_id] || null, counts));
      return json(out);
    }
    if (a === "enrollments" && toId(b)) {
      const id = toId(b);
      const enrollment = await one("enrollments?select=*&" + eq("id", id));
      if (!enrollment) throw new ApiError(404, "Enrollment not found: " + id);
      if (parts.length === 2 && method === "GET") {
        if (!isAdmin && enrollment.user_id !== user.userId) throw new ApiError(400, "You can only view your own enrollments");
        return json(await enrollmentResponse(enrollment));
      }
      if (c === "progress" && method === "GET") {
        if (!isAdmin && enrollment.user_id !== user.userId) throw new ApiError(400, "You can only view your own progress");
        const lessons = await rows("lessons?select=*&" + eq("course_id", enrollment.course_id));
        const titles = Object.fromEntries(lessons.map((l) => [l.id, l.title]));
        const list = await rows("lesson_progress?select=*&" + eq("enrollment_id", id) + "&order=id.asc");
        return json(list.map((p) => progressJson(p, titles[p.lesson_id] ?? null)));
      }
      if (c === "progress" && method === "POST") {
        requireRole(user, "ROLE_STUDENT");
        if (enrollment.user_id !== user.userId) throw new ApiError(400, "You can only update your own progress");
        const lessonId = toId(url.searchParams.get("lessonId"));
        if (!lessonId) throw new ApiError(400, "lessonId query parameter is required");
        const lesson = await one("lessons?select=*&" + eq("id", lessonId));
        if (!lesson) throw new ApiError(404, "Lesson not found: " + lessonId);
        if (lesson.course_id !== enrollment.course_id) throw new ApiError(400, "Lesson does not belong to the enrolled course");
        const body = await parseBody(req);
        if (!["NOT_STARTED", "IN_PROGRESS", "COMPLETED"].includes(body.status)) throw new ApiError(400, "Status must be NOT_STARTED, IN_PROGRESS or COMPLETED");
        const pct = Number(body.progressPercent);
        if (!Number.isInteger(pct) || pct < 0 || pct > 100) throw new ApiError(400, "Progress percent must be between 0 and 100");
        const now = new Date().toISOString();
        const fields = { enrollment_id: id, lesson_id: lessonId, status: body.status, progress_percent: pct, last_accessed_at: now, completed_at: body.status === "COMPLETED" ? now : null };
        const existing = await one("lesson_progress?select=*&" + eq("enrollment_id", id) + "&" + eq("lesson_id", lessonId));
        let saved;
        if (existing) {
          const r = await db("lesson_progress?" + eq("id", existing.id), { method: "PATCH", prefer: "return=representation", body: fields });
          if (!r.ok) throw new ApiError(500, "Could not update progress"); saved = r.data[0];
        } else {
          const r = await db("lesson_progress", { method: "POST", prefer: "return=representation", body: fields });
          if (!r.ok) throw new ApiError(500, "Could not update progress"); saved = r.data[0];
        }
        const total = (await rows("lessons?select=id&" + eq("course_id", enrollment.course_id))).length;
        const completed = (await rows("lesson_progress?select=id&" + eq("enrollment_id", id) + "&" + eq("status", "COMPLETED"))).length;
        if (total > 0 && completed === total) {
          await db("enrollments?" + eq("id", id), { method: "PATCH", body: { status: "COMPLETED", completed_at: now } });
        } else if (enrollment.status === "COMPLETED") {
          await db("enrollments?" + eq("id", id), { method: "PATCH", body: { status: "ACTIVE", completed_at: null } });
        }
        return json(progressJson(saved, lesson.title));
      }
    }

    // ----- Quizzes -----
    if (a === "quizzes" && b === "attempts" && c === "me" && method === "GET") {
      requireRole(user, "ROLE_STUDENT");
      return json((await rows("quiz_attempts?select=*&" + eq("user_id", user.userId) + "&order=id.asc")).map((x) => attemptJson(x)));
    }
    if (a === "quizzes" && b === "course" && toId(c) && method === "GET") {
      const quiz = await one("quizzes?select=*&" + eq("course_id", toId(c)) + "&order=id.asc&limit=1");
      if (!quiz) throw new ApiError(404, "No quiz for course: " + c);
      const qs = await rows("questions?select=*&" + eq("quiz_id", quiz.id) + "&order=position.asc");
      return json(quizJson(quiz, qs, false));
    }
    if (a === "quizzes" && toId(b) && parts.length === 2 && method === "GET") {
      const quiz = await one("quizzes?select=*&" + eq("id", toId(b)));
      if (!quiz) throw new ApiError(404, "Quiz not found: " + b);
      const qs = await rows("questions?select=*&" + eq("quiz_id", quiz.id) + "&order=position.asc");
      return json(quizJson(quiz, qs, isAdmin));
    }
    if (a === "quizzes" && toId(b) && c === "attempts" && parts.length === 3 && method === "POST") {
      requireRole(user, "ROLE_STUDENT");
      const quiz = await one("quizzes?select=*&" + eq("id", toId(b)));
      if (!quiz) throw new ApiError(404, "Quiz not found: " + b);
      const enrollmentId = toId(url.searchParams.get("enrollmentId"));
      const r = await db("quiz_attempts", { method: "POST", prefer: "return=representation", body: { user_id: user.userId, quiz_id: quiz.id, enrollment_id: enrollmentId, score: 0, total_points: 0, percentage: 0, passed: false, status: "IN_PROGRESS", started_at: new Date().toISOString() } });
      if (!r.ok) throw new ApiError(500, "Could not start attempt");
      return json(attemptJson(r.data[0]), 201);
    }
    if (a === "quizzes" && toId(b) && c === "attempts" && parts[3] === "submit" && method === "POST") {
      requireRole(user, "ROLE_STUDENT");
      const quizId = toId(b);
      const body = await parseBody(req);
      const attemptId = toId(body.attemptId);
      if (!attemptId) throw new ApiError(400, "Attempt id is required");
      const attempt = await one("quiz_attempts?select=*&" + eq("id", attemptId));
      if (!attempt) throw new ApiError(404, "Attempt not found: " + attemptId);
      if (attempt.quiz_id !== quizId) throw new ApiError(400, "Attempt does not belong to this quiz");
      if (attempt.user_id !== user.userId) throw new ApiError(400, "You can only submit your own attempts");
      if (attempt.status === "GRADED") throw new ApiError(400, "Attempt already graded");
      const quiz = await one("quizzes?select=*&" + eq("id", quizId));
      if (!quiz) throw new ApiError(404, "Quiz not found: " + quizId);
      const qs = await rows("questions?select=*&" + eq("quiz_id", quizId) + "&order=position.asc");
      const selected = new Map();
      for (const ans of Array.isArray(body.answers) ? body.answers : []) if (ans && ans.questionId != null) selected.set(Number(ans.questionId), ans.selectedOption ?? null);
      let score = 0, total = 0;
      const results = qs.map((q) => {
        total += q.points;
        const sel = selected.has(q.id) ? selected.get(q.id) : null;
        const correct = sel !== null && String(sel).toLowerCase() === String(q.correct_option).toLowerCase();
        const awarded = correct ? q.points : 0; score += awarded;
        return { questionId: q.id, selectedOption: sel, correctOption: q.correct_option, correct, pointsAwarded: awarded };
      });
      const percentage = total === 0 ? 0 : Math.round(((score * 100) / total) * 100) / 100;
      const patch = { score, total_points: total, percentage, passed: percentage >= quiz.passing_score, status: "GRADED", submitted_at: new Date().toISOString() };
      const r = await db("quiz_attempts?" + eq("id", attemptId), { method: "PATCH", prefer: "return=representation", body: patch });
      if (!r.ok) throw new ApiError(500, "Could not submit attempt");
      return json(attemptJson(r.data[0], results));
    }

    // ----- Admin: students overview -----
    if (a === "admin" && b === "students" && parts.length === 2 && method === "GET") {
      requireRole(user, "ROLE_ADMIN");
      const students = await rows("users?select=*&" + eq("role", "ROLE_STUDENT") + "&order=created_at.asc");
      if (!students.length) return json([]);
      const courses = Object.fromEntries((await rows("courses?select=*")).map((x) => [x.id, x]));
      const counts = await lessonCountsByCourse();
      const allEnrollments = await rows("enrollments?select=*&limit=10000");
      const allProgress = await rows("lesson_progress?select=enrollment_id,status,last_accessed_at&limit=10000");
      const pct = (done, total) => (total === 0 ? 0 : Math.round((done * 100) / total));
      const out = [];
      for (const s of students) {
        const ens = allEnrollments.filter((e) => e.user_id === s.id)
          .sort((x, y) => String(x.enrolled_at || "").localeCompare(String(y.enrolled_at || "")) || x.id - y.id);
        let doneSum = 0, totalSum = 0, lastActive = null;
        const summaries = ens.map((e) => {
          const prog = allProgress.filter((pr) => pr.enrollment_id === e.id);
          const done = prog.filter((pr) => pr.status === "COMPLETED").length;
          const total = counts[e.course_id] || 0;
          doneSum += done; totalSum += total;
          for (const pr of prog) if (pr.last_accessed_at && (!lastActive || pr.last_accessed_at > lastActive)) lastActive = pr.last_accessed_at;
          return adminEnrollmentJson(e, courses[e.course_id] || null, done, total);
        });
        out.push({ userId: s.id, email: s.email, fullName: s.full_name, role: s.role, createdAt: s.created_at, enrollmentCount: ens.length, overallProgressPercent: pct(doneSum, totalSum), lastActiveAt: lastActive, enrollments: summaries });
      }
      return json(out);
    }
    if (a === "admin" && b === "students" && toId(c) && parts.length === 3 && method === "GET") {
      requireRole(user, "ROLE_ADMIN");
      const student = await one("users?select=*&" + eq("id", toId(c)));
      if (!student) throw new ApiError(404, "User not found: " + c);
      const courses = Object.fromEntries((await rows("courses?select=*")).map((x) => [x.id, x]));
      const quizzes = Object.fromEntries((await rows("quizzes?select=*")).map((x) => [x.id, x]));
      const pct = (done, total) => (total === 0 ? 0 : Math.round((done * 100) / total));
      const ens = await rows("enrollments?select=*&" + eq("user_id", student.id) + "&order=enrolled_at.asc");
      const enrollmentDetails = [];
      for (const e of ens) {
        const lessons = await rows("lessons?select=*&" + eq("course_id", e.course_id) + "&order=position.asc");
        const progList = await rows("lesson_progress?select=*&" + eq("enrollment_id", e.id));
        const byLesson = Object.fromEntries(progList.map((pr) => [pr.lesson_id, pr]));
        const done = progList.filter((pr) => pr.status === "COMPLETED").length;
        const course = courses[e.course_id] || null;
        enrollmentDetails.push({
          ...adminEnrollmentJson(e, course, done, lessons.length),
          lessons: lessons.map((l) => {
            const pr = byLesson[l.id];
            return { lessonId: l.id, lessonTitle: l.title, position: l.position, status: pr ? pr.status : "NOT_STARTED", progressPercent: pr ? pr.progress_percent : 0, lastAccessedAt: pr ? pr.last_accessed_at : null, completedAt: pr ? pr.completed_at : null };
          }),
        });
      }
      const attempts = await rows("quiz_attempts?select=*&" + eq("user_id", student.id) + "&order=started_at.desc");
      const quizAttempts = attempts.map((at) => {
        const q = quizzes[at.quiz_id] || null;
        const course = q ? courses[q.course_id] || null : null;
        return { attemptId: at.id, quizId: at.quiz_id, quizTitle: q ? q.title : null, courseId: q ? q.course_id : null, courseTitle: course ? course.title : null, score: at.score, totalPoints: at.total_points, percentage: Number(at.percentage), passed: at.passed, status: at.status, startedAt: at.started_at, submittedAt: at.submitted_at };
      });
      return json({ userId: student.id, email: student.email, fullName: student.full_name, role: student.role, createdAt: student.created_at, enrollments: enrollmentDetails, quizAttempts });
    }

    // ----- Admin -----
    if (a === "admin" && b === "stats" && method === "GET") {
      requireRole(user, "ROLE_ADMIN");
      return json({
        totalUsers: await countRows("users?select=id"),
        totalStudents: await countRows("users?select=id&" + eq("role", "ROLE_STUDENT")),
        totalAdmins: await countRows("users?select=id&" + eq("role", "ROLE_ADMIN")),
        totalCourses: await countRows("courses?select=id"),
        publishedCourses: await countRows("courses?select=id&" + eq("published", "true")),
        totalLessons: await countRows("lessons?select=id"),
        totalEnrollments: await countRows("enrollments?select=id"),
        totalQuizzes: await countRows("quizzes?select=id"),
        totalQuizAttempts: await countRows("quiz_attempts?select=id"),
      });
    }

    throw new ApiError(404, "Route not found: " + method + " /" + parts.join("/"));
  } catch (e) {
    if (e instanceof ApiError) return errorBody(e.status, e.message);
    console.error(e);
    return errorBody(500, "An unexpected error occurred", [String((e && e.message) || e)]);
  }
});
