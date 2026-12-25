# 📚 LearnHub — Learning Management System

A full-stack LMS for a coaching institute that teaches **Java**, **JavaScript** and **DSA**.
This repository contains the complete backend (Spring Boot 3.5 / Java 21), the database
schema + seed data, a responsive vanilla-JS frontend, JUnit/Mockito tests, a Postman
collection, and pushes to the connected toolchain (Google Workspace, Linear, Supabase, Notion).

---

## 1. Tech stack

| Layer        | Choice |
|--------------|--------|
| Language     | Java 21 |
| Framework    | Spring Boot 3.5.5 (Web, Data JPA, Security, Validation) |
| API docs     | springdoc-openapi 2.8 (`/v3/api-docs`, `/swagger-ui.html`) |
| Security     | Spring Security + stateless **JWT** (jjwt 0.12, HS256) + BCrypt + `@PreAuthorize` RBAC |
| Persistence  | Spring Data JPA, Hibernate |
| Database     | MySQL 8 **or** Supabase Postgres 17 (ANSI-compatible DDL) |
| Build        | Maven (`pom.xml`) |
| Frontend     | HTML5 + CSS3 + vanilla JS (`src/main/resources/static`) |
| Tests        | JUnit 5 + Mockito |

---

## 2. Architecture

```
Browser (static SPA)
   │  Bearer JWT
   ▼
Spring Security  ──►  JwtAuthenticationFilter  ──►  SecurityContext(UserPrincipal)
   │
   ▼
Controllers (Auth, Course, Enrollment, Quiz, Admin)
   │  @PreAuthorize("hasRole('...')")
   ▼
Services (business logic, grading)  ──►  Repositories (JPA)
   │                                        │
   ▼                                        ▼
GlobalExceptionHandler (@RestControllerAdvice)      PostgreSQL / MySQL
```

* **No `open-in-view`** (disabled in `application.yml`) — sessions are closed at the service boundary.
* **N+1 avoidance** — batch finder methods, `countBy…` queries, and `findAllById` + in-memory mapping instead of lazy loops.
* **User identity is always derived from the JWT principal**, never trusted from the request body (see controllers).

---

## 3. Database — 8 core tables + 4 SSC tables

`users · courses · lessons · enrollments · lesson_progress · quizzes · questions · quiz_attempts`

All relationships use foreign keys with `ON DELETE CASCADE` (children) or `ON DELETE RESTRICT`
(instructor) and carry secondary indexes. Enums are stored as `VARCHAR` with `CHECK` constraints
for portability across MySQL 8 and Postgres. DDL lives in `src/main/resources/schema.sql`;
seed data in `sample_data.sql`.

| Table | Purpose | Key FK |
|-------|---------|--------|
| `users` | students + admins (BCrypt hash) | — |
| `courses` | JAVA / JAVASCRIPT / DSA, published flag | `instructor_id → users` (RESTRICT) |
| `lessons` | ordered children of a course | `course_id → courses` (CASCADE) |
| `enrollments` | student → course | `user_id → users`, `course_id → courses` (CASCADE) |
| `lesson_progress` | per enrollment/lesson | `enrollment_id`, `lesson_id` (CASCADE) |
| `quizzes` | per course | `course_id → courses` (CASCADE) |
| `questions` | per quiz (A–D, correct option) | `quiz_id → quizzes` (CASCADE) |
| `quiz_attempts` | a student's graded attempt | `user_id`, `quiz_id`, `enrollment_id` (CASCADE) |

> **MySQL 8 note:** apply the substitutions listed at the bottom of `schema.sql`
> (`BIGSERIAL`→`BIGINT AUTO_INCREMENT`, `TIMESTAMPTZ`→`DATETIME`, append `ENGINE=InnoDB …`).

---

## 4. Running locally

```bash
# 1. Configure secrets & DB via environment (NEVER hard-code)
export LH_JWT_SECRET="a-very-long-random-secret-at-least-32-bytes-for-hs256"
export LH_DB_URL="jdbc:mysql://localhost:3306/learnhub"
export LH_DB_USERNAME=root
export LH_DB_PASSWORD=root
export LH_CORS_ORIGINS="http://localhost:5500,http://localhost:3000"

# 2. Build & run (schema.sql + sample_data.sql run automatically)
mvn spring-boot:run

# 3. Docs
open http://localhost:8080/swagger-ui.html
```

Pre-loaded student accounts (password = **`password`**):

| Email | Role |
|-------|------|
| `xpdev3039@gmail.com` | ROLE_ADMIN |
| `aarav@learnhub.com`, `diya@learnhub.com`, `rohan@learnhub.com` | ROLE_STUDENT |

> **Administrator password:** the seeded administrator has a disabled placeholder password hash in `sample_data.sql` — no admin credential is stored in this repo. Set a real BCrypt password hash in your database before first admin login (see the comment at the top of `sample_data.sql`). In the live Supabase deployment, the admin password was set directly in the database.

### Troubleshooting: "HTTP 404" on login

A 404 on login does **not** mean the password is wrong (a wrong password returns **401** from the backend) — it means the request never reached Spring Boot. By default the SPA calls same-origin `POST /api/auth/login`, which works when Spring Boot itself serves the page at **http://localhost:8080**.

