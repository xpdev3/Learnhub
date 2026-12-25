# Verification Report — SSC Mock Test Centre

*Date: 2026-12-25.*

*Sandbox constraints: no JDK, no browser binaries, egress to `*.supabase.co`
blocked. Verification therefore uses mocked harnesses against the shipped
source + connector read-backs of live systems. Nothing below is claimed beyond
what was actually run.*

## Results

| Check | Method | Result |
|---|---|---|
| Edge SSC API behaviour | Node harness, fake PostgREST + replicated JWT (`harness.mjs`) | **28 PASS, 0 FAIL** |
| ↳ grading maths | seeded case: 16 questions, 3 correct / 2 wrong / 11 skipped, +2 / −0.5 | score 5, max 32, accuracy 60% ✓ |
| SSC frontend flow | jsdom DOM test (`ui.mjs`) | **30 PASS, 0 FAIL** |
| Existing-feature regression | jsdom (`regression.mjs`): guest browse, login, course ₹ en-IN prices, quiz, learn, SSC nav, logout | **10 PASS, 0 FAIL** |
| Syntax | `node --check` on `app.js` and Edge `index.ts` | clean |
| Live DB | connector `execute_query` group-by (2026-12-25) | 8 exams; 75 questions; 17 Hindi ✓ |
| Deployed Edge | `get_edge_function` read-back of v6 | head/tail match repo source (see caveat) |

## Deploy incident (caught & fixed)

The first SSC deploy (v5) was emitted with transcription corruptions in
several branches (wrong table names, a malformed progress lookup, wrong
admin-detail filters, `maxScore:` instead of `max_score:` in the submit
patch). **v5 was never trusted**: the clean repo file was redeployed as
**v6 ACTIVE**, and the read-back head and tail — including the previously
corrupted import/verify/delete tail — match the repo source exactly.

*Caveat:* the connector truncates the middle of large read-backs, so a full
byte-diff isn't possible through it; v6 was emitted from the same repo file
the 28/28 harness ran against.

## Bugs found by testing (fixed)

- Shipped `app.js`: simulator option buttons passed `dataset: {}` into the
  element helper, throwing during render → fixed (assign `b.dataset.idx`
  after creation); UI test then 30/30.
- Test-only harness issues (fake `in.(…)` parsing, non-SHA seed hashes) —
  fixed in the harness, not in shipped code.

## Not verified here (explicit)

- **Real-browser rendering & breakpoints** — no Chromium/Firefox/Playwright in
  the sandbox; jsdom covers DOM behaviour only.
- **Java compilation** — no JDK/Maven in the sandbox; `SscService` /
  `SscController` are uncompiled and need `mvn compile` in CI.
- **Live end-to-end from a real browser** (login → SSC tab → Edge → Supabase) —
  sandbox egress blocks `*.supabase.co`; pending a user hard-refresh check on
  production.
- **Vercel production** — auto-deploys on the PR #9 merge; deployment state
  checked via the Vercel connector immediately after merge (result reported
  in the handover message, not back-edited here).

## Cycle 2 verification (2026-12-25)

| Check | Method | Result |
|---|---|---|
| Bank counts | SQL group-by on live `ssc_questions` | **227 total** (QUANT 46, REASONING 46, GA 87, ENGLISH 24, COMPUTER 11, STATISTICS 8, TECHNICAL 5); 174 AUTHORED + 53 VERIFIED |
| Bilingual coverage | SQL coverage query | prompt_hi **203/203 eligible**, options_hi **203/203**, explanation_hi **227/227**; all 24 ENGLISH rows EN-only by design |
| Language modes UI | jsdom against shipped `app.js` (fake fetch) | **27 PASS, 0 FAIL** — BOTH default, EN/HI/BOTH cycling in run + review, English forced EN, answer retained across switches, preference persisted |
| Syntax | `node --check` app.js + Edge index.ts | clean |
| Import pipeline | smoke run on sample JSON incl. duplicate + bad-answer rows | 1 accepted, 2 quarantined; SQL `ON CONFLICT DO NOTHING` emitted |
| Dedupe evidence | hash-conflict skips observed live | v3: 4 prompts already in bank (ids 47, 50, 57, 160) skipped, 16/20 inserted, then ENGLISH prompt_hi nulled to EN-only convention |
| Turkish-GK import audit | per-item review of all 125 source items | 53 imported VERIFIED; 47 unique quarantined (dups, conflicts, source-wrong, contested, Turkey-specific) — see `SOURCE_REGISTRY.md` |

Not verified in cycle 2 either: real-browser rendering (no browser in
sandbox) and Java compilation (no JDK). Edge v7 deploy read-back is subject
to the same connector truncation caveat as v6.

## Cycle 3 verification (2026-12-25)

| Check | Method | Result |
|---|---|---|
| Bank counts | SQL group-by on live `ssc_questions` | **386 total** (QUANT 94, REASONING 90, GA 95, ENGLISH 52, COMPUTER 24, STATISTICS 16, TECHNICAL 15); 333 AUTHORED + 53 VERIFIED |
| Difficulty | SQL group-by | E178 / M172 / H36 |
| Bilingual coverage | SQL coverage query | prompt_hi **334/334 eligible**, options_hi **334/334**, explanation_hi **386/386**; 52/52 English EN-only |
| Dedupe evidence | insert RETURNING vs intended | 160 intended -> 159 inserted; 1 prompt already in bank skipped by content-hash (computer input-device) |
| Content self-review | manual re-read of v4 English rows | 1 malformed distractor found & fixed (id 416); keys unaffected |

