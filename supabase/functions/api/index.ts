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


// ---------- SSC Mock Test Centre ----------
const SSC_LETTERS = ["A", "B", "C", "D"];
const SSC_DIFFICULTIES = ["EASY", "MEDIUM", "HARD"];
const SSC_SOURCE_TYPES = ["OFFICIAL_PYQ", "DOCUMENTED_PYQ", "MEMORY_BASED", "OPEN_SOURCE", "ORIGINAL"];
const SSC_VERIF = ["VERIFIED", "AUTHORED", "UNVERIFIED", "DISPUTED"];
function sscShuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const sscExamJson = (e) => ({ id: e.id, code: e.code, name: e.name, conductingBody: e.conducting_body, patternNote: e.pattern_note, config: e.config || {}, createdAt: e.created_at });
function sscQuestionJson(q, reveal) {
  const base = { id: q.id, examCodes: q.exam_codes || "", subject: q.subject, chapter: q.chapter, topic: q.topic, difficulty: q.difficulty, promptEn: q.prompt_en, promptHi: q.prompt_hi || null, options: q.options || [], optionsHi: q.options_hi || null };
  if (reveal) Object.assign(base, { answer: q.answer, explanationEn: q.explanation_en || null, explanationHi: q.explanation_hi || null, sourceType: q.source_type, sourceRef: q.source_ref || null, sourceUrl: q.source_url || null, licence: q.licence || null, verificationStatus: q.verification_status, examYear: q.exam_year ?? null, shift: q.shift || null });
  return base;
}
const sscAttemptJson = (a) => ({
  id: a.id, examCode: a.exam_code, testKind: a.test_kind, mode: a.mode, title: a.title, status: a.status,
  questionIds: a.question_ids || [], responses: a.responses || {}, marked: a.marked || [], visited: a.visited || [],
  timeSpent: a.time_spent || {}, subjectFilter: a.subject_filter, chapterFilter: a.chapter_filter,
  durationSeconds: a.duration_seconds, totalQuestions: a.total_questions,
  score: a.score === null ? null : Number(a.score), maxScore: a.max_score === null ? null : Number(a.max_score),
  correctCount: a.correct_count, incorrectCount: a.incorrect_count, skippedCount: a.skipped_count,
  accuracy: a.accuracy === null ? null : Number(a.accuracy),
  negativeMarks: a.negative_marks === null ? null : Number(a.negative_marks),
  timeUsedSeconds: a.summary?.timeUsedSeconds ?? null,
  summary: a.summary || null, startedAt: a.started_at, submittedAt: a.submitted_at, updatedAt: a.updated_at,
});
async function sscContentHash(promptEn) {
  const bytes = new TextEncoder().encode(String(promptEn).trim().toLowerCase());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function sscPoolPath({ examCode, subject, chapter, topic, difficulty, lite }) {
  let p = "ssc_questions?select=" + (lite ? "id,subject,chapter,topic,difficulty" : "*") +
    "&verification_status=in.(AUTHORED,VERIFIED)&order=id.asc&limit=10000";
  if (examCode) p += "&exam_codes=like.*" + encodeURIComponent(examCode) + "*";
  if (subject) p += "&" + eq("subject", subject);
  if (chapter) p += "&" + eq("chapter", chapter);
  if (topic) p += "&" + eq("topic", topic);
  if (difficulty) p += "&" + eq("difficulty", difficulty);
  return p;
}
async function sscMaterialize(ids) {
  const clean = (ids || []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (!clean.length) return [];
  const found = await rows("ssc_questions?select=*&id=in.(" + clean.join(",") + ")&limit=10000");
  const byId = new Map(found.map((q) => [q.id, q]));
  return clean.map((id) => byId.get(id)).filter(Boolean);
}
async function sscBookmarkedIds(userId, ids) {
  const clean = (ids || []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (!clean.length) return [];
  const bms = await rows("ssc_bookmarks?select=question_id&" + eq("user_id", userId) + "&question_id=in.(" + clean.join(",") + ")");
  return bms.map((b) => b.question_id);
}
function sscFilterExam(pool, examCode) {
  if (!examCode) return pool;
  return pool.filter((q) => String(q.exam_codes || "").split(",").map((s) => s.trim()).includes(examCode));
}
async function sscSampleQuestions(user, body) {
  const kind = String(body.testKind || body.test_kind || "CUSTOM").toUpperCase();
  const mode = String(body.mode || "EXAM").toUpperCase() === "PRACTICE" ? "PRACTICE" : "EXAM";
  const examCode = isBlank(body.examCode) ? null : String(body.examCode).toUpperCase();
  const countReq = toId(body.count);
  let exam = null;
  if (examCode) {
    exam = await one("ssc_exams?select=*&" + eq("code", examCode));
    if (!exam) throw new ApiError(404, "Exam not found: " + examCode);
  }
  const papers = (exam?.config?.papers) || [];
  let questions = [], marksPer = Number(body.marksPerQuestion), negative = Number(body.negative);
  let durationMinutes = Number(body.durationMinutes) || 0, sectionalMinutes = null, paperName = null;
  const defaults = () => {
    if (!Number.isFinite(marksPer) || marksPer <= 0) marksPer = Number(papers[0]?.marksPerQuestion) || 2;
    if (!Number.isFinite(negative) || negative < 0) negative = Number(papers[0]?.negative) || 0;
  };
  if (kind === "MOCK") {
    if (!exam) throw new ApiError(400, "Please choose an exam for a full-length mock");
    const paper = papers[Number(body.paperIndex) || 0] || papers[0];
    if (!paper) throw new ApiError(400, "No paper pattern configured for " + examCode);
    paperName = paper.name || null;
    if (!Number.isFinite(marksPer) || marksPer <= 0) marksPer = Number(paper.marksPerQuestion) || 2;
    if (!Number.isFinite(negative) || negative < 0) negative = Number(paper.negative) || 0;
    if (!durationMinutes) durationMinutes = Number(paper.durationMinutes) || 60;
    sectionalMinutes = paper.sectionalMinutes || null;
    const sections = paper.sections || [];
    const planned = sections.reduce((s, x) => s + (Number(x.questions) || 0), 0);
    for (const sec of sections) {
      const pool = await rows(sscPoolPath({ examCode, subject: sec.subject }));
      let want = Number(sec.questions) || 0;
      if (countReq && planned > 0) want = Math.max(0, Math.round((countReq * want) / planned));
      questions.push(...sscShuffle(pool).slice(0, want));
    }
  } else if (kind === "INCORRECT") {
    const subs = await rows("ssc_attempts?select=summary&" + eq("user_id", user.userId) + "&" + eq("status", "SUBMITTED") + "&order=started_at.desc&limit=200");
    const seen = new Set(), ids = [];
    for (const s of subs) for (const r of (s.summary?.review || [])) {
      if (r.selected != null && !r.correct && !seen.has(r.questionId)) { seen.add(r.questionId); ids.push(r.questionId); }
    }
    const pool = sscFilterExam(await sscMaterialize(ids), examCode);
    questions = countReq ? pool.slice(0, countReq) : pool;
    defaults();
    if (!durationMinutes) durationMinutes = Math.max(5, questions.length);
  } else if (kind === "BOOKMARK") {
    const bms = await rows("ssc_bookmarks?select=question_id&" + eq("user_id", user.userId) + "&order=id.desc&limit=10000");
    const pool = sscFilterExam(await sscMaterialize(bms.map((b) => b.question_id)), examCode);
    questions = countReq ? sscShuffle(pool).slice(0, countReq) : sscShuffle(pool);
    defaults();
    if (!durationMinutes) durationMinutes = Math.max(5, questions.length);
  } else {
    const pool = await rows(sscPoolPath({
      examCode,
      subject: body.subject ? String(body.subject) : null,
      chapter: body.chapter ? String(body.chapter) : null,
      topic: body.topic ? String(body.topic) : null,
      difficulty: body.difficulty ? String(body.difficulty).toUpperCase() : null,
    }));
    questions = sscShuffle(pool).slice(0, countReq || 25);
    defaults();
    if (!durationMinutes) durationMinutes = Math.max(5, questions.length);
  }
  if (!questions.length) throw new ApiError(400, "No questions are available for this selection yet — the bank for this exam/subject/chapter is still being built. Try another combination.");
  const title = !isBlank(body.title) ? String(body.title) :
    kind === "MOCK" ? `${exam.name} — ${paperName || "Full Mock"}` :
    kind === "INCORRECT" ? "Re-attempt incorrect questions" :
    kind === "BOOKMARK" ? "Bookmark practice" :
    kind === "DIFFICULTY" ? `${String(body.difficulty || "Mixed").toUpperCase()} difficulty drill` :
    [body.subject, body.chapter, body.topic].filter((x) => !isBlank(x)).join(" · ") + " test";
  return { kind, mode, exam, examCode, questions, marksPer, negative, durationMinutes, sectionalMinutes, paperName, title };
}
function sscGrade(attempt, questionRows) {
  const cfg = attempt.summary?.config || {};
  const marksPer = Number(cfg.marksPerQuestion) || 2;
  const negative = Number(cfg.negative) || 0;
  const responses = attempt.responses || {};
  const timeSpent = attempt.time_spent || {};
  let correct = 0, incorrect = 0, skipped = 0;
  const bySubject = {}, byChapter = {}, review = [];
  const bucket = (obj, key) => { if (!obj[key]) obj[key] = { total: 0, attempted: 0, correct: 0, incorrect: 0, skipped: 0 }; return obj[key]; };
  for (const q of questionRows) {
    const selRaw = responses[String(q.id)] ?? null;
    const sel = selRaw === null || selRaw === "" ? null : String(selRaw).toUpperCase();
    const ok = sel !== null && sel === String(q.answer).toUpperCase();
    if (sel === null) skipped++; else if (ok) correct++; else incorrect++;
    for (const [obj, key] of [[bySubject, q.subject || "—"], [byChapter, `${q.subject || "—"} · ${q.chapter || "—"}`]]) {
      const b = bucket(obj, key);
      b.total++; if (sel === null) b.skipped++; else { b.attempted++; if (ok) b.correct++; else b.incorrect++; }
    }
    review.push({ questionId: q.id, subject: q.subject, chapter: q.chapter, topic: q.topic, difficulty: q.difficulty, selected: sel, answer: q.answer, correct: ok, timeSpent: Math.round(Number(timeSpent[String(q.id)]) || 0) });
  }
  const attempted = correct + incorrect;
  const accuracy = attempted === 0 ? 0 : Math.round((correct * 10000) / attempted) / 100;
  const score = Math.round((correct * marksPer - incorrect * negative) * 100) / 100;
  return { score, maxScore: questionRows.length * marksPer, correct, incorrect, skipped, accuracy, negativeMarks: Math.round(incorrect * negative * 100) / 100, bySubject, byChapter, review };
}
function sscSanitizeProgress(attempt, body) {
  const valid = new Set((attempt.question_ids || []).map(Number));
  const responses = {};
  if (body.responses && typeof body.responses === "object") {
    for (const [k, v] of Object.entries(body.responses)) {
      const id = Number(k);
      if (!valid.has(id) || v === undefined) continue;
      responses[String(id)] = v === null || v === "" ? null : SSC_LETTERS.includes(String(v).toUpperCase()) ? String(v).toUpperCase() : null;
    }
  }
  const idList = (arr) => [...new Set((Array.isArray(arr) ? arr : []).map(Number).filter((n) => valid.has(n)))];
  const timeSpent = {};
  if (body.timeSpent && typeof body.timeSpent === "object") {
    for (const [k, v] of Object.entries(body.timeSpent)) {
      const id = Number(k);
      if (valid.has(id)) timeSpent[String(id)] = Math.max(0, Math.round(Number(v) || 0));
    }
  }
  return { responses, marked: idList(body.marked), visited: idList(body.visited), timeSpent };
}
function sscQuestionRow(body) {
  const promptEn = body.promptEn ?? body.prompt_en;
  const options = body.options;
  const answer = String(body.answer || "").toUpperCase();
  if (isBlank(promptEn)) return { error: "promptEn is required" };
  if (!Array.isArray(options) || options.length !== 4 || options.some((o) => isBlank(o))) return { error: "options must be 4 non-empty strings" };
  const optionsHiRaw = body.optionsHi ?? body.options_hi;
  if (optionsHiRaw !== undefined && optionsHiRaw !== null && (!Array.isArray(optionsHiRaw) || optionsHiRaw.length !== 4 || optionsHiRaw.some((o) => isBlank(o)))) return { error: "optionsHi must be 4 non-empty strings when provided" };
  if (!SSC_LETTERS.includes(answer)) return { error: "answer must be A, B, C or D" };
  const subject = String(body.subject || "QUANT").toUpperCase();
  const difficulty = SSC_DIFFICULTIES.includes(String(body.difficulty || "MEDIUM").toUpperCase()) ? String(body.difficulty).toUpperCase() : "MEDIUM";
  const sourceType = SSC_SOURCE_TYPES.includes(String(body.sourceType ?? body.source_type ?? "ORIGINAL").toUpperCase()) ? String(body.sourceType ?? body.source_type ?? "ORIGINAL").toUpperCase() : "ORIGINAL";
  const verif = SSC_VERIF.includes(String(body.verificationStatus ?? body.verification_status ?? "UNVERIFIED").toUpperCase()) ? String(body.verificationStatus ?? body.verification_status ?? "UNVERIFIED").toUpperCase() : "UNVERIFIED";
  const yearN = Number(body.examYear ?? body.exam_year);
  return { row: {
    exam_codes: String(body.examCodes ?? body.exam_codes ?? ""),
    subject, chapter: String(body.chapter || ""), topic: String(body.topic || ""), difficulty,
    prompt_en: String(promptEn), prompt_hi: body.promptHi ?? body.prompt_hi ?? null,
    options: options.map(String), options_hi: Array.isArray(optionsHiRaw) ? optionsHiRaw.map(String) : null, answer,
    explanation_en: body.explanationEn ?? body.explanation_en ?? null,
    explanation_hi: body.explanationHi ?? body.explanation_hi ?? null,
    source_type: sourceType, source_ref: body.sourceRef ?? body.source_ref ?? null,
    source_url: body.sourceUrl ?? body.source_url ?? null, licence: body.licence ?? null,
    verification_status: verif, exam_year: yearN > 0 ? Math.round(yearN) : null, shift: body.shift ?? null,
  } };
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


    // ----- SSC Mock Test Centre -----
    if (a === "ssc" && b === "exams" && parts.length === 2 && method === "GET") {
      return json((await rows("ssc_exams?select=*&order=id.asc")).map(sscExamJson));
    }
    if (a === "ssc" && b === "exams" && parts.length === 3 && method === "PUT") {
      requireRole(user, "ROLE_ADMIN");
      const exam = await one("ssc_exams?select=*&" + eq("code", c));
      if (!exam) throw new ApiError(404, "Exam not found: " + c);
      const body = await parseBody(req);
      const patch = {};
      if (body.name !== undefined) patch.name = body.name;
      if (body.patternNote !== undefined) patch.pattern_note = body.patternNote;
      if (body.config !== undefined) patch.config = body.config;
      const r = await db("ssc_exams?" + eq("id", exam.id), { method: "PATCH", prefer: "return=representation", body: patch });
      if (!r.ok) throw new ApiError(500, "Could not update exam pattern");
      return json(sscExamJson(r.data[0]));
    }
    if (a === "ssc" && b === "chapters" && parts.length === 2 && method === "GET") {
      const pool = await rows(sscPoolPath({ examCode: url.searchParams.get("exam"), subject: url.searchParams.get("subject"), lite: true }));
      const subs = new Map();
      for (const q of pool) {
        if (!subs.has(q.subject)) subs.set(q.subject, new Map());
        const chMap = subs.get(q.subject);
        const chKey = q.chapter || "—";
        if (!chMap.has(chKey)) chMap.set(chKey, new Map());
        const tMap = chMap.get(chKey);
        const tKey = q.topic || "—";
        tMap.set(tKey, (tMap.get(tKey) || 0) + 1);
      }
      const subjects = [...subs.entries()].sort((x, y) => x[0].localeCompare(y[0])).map(([subject, chMap]) => {
        const chapters = [...chMap.entries()].sort((x, y) => x[0].localeCompare(y[0])).map(([chapter, tMap]) => ({
          chapter,
          count: [...tMap.values()].reduce((s, n) => s + n, 0),
          topics: [...tMap.entries()].sort((x, y) => x[0].localeCompare(y[0])).map(([topic, count]) => ({ topic, count })),
        }));
        return { subject, total: chapters.reduce((s, c) => s + c.count, 0), chapters };
      });
      return json({ subjects });
    }
    if (a === "ssc" && b === "attempts" && parts.length === 2 && method === "POST") {
      const body = await parseBody(req);
      const s = await sscSampleQuestions(user, body);
      const ids = s.questions.map((q) => q.id);
      const summary = { config: { marksPerQuestion: s.marksPer, negative: s.negative, paperName: s.paperName, sectionalMinutes: s.sectionalMinutes, examName: s.exam?.name || null } };
      const r = await db("ssc_attempts", { method: "POST", prefer: "return=representation", body: {
        user_id: user.userId, exam_code: s.examCode, test_kind: s.kind, mode: s.mode, title: s.title,
        status: "IN_PROGRESS", question_ids: ids, responses: {}, marked: [], visited: [], time_spent: {},
        subject_filter: body.subject || null, chapter_filter: body.chapter || null,
        duration_seconds: Math.round(s.durationMinutes * 60), total_questions: ids.length, summary,
      } });
      if (!r.ok) throw new ApiError(500, "Could not start the test");
      return json({ attempt: sscAttemptJson(r.data[0]), questions: s.questions.map((q) => sscQuestionJson(q, s.mode === "PRACTICE")), bookmarkedIds: await sscBookmarkedIds(user.userId, ids) }, 201);
    }
    if (a === "ssc" && b === "attempts" && parts.length === 2 && method === "GET") {
      return json((await rows("ssc_attempts?select=*&" + eq("user_id", user.userId) + "&order=started_at.desc&limit=100")).map(sscAttemptJson));
    }
    if (a === "ssc" && b === "attempts" && toId(c) && parts.length === 3 && method === "GET") {
      const attempt = await one("ssc_attempts?select=*&" + eq("id", toId(c)));
      if (!attempt) throw new ApiError(404, "Attempt not found: " + c);
      if (attempt.user_id !== user.userId && !isAdmin) throw new ApiError(403, "You can only open your own attempts");
      const qs = await sscMaterialize(attempt.question_ids || []);
      const payload = { attempt: sscAttemptJson(attempt), questions: qs.map((q) => sscQuestionJson(q, attempt.status === "SUBMITTED" || attempt.mode === "PRACTICE")), bookmarkedIds: await sscBookmarkedIds(attempt.user_id, attempt.question_ids || []) };
      if (attempt.status === "SUBMITTED") payload.results = attempt.summary?.review || [];
      return json(payload);
    }
    if (a === "ssc" && b === "attempts" && toId(c) && parts[3] === "progress" && method === "POST") {
      const attempt = await one("ssc_attempts?select=*&" + eq("id", toId(c)));
      if (!attempt) throw new ApiError(404, "Attempt not found: " + c);
      if (attempt.user_id !== user.userId) throw new ApiError(400, "You can only save your own attempts");
      if (attempt.status !== "IN_PROGRESS") throw new ApiError(400, "This attempt is already submitted");
      const body = await parseBody(req);
      const clean = sscSanitizeProgress(attempt, body);
      const patch = { responses: clean.responses, marked: clean.marked, visited: clean.visited, time_spent: clean.timeSpent, updated_at: new Date().toISOString() };
      const r = await db("ssc_attempts?" + eq("id", attempt.id), { method: "PATCH", prefer: "return=representation", body: patch });
      if (!r.ok) throw new ApiError(500, "Could not save progress");
      return json(sscAttemptJson(r.data[0]));
    }
    if (a === "ssc" && b === "attempts" && toId(c) && parts[3] === "submit" && method === "POST") {
      const attempt = await one("ssc_attempts?select=*&" + eq("id", toId(c)));
      if (!attempt) throw new ApiError(404, "Attempt not found: " + c);
      if (attempt.user_id !== user.userId) throw new ApiError(400, "You can only submit your own attempts");
      const qs = await sscMaterialize(attempt.question_ids || []);
      if (attempt.status === "SUBMITTED") {
        return json({ attempt: sscAttemptJson(attempt), questions: qs.map((q) => sscQuestionJson(q, true)), results: attempt.summary?.review || [], bookmarkedIds: await sscBookmarkedIds(user.userId, attempt.question_ids || []) });
      }
      const body = await parseBody(req);
      const clean = sscSanitizeProgress(attempt, body);
      const merged = {
        responses: body.responses ? clean.responses : (attempt.responses || {}),
        time_spent: body.timeSpent ? clean.timeSpent : (attempt.time_spent || {}),
        marked: body.marked ? clean.marked : (attempt.marked || []),
        visited: body.visited ? clean.visited : (attempt.visited || []),
      };
      const g = sscGrade({ ...attempt, responses: merged.responses, time_spent: merged.time_spent }, qs);
      const clientUsed = Object.values(merged.time_spent || {}).reduce((s, v) => s + (Number(v) || 0), 0);
      const wallUsed = Math.max(0, Math.round((Date.now() - new Date(attempt.started_at).getTime()) / 1000));
      const summary = { ...(attempt.summary || {}), bySubject: g.bySubject, byChapter: g.byChapter, review: g.review, timeUsedSeconds: clientUsed > 0 ? clientUsed : wallUsed };
      const patch = {
        status: "SUBMITTED", submitted_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        responses: merged.responses, marked: merged.marked, visited: merged.visited, time_spent: merged.time_spent,
        score: g.score, max_score: g.maxScore, correct_count: g.correct, incorrect_count: g.incorrect,
        skipped_count: g.skipped, accuracy: g.accuracy, negative_marks: g.negativeMarks, summary,
      };
      const r = await db("ssc_attempts?" + eq("id", attempt.id), { method: "PATCH", prefer: "return=representation", body: patch });
      if (!r.ok) throw new ApiError(500, "Could not submit attempt");
      return json({ attempt: sscAttemptJson(r.data[0]), questions: qs.map((q) => sscQuestionJson(q, true)), results: g.review, bookmarkedIds: await sscBookmarkedIds(user.userId, attempt.question_ids || []) });
    }
    if (a === "ssc" && b === "bookmarks" && parts.length === 2 && method === "GET") {
      const bms = await rows("ssc_bookmarks?select=*&" + eq("user_id", user.userId) + "&order=id.desc&limit=10000");
      const qs = await sscMaterialize(bms.map((x) => x.question_id));
      const byId = new Map(qs.map((q) => [q.id, q]));
      return json(bms.filter((x) => byId.has(x.question_id)).map((x) => ({ questionId: x.question_id, createdAt: x.created_at, question: sscQuestionJson(byId.get(x.question_id), false) })));
    }
    if (a === "ssc" && b === "bookmarks" && parts.length === 2 && method === "POST") {
      const body = await parseBody(req);
      const qid = toId(body.questionId);
      if (!qid) throw new ApiError(400, "questionId is required");
      if (!(await one("ssc_questions?select=id&" + eq("id", qid)))) throw new ApiError(404, "Question not found: " + qid);
      const r = await db("ssc_bookmarks", { method: "POST", prefer: "resolution=ignore-duplicates,return=representation", body: { user_id: user.userId, question_id: qid } });
      if (!r.ok) throw new ApiError(500, "Could not save bookmark");
      return json({ questionId: qid, bookmarked: true }, 201);
    }
    if (a === "ssc" && b === "bookmarks" && toId(c) && parts.length === 3 && method === "DELETE") {
      const r = await db("ssc_bookmarks?" + eq("user_id", user.userId) + "&" + eq("question_id", toId(c)), { method: "DELETE" });
      if (!r.ok) throw new ApiError(500, "Could not remove bookmark");
      return new Response(null, { status: 204, headers: CORS });
    }
    if (a === "ssc" && b === "stats" && parts.length === 2 && method === "GET") {
      const mine = await rows("ssc_attempts?select=*&" + eq("user_id", user.userId) + "&order=started_at.desc&limit=200");
      const submitted = mine.filter((x) => x.status === "SUBMITTED");
      const inProgress = mine.filter((x) => x.status === "IN_PROGRESS");
      const avg = submitted.length ? Math.round((submitted.reduce((s, x) => s + (Number(x.accuracy) || 0), 0) / submitted.length) * 100) / 100 : null;
      const agg = new Map();
      for (const x of submitted) for (const [ch, v] of Object.entries(x.summary?.byChapter || {})) {
        const cur = agg.get(ch) || { attempted: 0, correct: 0 };
        cur.attempted += v.attempted || 0; cur.correct += v.correct || 0;
        agg.set(ch, cur);
      }
      const weakChapters = [...agg.entries()]
        .filter(([, w]) => w.attempted >= 3)
        .map(([key, w]) => { const [subject, chapter] = key.split(" · "); return { subject: subject || "", chapter: chapter || key, attempted: w.attempted, correct: w.correct, accuracy: Math.round((w.correct * 10000) / Math.max(1, w.attempted)) / 100 }; })
        .filter((w) => w.accuracy < 60)
        .sort((x, y) => x.accuracy - y.accuracy)
        .slice(0, 8);
      return json({
        totalAttempts: mine.length, submittedAttempts: submitted.length, inProgressAttempts: inProgress.length,
        averageAccuracy: avg,
        totalCorrect: submitted.reduce((s, x) => s + (x.correct_count || 0), 0),
        totalIncorrect: submitted.reduce((s, x) => s + (x.incorrect_count || 0), 0),
        totalSkipped: submitted.reduce((s, x) => s + (x.skipped_count || 0), 0),
        bookmarkCount: await countRows("ssc_bookmarks?select=id&" + eq("user_id", user.userId)),
        inProgress: inProgress.map((x) => ({ id: x.id, title: x.title, examCode: x.exam_code, testKind: x.test_kind, mode: x.mode, totalQuestions: x.total_questions, startedAt: x.started_at })),
        recent: submitted.slice(0, 10).map(sscAttemptJson),
        weakChapters,
      });
    }
    if (a === "ssc" && b === "admin" && c === "stats" && parts.length === 3 && method === "GET") {
      requireRole(user, "ROLE_ADMIN");
      const allQ = await rows("ssc_questions?select=subject,verification_status&limit=10000");
      const bySubject = {}, byVerification = {};
      for (const q of allQ) { bySubject[q.subject] = (bySubject[q.subject] || 0) + 1; byVerification[q.verification_status] = (byVerification[q.verification_status] || 0) + 1; }
      return json({
        totalQuestions: allQ.length, bySubject, byVerification,
        totalAttempts: await countRows("ssc_attempts?select=id"),
        submittedAttempts: await countRows("ssc_attempts?select=id&" + eq("status", "SUBMITTED")),
      });
    }
    if (a === "ssc" && b === "admin" && c === "questions" && parts.length === 3 && method === "GET") {
      requireRole(user, "ROLE_ADMIN");
      const page = Math.max(1, toId(url.searchParams.get("page")) || 1);
      const pageSize = Math.min(200, Math.max(1, toId(url.searchParams.get("pageSize")) || 50));
      let f = "";
      const subj = url.searchParams.get("subject"), chap = url.searchParams.get("chapter"), ver = url.searchParams.get("verification");
      if (subj) f += "&" + eq("subject", subj);
      if (chap) f += "&" + eq("chapter", chap);
      if (ver) f += "&" + eq("verification_status", ver);
      const total = await countRows("ssc_questions?select=id" + f);
      const list = await rows("ssc_questions?select=*&order=id.desc&limit=" + pageSize + "&offset=" + ((page - 1) * pageSize) + f);
      return json({ total, page, pageSize, questions: list.map((q) => sscQuestionJson(q, true)) });
    }
    if (a === "ssc" && b === "admin" && c === "questions" && parts.length === 3 && method === "POST") {
      requireRole(user, "ROLE_ADMIN");
      const body = await parseBody(req);
      const built = sscQuestionRow(body);
      if (built.error) throw new ApiError(400, built.error);
      const hash = await sscContentHash(built.row.prompt_en);
      if (await one("ssc_questions?select=id&" + eq("content_hash", hash))) throw new ApiError(409, "An identical question already exists (duplicate content hash)");
      const r = await db("ssc_questions", { method: "POST", prefer: "return=representation", body: { ...built.row, content_hash: hash } });
      if (!r.ok) throw new ApiError(500, "Could not create question");
      return json(sscQuestionJson(r.data[0], true), 201);
    }
    if (a === "ssc" && b === "admin" && c === "questions" && parts[3] === "import" && parts.length === 4 && method === "POST") {
      requireRole(user, "ROLE_ADMIN");
      const body = await parseBody(req);
      const items = Array.isArray(body.questions) ? body.questions : (Array.isArray(body) ? body : null);
      if (!items) throw new ApiError(400, "Send { questions: [...] }");
      const errors = [], prepared = [], seenHashes = new Set();
      for (let i = 0; i < items.length; i++) {
        const built = sscQuestionRow(items[i] || {});
        if (built.error) { errors.push({ index: i, message: built.error }); continue; }
        const hash = await sscContentHash(built.row.prompt_en);
        if (seenHashes.has(hash)) { errors.push({ index: i, message: "duplicate within payload" }); continue; }
        seenHashes.add(hash);
        prepared.push({ ...built.row, content_hash: hash });
      }
      if (!prepared.length) return json({ inserted: 0, skipped: errors.length, errors });
      const existing = await rows("ssc_questions?select=content_hash&content_hash=in.(" + prepared.map((r) => '"' + r.content_hash + '"').join(",") + ")&limit=10000");
      const existingSet = new Set(existing.map((r) => r.content_hash));
      const fresh = prepared.filter((r) => !existingSet.has(r.content_hash));
      const skippedExisting = prepared.length - fresh.length;
      let inserted = 0;
      if (fresh.length) {
        const r = await db("ssc_questions", { method: "POST", prefer: "return=representation", body: fresh });
        if (!r.ok) throw new ApiError(500, "Bulk insert failed");
        inserted = r.data.length;
      }
      return json({ inserted, skipped: skippedExisting + errors.length, errors });
    }
    if (a === "ssc" && b === "admin" && c === "questions" && toId(parts[3]) && parts.length === 4 && method === "POST") {
      requireRole(user, "ROLE_ADMIN");
      const id = toId(parts[3]);
      const body = await parseBody(req);
      const status = String(body.verificationStatus || body.verification_status || "").toUpperCase();
      if (!SSC_VERIF.includes(status)) throw new ApiError(400, "verificationStatus must be one of " + SSC_VERIF.join(", "));
      const r = await db("ssc_questions?" + eq("id", id), { method: "PATCH", prefer: "return=representation", body: { verification_status: status } });
      if (!r.ok || !r.data.length) throw new ApiError(404, "Question not found: " + id);
      return json(sscQuestionJson(r.data[0], true));
    }
    if (a === "ssc" && b === "admin" && c === "questions" && toId(parts[3]) && parts.length === 4 && method === "DELETE") {
      requireRole(user, "ROLE_ADMIN");
      const r = await db("ssc_questions?" + eq("id", toId(parts[3])), { method: "DELETE" });
      if (!r.ok) throw new ApiError(409, "Could not delete question (it may be referenced by attempts or bookmarks)");
      return new Response(null, { status: 204, headers: CORS });
    }

    throw new ApiError(404, "Route not found: " + method + " /" + parts.join("/"));
  } catch (e) {
    if (e instanceof ApiError) return errorBody(e.status, e.message);
    console.error(e);
    return errorBody(500, "An unexpected error occurred", [String((e && e.message) || e)]);
  }
});
