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
