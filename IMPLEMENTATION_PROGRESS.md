# Implementation Progress — SSC Mock Test Centre

*Branch `arena/dedf1d3e-learnhub` → PR #9 (base `main` @ `2dcabd9`, PR #8 merge).
Date: 2026-12-25.*

## Done

- [x] **DB** — Supabase migration `create_ssc_mock_test_centre`: `ssc_exams`
  (8 rows), `ssc_questions`, `ssc_attempts`, `ssc_bookmarks` + indexes;
  service-role grants; 59 `ssc_%` columns re-verified.
- [x] **Bank v1** — 75 authored originals seeded & count-verified
  (see `QUESTION_BANK_REPORT.md`).
- [x] **Edge API** — SSC routes in `supabase/functions/api/index.ts`; deployed
  **v6 ACTIVE** (`verify_jwt: false`). A corrupted first deploy (v5) was caught
  by read-back and replaced with a clean redeploy — see `VERIFICATION_REPORT.md`.
- [x] **Java parity** — `SscExam` / `SscQuestion` / `SscAttempt` / `SscBookmark`
  entities, repositories, 8 request + 10 response DTO records, `SscService`,
  `SscController` (`/api/ssc/**`, admin endpoints `@PreAuthorize`); SSC DDL
  appended to `schema.sql` for fresh installs.
  *(Not compiled — no JDK in the sandbox; CI/manual Maven pending.)*
- [x] **Frontend** — `#view-ssc` centre (resume banner, stats, exam cards, test
  builder, weak chapters, history, admin import), `#view-ssc-run` simulator
  (timer, palette, mark/visit, autosave, confirm modal), `#view-ssc-result`
  (score, breakdowns, review). Existing views untouched.
- [x] **Tests** — Edge harness 28/28, jsdom UI 30/30, regression 10/10;
  `node --check` clean. Details in `VERIFICATION_REPORT.md`.
- [x] **Docs** — this set + README §7.

## Pending / known limits

- [ ] Real-browser visual verification (sandbox has no Chromium — jsdom covers
  DOM behaviour only). User step: hard-refresh production and open the SSC tab.
- [ ] Java compile (`mvn -DskipTests compile`) in CI or a JDK environment.
- [ ] Bank depth: HARD questions only 4/75; Hindi prompts missing for most
  ENGLISH / TECHNICAL; TECHNICAL section only 3 questions (JE/STENO mocks will
  be short until it grows).
- [ ] Vercel production deploy follows the PR #9 merge to `main` (auto-deploy;
  deployment state checked via the Vercel connector at merge time).

## Cycle 2 (2026-12-25) — bilingual expansion

- [x] **Bank 227** — authored v2 (39 net new of 40; 1 hash-dup skipped) + v3
  (36 net new; 4 prompts already in bank deduped by content-hash), plus 53
  verified MIT imports; 227 live `count(*)` verified — see
  `QUESTION_BANK_REPORT.md`.
- [x] **Hindi 100%** — `options_hi` added everywhere; original 75 completed
  (prompts, refined Hindi options, all explanations); 3-mode EN/HI/BOTH in
  simulator + result review, fullscreen + instructions hooks, persisted
  preference. Tests: jsdom language suite **27/27**, `node --check` clean.
- [x] **Java/Edge parity** — `optionsHi` in entity, DTOs, service, `schema.sql`
  and Edge JSON in/out; fixed latent `getPromptHi` missing-parens bug.
  Deploy: Edge v7 + Vercel with this cycle's PR. *(Java still uncompiled —
  no JDK in sandbox.)*
- [x] **Import pipeline v1** — `tools/ssc_import/import_questions.py`
  (validated JSON/CSV -> SQL + quarantine report; smoke test passed).
- [ ] Real-browser visual verification (still no browser in sandbox).
- [ ] Bank growth 227 -> 500 (M1): more authored sets; Aptitude-API (MIT)
  harvest deferred (host unreachable from sandbox — curl/fetch both fail).

## Cycle 3 (2026-12-25) — authored bank growth