The Vercel deployment serves only the static frontend (`src/main/resources/static`); Java/Spring Boot cannot run on Vercel, so `/api/...` there returns 404. To log in:

1. **Local full-stack (recommended):** run the backend with `mvn spring-boot:run` (set `LH_DB_URL`/`LH_DB_USERNAME`/`LH_DB_PASSWORD` to your Supabase Postgres database and `LH_JWT_SECRET` to a long random secret), then open **http://localhost:8080** — not the Vercel URL — and log in with the admin credentials. (On a freshly seeded local DB, first set the admin password hash as described at the top of `sample_data.sql`.)
2. **Host the backend separately:** this repo is deploy-ready — a `Dockerfile` and a Render Blueprint (`render.yaml`) are included, and the backend reads `$PORT`, infers its DB driver from the JDBC URL, and skips reseeding a populated DB when `LH_SQL_INIT_MODE=never` (pre-set in `render.yaml`). Deploy it (Render/Railway) with `LH_DB_URL`/`LH_DB_USERNAME`/`LH_DB_PASSWORD`/`LH_JWT_SECRET` set (see `.env.example`), then on the Vercel page enter the backend URL in **Backend API URL** and save, or append `?api=https://your-backend.example.com` to the page URL once. Full step-by-step instructions: **[DEPLOYMENT.md](DEPLOYMENT.md)**. Note: the currently deployed site defaults to the equivalent Supabase Edge Functions API (`supabase/functions/api`) on `*.vercel.app`, so login works without separately hosting Java.

---

## 5. Frontend experience

The SPA in `src/main/resources/static` (`index.html` + `styles.css` + `app.js`, zero build
step, works served by Spring Boot, Vercel static hosting, or any static file server) is
designed as an **interactive textbook for programmers**:

- **Identity** — warm paper + ink editorial theme: Fraunces serif display type, Inter body
  text, JetBrains Mono for code (all OFL-licensed, loaded from Google Fonts), burnt-orange
  accent with deep-teal secondary, and a custom-generated hero illustration
  (`assets/hero.jpg`: an open book with code rising from its pages).
- **Light & dark themes** — chosen before first paint from `localStorage`
  (`lh_theme`), falling back to `prefers-color-scheme`; toggle in the top bar.
- **Landing + auth** — a first-time learner meets the value proposition and original
  illustration first, with login/register alongside and a one-click demo-student fill.
- **Public catalogue** — `GET /api/courses`, `GET /api/courses/{id}` and
  `GET /api/courses/{id}/lessons` are readable without an account (published courses only;
  admins still see drafts). Anyone can browse, search, filter by category
  (Java / JavaScript / DSA), sort, and **preview chapters** before signing up.
- **Chapter reader ("My Learning")** — lessons open as book chapters: sticky chapter index
  with per-chapter status, scroll-progress hairline, drop-cap lead paragraph, rich lesson
  typography (headings, lists, key-idea callouts, code blocks with copy buttons — rendered
  safely from the plain-text lesson content), reading-time estimates, adjustable text size,
  a progress slider + status segmented control, prev/next chapter navigation (also ←/→
  keys), and automatic resume at the first unfinished chapter.
- **Quiz runner** — one question at a time with a progress bar, answered-question dots,
  guarded submit (unanswered questions are surfaced, not silently graded), an animated
  score ring, and a full review showing your answer vs. the correct one per question.
- **Admin insights** — platform statistics plus every student's reading progress
  (per-course and per-lesson) and quiz attempts, with student search.
- **Adaptive layouts** — desktop three-zone shell collapses to a two-pane reader on
  tablets and a bottom tab bar + off-canvas chapter drawer on phones (genuinely different
  layouts, not just scaled-down desktop). Accessibility: skip link, focus-visible rings,
  ARIA labels/live toast region, keyboard-operable controls, and
  `prefers-reduced-motion` support.

## 6. REST API (summary)

Base path `/api`. All requests except `/api/auth/**` need `Authorization: Bearer <jwt>`.

| Method | Path | Role | Description |
|--------|------|------|-------------|
| POST | `/auth/register` | public | register a student |
| POST | `/auth/login` | public | get JWT |
| GET  | `/auth/me` | any | current user |
| GET  | `/courses` | public | list (published for all, all for admin) |
| GET  | `/courses/{id}` | public | course detail |
| POST | `/courses` | ADMIN | create course |
| PUT  | `/courses/{id}` | ADMIN | update |
| DELETE | `/courses/{id}` | ADMIN | delete (cascades) |
| GET  | `/courses/{id}/lessons` | public | ordered lessons |
| POST | `/courses/{id}/lessons` | ADMIN | add lesson |
| POST | `/enrollments` | STUDENT | enroll (body = courseId) |
| GET  | `/enrollments/me` | STUDENT | my enrollments + progress % |
| GET  | `/enrollments/{id}/progress` | owner/admin | lesson progress |
| POST | `/enrollments/{id}/progress?lessonId=` | STUDENT | update progress |
| GET  | `/quizzes/course/{courseId}` | public | quiz preview (no answers) |
| GET  | `/quizzes/{id}` | any | quiz (answers only for admin) |
| POST | `/quizzes/{id}/attempts` | STUDENT | start attempt |
| POST | `/quizzes/{id}/attempts/submit` | STUDENT | submit + auto-grade |
| GET  | `/quizzes/attempts/me` | STUDENT | my attempts |
| GET  | `/admin/stats` | ADMIN | platform stats |

