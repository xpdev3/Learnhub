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
- Hindi coverage toward fully bilingual (currently 17/75 prompts).
- Previous-year paper view once OFFICIAL_PYQ imports land.
- Rank / predictor analytics once attempt volume justifies it.
