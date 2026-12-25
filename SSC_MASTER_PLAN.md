# SSC Master Plan — LearnHub Exam Preparation & Mock Test Centre

*Status: implemented (PR #9, 2026-12-25). Companion docs: `SOURCE_REGISTRY.md` ·
`QUESTION_BANK_REPORT.md` · `EXAM_PATTERN_REGISTRY.md` · `IMPLEMENTATION_PROGRESS.md` ·
`VERIFICATION_REPORT.md`.*

## Vision

Grow LearnHub from a course LMS into a dual-purpose platform: the existing
Java / JavaScript / DSA courses stay exactly as they are, and a new **SSC Exam
Preparation & Mock Test Centre** serves aspirants of Staff Selection Commission
exams (CGL, CHSL, MTS/Havaldar, GD Constable, CPO, JE, Stenographer, Selection
Post) with pattern-faithful mock tests, a provenance-tracked question bank, a
realistic CBT simulator, and weak-area analytics.

## Pillars (shipped in PR #9 unless marked roadmap)

1. **Exam pattern registry** — 8 exams; every paper's duration, marks/question,
   negative marking, section sizes and sectional timers are stored as JSON
   config in `ssc_exams.config`, editable by admins. → `EXAM_PATTERN_REGISTRY.md`
2. **Question bank with provenance** — every question carries subject / chapter /
   topic / difficulty, 4 options, answer, English explanation, optional Hindi
   prompt & explanation, and full sourcing metadata (`source_type`, `source_ref`,
   `source_url`, `licence`, `exam_year`, `shift`, `verification_status`). Only
   `AUTHORED` / `VERIFIED` questions are ever served. → `QUESTION_BANK_REPORT.md`,
   `SOURCE_REGISTRY.md`
3. **CBT simulator** — countdown timer (+ sectional timers where configured),
   question palette (answered / not answered / marked / not visited),
   mark-for-review, per-question time tracking, autosaved progress (resume
   where you left off), confirm-before-submit.
4. **Test builder** — full-length MOCK per registered pattern; CUSTOM tests by
   exam / subject / chapter / topic / difficulty; INCORRECT (re-attempt your
   mistakes); BOOKMARK practice. EXAM mode hides answers; PRACTICE mode reveals
   and explains immediately.
5. **Server-side grading & analytics** — grading happens on the server from the
   stored attempt snapshot; per-subject and per-chapter breakdowns; **weak
   chapters** = ≥3 attempted and <60% accuracy across submitted attempts.
6. **Admin tooling** — bank stats, paged/filterable question browser, single +
   bulk import with SHA-256 content-hash dedupe, verification workflow
   (VERIFIED / AUTHORED / UNVERIFIED / DISPUTED), exam-pattern editing.

## Architecture

- **Production today:** Supabase Edge Function `api` (v6 ACTIVE) + Postgres
  (service-role only; all data access goes through the function).
- **Java parity:** `SscController` / `SscService` mirror every Edge route 1:1
  for self-hosted Spring Boot deployments.
- **Frontend:** SPA views `#view-ssc` (centre), `#view-ssc-run` (simulator),
  `#view-ssc-result` inside the existing app — no new pages, no framework change.

## Non-negotiables

- **Licence-first:** no dataset is imported or redistributed without a licence
  that permits it (see `SOURCE_REGISTRY.md`). Licence-less GitHub mirrors were
  examined and excluded.
- **No fake PYQs:** a question is labelled previous-year only with a recorded
  official/documented source; memory-based material is labelled as such and
  stays out of EXAM sampling until verified.
- **Honest counts:** bank size is whatever `count(*)` says. The often-quoted
  "50,000 questions" is a *target* gated on licensed imports + verification —
  it is **not** claimed until the rows exist.
- **No regressions:** existing courses / quizzes / admin flows are untouched
  and covered by a regression harness.

## Roadmap

- Grow the bank chapter-by-chapter (authored originals first, then licensed
  PYQ imports with verification burn-down).
- Hindi coverage toward fully bilingual — **done in cycle 2 (2026-12-25)**: 100% of eligible prompts/options and 100% of explanations in Hindi; see `BILINGUAL_COVERAGE_REPORT.md`.
- Previous-year paper view once OFFICIAL_PYQ imports land.
- Rank / predictor analytics once attempt volume justifies it.

## Cycle 2 update — bilingual expansion (2026-12-25)

- **Bank 75 -> 227** (M1 milestone = 500, in progress): +99 authored originals (v2/v3 sets),
  +53 verified MIT imports (`quizApp-bil5`, see
  `SOURCE_REGISTRY.md`). 174 AUTHORED + 53 VERIFIED; still **0 PYQs**.
- **Fully bilingual**: options_hi column end-to-end (live DB, Edge, Java),
  EN/HI/BOTH simulator + review modes with instant switching (default BOTH),
  English section forced EN. Coverage table: `BILINGUAL_COVERAGE_REPORT.md`.
- **Import pipeline v1** at `tools/ssc_import/import_questions.py`
  (JSON/CSV -> validated, hash-deduped SQL + quarantine report; PDF mode is
  extraction-for-review only). Smoke-tested.
- **Pattern corrections in live DB**: MTS Session-2 English = 25; CGL Tier-II
  Papers II (Statistics) and III (General Studies) added to config.
- **Still owed**: real-browser visual pass; Java compile in CI (no JDK in
  sandbox); bank growth 227 -> 500 (M1) via further authored sets + licensed
  imports (Aptitude-API harvest deferred — host unreachable from sandbox).

## Cycle 3 update — bank growth (2026-12-25)

- **Bank 227 -> 386** (M1 = 500: **77%**, 114 to go): authored v4 sets only —
  Quant +48, Reasoning +44, English +28, Computer +13, Statistics +8,
  Technical +10, GA +8 (160 intended, 159 net; 1 content-hash duplicate
  skipped, verified). 333 AUTHORED + 53 VERIFIED; still **0 PYQs**.
- Difficulty rebalanced toward Medium/Hard: E178 / M172 / H36 overall
  (Hard was 17 at 227).
- Bilingual coverage unchanged at 100% (334/334 eligible prompts+options,
  386/386 explanations) — new rows authored bilingually at insert.
- JE depth note: TECHNICAL now 15 (still far below the 150-question JE
  CBT-1 section; those mocks run short until it grows — tracked honestly).
- Remaining to M1: ~114 questions. Next: more authored sets (Quant,
  Reasoning, Technical, Statistics depth), then licensed imports when
  reachable (Aptitude-API still deferred — sandbox cannot reach the host).

## Cycle 4 update — M1 crossed (2026-12-25)

- **Bank 386 -> 525** (M1 = 500: **105%**, crossed with +25 buffer): authored
  v5 sets only — Quant +24, Reasoning +24, English +20, GA +20, Computer +12,
  Statistics +14, Technical +25 (140 intended, 139 net; 1 content-hash
  duplicate skipped — a GA prompt already in bank). 472 AUTHORED + 53
  VERIFIED; still **0 PYQs**.
- Difficulty now E233 / M236 / H56 overall.
- Bilingual coverage holds at 100% (453/453 eligible prompts+options,
  525/525 explanations) — v5 rows authored bilingually at insert.
- Depth: TECHNICAL 40 (JE CBT-1 section needs 150 — those mocks still run
  short), STATISTICS 30 (CGL Paper-II needs 100), COMPUTER 36. Next growth
  targets those sections, then licensed PYQ imports when a reachable
  permissive source appears.

## Cycle 5 update — 1,000+ in a single pass (2026-12-25)

- **Bank 525 -> 1,628** (M1 = 500: **326%**): authored v6 sets only —
  Quant +328, Reasoning +246, English +160, GA +113, Computer +77,
  Statistics +70, Technical +109 (1,118 intended, 1,103 net; 15
  content-hash duplicates skipped). 1,575 AUTHORED + 53 VERIFIED; still
  **0 PYQs**.
- Difficulty now E702 / M835 / H91 overall.
- Bilingual coverage holds at 100% (1,396/1,396 eligible prompts+options,
  1,628/1,628 explanations) — v6 rows authored bilingually at insert,
  English section English-only by design.
- Depth: STATISTICS 100 = CGL Paper-II section size met; TECHNICAL 149
  (JE CBT-1 needs 150 — one hash-duplicate short, those mocks effectively
  full-length now); COMPUTER 113. Remaining fidelity bottleneck is
  per-chapter depth inside long mocks, not section totals. Next: licensed
  PYQ imports when a reachable permissive source appears (Aptitude-API
  harvest still deferred — sandbox cannot reach the host), plus chapter-
  wise authored sets for thin topics.