**Uniform error envelope** (status 400/401/403/404/409 + 500):

```json
{ "status": 404, "error": "Not Found", "message": "Course not found: 1",
  "timestamp": "2025-...", "details": null }
```

---

## 7. SSC Mock Test Centre

Alongside the courses, LearnHub includes an **SSC exam-preparation & mock-test
centre** for 8 Staff Selection Commission exams (CGL, CHSL, MTS/Havaldar, GD
Constable, CPO, JE, Stenographer, Selection Post):

* **Pattern-faithful mocks** — each paper's duration, marking (+/−), section
  sizes and sectional timers come from a JSON config (`ssc_exams.config`,
  admin-editable via `PUT /api/ssc/exams/{code}`); grading snapshots the
  config at attempt creation.
* **Custom tests** — by exam / subject / chapter / topic / difficulty, in EXAM
  mode (answers hidden, like the real CBT) or PRACTICE mode (instant reveal +
  explanations); plus *incorrect-question* re-attempts and *bookmark* practice.
* **CBT simulator** — countdown (+ sectional) timers, question palette
  (answered / marked / not-visited), mark-for-review, per-question timing,
  autosaved progress with resume.
* **Server-side grading & analytics** — scores computed on the server;
  per-subject/per-chapter breakdowns and **weak chapters** (≥3 attempted,
  <60% accuracy); full attempt history.
* **Admin bank tooling** — stats, filtered question browser, single/bulk
  import with SHA-256 dedupe, verification workflow.

**Question bank (honest numbers):** 75 authored-original questions (44 Easy /
27 Medium / 4 Hard; 17 with Hindi prompts) — **0 previous-year questions
imported**. Licence-less GitHub mirrors were examined and excluded; growth
happens only through licensed/official sources recorded per question. The
"50,000-question" figure is a target, not a current count.

Details: `SSC_MASTER_PLAN.md` · `SOURCE_REGISTRY.md` · `QUESTION_BANK_REPORT.md`
· `EXAM_PATTERN_REGISTRY.md` · `IMPLEMENTATION_PROGRESS.md` ·
`VERIFICATION_REPORT.md`. Live API: Supabase Edge Function `api` (v6) +
Java parity (`SscController`).

---

## 8. Testing

```bash
mvn test
```

* `QuizGraderTest` — pure grading logic (percentage, pass/fail, case-insensitive, missing answers).
* `CourseServiceTest`, `EnrollmentServiceTest`, `AuthServiceTest`, `QuizServiceTest` —
  service-layer behaviour with Mockito-mocked repositories (RBAC, duplicate prevention,
  auto-completion of an enrollment when all lessons are done).

---

## 9. Project & deliverables

* **Backend source** — `src/main/java/com/learnhub/{config,controller,dto,entity,exception,repository,service}`
* **DB** — `src/main/resources/{schema.sql,sample_data.sql}`
* **Frontend** — `src/main/resources/static/{index.html,styles.css,app.js}`
* **Tests** — `src/test/java/com/learnhub/service/*Test.java`
* **Postman** — `postman/LearnHub.postman_collection.json` (login auto-captures the JWT)
* **Docs / planning** — pushed to Google Drive, Docs, Sheets, Slides, Linear, Notion, Supabase (see connectors).

### Connector coverage
Google Drive (folder + artifacts), Google Docs (spec, API ref, schema/ER, interview Q&A),
Google Sheets (multi-tab sample data), Google Slides (overview deck), Linear (project +
W1–W8 milestones + epics/labels + tickets), Supabase (schema + seed + JOIN verification),
Notion (mirror page), Dropbox (mirror), Google Calendar (kickoff event).

> **Figma note:** the connected Figma connector only exposes file-commenting / webhook tooling
> (no file-creation API), so wireframes are delivered as a dedicated Google Doc and embedded in
> the Slides deck rather than as native Figma files.
```


## SSC Mock Test Centre — bilingual update (2026-12-25)

The SSC centre now holds **1,628 questions** (1,575 LearnHub-authored originals +
53 verified MIT-licensed imports; 0 PYQs) and is **fully bilingual**: every
non-English question has Hindi prompt, options and explanation (English
section stays English-only per SSC rules), with instant **EN / हिन्दी /
EN + हिन्दी** switching inside the CBT simulator and result review (default
EN+हिन्दी, preference remembered, selected answers never lost on switch).
Question counts, coverage tables and source/licence decisions are tracked in
`QUESTION_BANK_REPORT.md`, `BILINGUAL_COVERAGE_REPORT.md` and
`SOURCE_REGISTRY.md`; growth continues past the 500-question milestone (525/500 — M1 crossed in cycle 4, 2026-12-25).