- [x] **Bank 386** — v4 authored sets (+159 net of 160 intended; 1 hash-dup
  skipped: computer input-device prompt already in bank). No code changes;
  Edge v7 and frontend unchanged from cycle 2.
- [x] **Coverage holds** — SQL-verified 334/334 eligible prompt_hi/options_hi,
  386/386 explanation_hi, 52/52 English EN-only.
- [x] **Self-review catch** — one malformed spelling distractor option in a
  v4 English row (id 416) was spotted on review and corrected in place;
  answer key unaffected.
- [ ] 114 questions remain to M1=500 (see `SSC_MASTER_PLAN.md`).
- [ ] Real-browser check + Java compile still owed (sandbox limits unchanged).

## Cycle 4 (2026-12-25) — M1=500 crossed

- [x] **Bank 525** — v5 authored sets (+139 net of 140 intended; 1 hash-dup
  skipped: a GA prompt already in bank; sequence gap at id 480). 472
  AUTHORED + 53 VERIFIED; **M1=500 crossed** (525/500, +25 buffer). See
  `QUESTION_BANK_REPORT.md`.
- [x] **Depth** — TECHNICAL 15→40, STATISTICS 16→30, COMPUTER 24→36,
  ENGLISH 52→72. TECHNICAL/STATISTICS still below JE (150) / CGL Paper-II
  (100) section sizes — those mocks still run short (tracked honestly).
- [x] **Coverage holds** — SQL-verified 453/453 eligible prompt_hi/options_hi,
  525/525 explanation_hi, 72/72 English EN-only.
- [x] **Self-review catch** — one colour-theory item (id 534) listed green
  among options, making "primary colour" ambiguous; corrected in place
  (green → pink distractor); answer key unaffected.
- [ ] Next growth: TECHNICAL toward 150 (JE), STATISTICS toward 100 (JSO
  Paper-II), then licensed PYQ imports when a reachable permissive source
  appears (Aptitude-API host still unreachable from sandbox).
- [x] **Edge v9 ACTIVE** — corrected redeploy from repo source: the 3 v7
  transcription typos fixed; a paste-audit caught 2 slips introduced in the
  v8 paste (progress completed-count column, admin `courseTitle`) and they
  were fixed in v9 — see `VERIFICATION_REPORT.md`.
- [ ] Real-browser check and Java compile still owed (sandbox limits
  unchanged).

## Cycle 5 (2026-12-25) — 1,000+ in a single pass

- [x] **Bank 1,628** — v6 authored sets (+1,103 net of 1,118 intended; 15
  content-hash duplicates skipped). 1,575 AUTHORED + 53 VERIFIED. Per
  subject: QUANT +328 → 446, REASONING +246 → 360, ENGLISH +160 → 232,
  GA +113 → 228, COMPUTER +77 → 113, STATISTICS +70 → 100,
  TECHNICAL +109 → 149. See `QUESTION_BANK_REPORT.md`.
- [x] **Coverage holds** — SQL-verified 1,396/1,396 eligible
  prompt_hi/options_hi, 1,628/1,628 explanation_hi, 232/232 English EN-only.
- [x] **Template bug caught pre-ship** — the position-4 rotation case in
  batches Q-B…T-B2 placed the correct option at C while the answer letter
  said D (240 rows). Found by per-batch D-key sampling; C↔D swapped in
  `options`/`options_hi`; all 17 batches re-sampled clean (Q-A unaffected).
  One duplicate distractor fixed (id 1609) and four ambiguous antonyms
  de-ambiguated (ids 1187, 1198, 1202, 1213); ENGLISH 160/160 re-read.
- [x] **Depth** — STATISTICS 100 now matches the CGL Paper-II section size;
  TECHNICAL 149 vs JE 150 (one hash-duplicate short). Core Tier-I sections
  (QUANT/REASONING/ENGLISH/GA) comfortably exceed single-paper needs.
- [ ] Still owed: real-browser check, Java compile, full mechanical diff of
  deployed Edge v9 vs repo source, Aptitude-API harvest when reachable.