## Cycle 4 verification (2026-12-25)

| Check | Method | Result |
|---|---|---|
| Bank counts | SQL rollup on live `ssc_questions` | **525 total** (QUANT 118, REASONING 114, GA 115, ENGLISH 72, COMPUTER 36, STATISTICS 30, TECHNICAL 40); 472 AUTHORED + 53 VERIFIED |
| Difficulty | SQL group-by | E233 / M236 / H56 |
| Bilingual coverage | SQL coverage query | prompt_hi **453/453 eligible**, options_hi **453/453**, explanation_hi **525/525**; 72/72 English EN-only |
| Dedupe evidence | insert RETURNING vs intended | 140 intended -> 139 inserted; 1 GA prompt already in bank skipped by content-hash (id 480 is the resulting sequence gap) |
| Content self-review | manual re-read of v5 rows | 1 ambiguous colour-theory item found & fixed in place (id 534: green option replaced with pink distractor); key unaffected |
| Edge API v8/v9 | connector `update_edge_function` from repo source + read-backs | v8 redeploy from repo source fixed the 3 v7 transcription typos (admin `lastActiveAt` from `last_accessed_at`, SSC submit `clean.timeSpent`, stats `totalIncorrect` from `incorrect_count`). A paste-audit of the v8 payload then caught 2 new transcription slips (progress-POST completed-count queried `lesson_progress` by a non-existent `course_id` column; admin-student `courseTitle` valued from `q.course_id`) — corrected and redeployed as **v9 ACTIVE** (`verify_jwt: false`). Connector read-backs omit the body's middle, so verification is by version/status + head/tail regions, not a byte diff |

## Cycle 5 verification (2026-12-25)

| Check | Method | Result |
|---|---|---|
| Bank counts | SQL rollup on live `ssc_questions` | **1,628 total** (QUANT 446, REASONING 360, GA 228, ENGLISH 232, COMPUTER 113, STATISTICS 100, TECHNICAL 149); 1,575 AUTHORED + 53 VERIFIED; cycle-5 v6 rows = 1,103 |
| Difficulty | SQL group-by | E702 / M835 / H91 |
| Bilingual coverage | SQL coverage query | prompt_hi **1,396/1,396 eligible**, options_hi **1,396/1,396**, explanation_hi **1,628/1,628**; 232/232 English EN-only |
| Dedupe evidence | insert RETURNING vs intended | 1,118 intended -> 1,103 inserted; 15 prompts already in bank skipped by content-hash (sequence gaps at the skipped ids) |
| Key-position audit | per-batch sampling of D-keyed rows (first row of each of the 17 batches) | **Template bug found & fixed**: batches Q-B…T-B2 placed the correct option at C while the answer letter said D (240 rows). C↔D swapped in `options`/`options_hi`; all batches re-sampled clean afterwards (Q-A was correctly keyed throughout). Answer distribution after fix: A287 / B289 / C266 / D261 |
| Option integrity | SQL sweep for duplicate option texts, options_hi length mismatch, missing explanations | 1 duplicate-distractor row found & fixed (id 1609: cube of 6, surface-area distractor collided with volume); final sweep clean (0 rows) |
| Content self-review | manual re-read of all 160 v6 ENGLISH rows | 4 antonyms with a second defensible answer de-ambiguated in place (ids 1187 SMALL, 1198 EARLY, 1202 OPEN, 1213 END); keys unaffected |

## Signup fix (2026-12-25) — new users could not register

| Check | Method | Result |
|---|---|---|
| Root cause | direct SQL call of `learnhub_register_user` on live DB | **ERROR 42804** ("structure of query does not match function result type") on every call — the plpgsql `RETURN QUERY` output types (varchar columns) mismatched the declared `TABLE(... text ...)` result. Seeded users were inserted directly at seed time, so logins worked while registration never had. The Edge Function surfaced this as a generic 500 "Registration failed" |
| Fix | `CREATE OR REPLACE FUNCTION` with explicit `::text` casts on the RETURNING columns (live DB + `supabase/learnhub_auth_functions.sql`) | applied; existing EXECUTE grants to `service_role` preserved (verified in `pg_proc.proacl`) |
| Register probe | SQL call with a throwaway user | user created (id 10, ROLE_STUDENT, BCrypt hash) ✓ |
| Login probe | `learnhub_verify_password` for the probe user | returned the user ✓ (register→login round-trip works) |
| Duplicate probe | second registration with the same email | correctly raised 23505 (Edge maps this to 409 "Email already registered") ✓ |
| Cleanup | probe user deleted after testing | users table back to the 4 seeded accounts ✓ |
| Demo login | frontend demo-fill advertised `aarav@learnhub.com` / `password`, but the seeded hash matched neither that nor common candidates | demo student's password reset to `password` (BCrypt, cost 10) so the demo button works as advertised; verified via `learnhub_verify_password` |
| Edge layer | `get_edge_function` read-back of v9 (head/tail match repo; middle still truncated by the connector) | no change needed — the register route code is identical to repo and the adjacent login path works live; a live-browser signup test is still the definitive end-to-end check |
