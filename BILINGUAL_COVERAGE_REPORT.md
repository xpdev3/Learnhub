# Bilingual Coverage Report — Hindi / English

*Live `ssc_questions` counts verified 2026-12-25 (cycle 2). One question =
one English prompt + its Hindi rendering (not two questions).*

## Rule

- Every non-English-section question carries **prompt_hi**, **options_hi**
  and **explanation_hi** (exam-standard Hindi, Devanagari). Coverage target:
  **100% of eligible rows**.
- **English-section questions are English-only by design** (SSC rule): prompt
  and options stay English; the *explanation* is still bilingual.
- The simulator offers three instant-switch modes — **EN / HI / BOTH**
  (default BOTH) — persisted per learner (`lh_ssc_lang`), applied per
  question, and forced to EN for the English section. Switching never loses
  the selected answer, visited/marked state, or per-question timer.

## Coverage (live, 2026-12-25)

| Subject    | Total | prompt_hi | options_hi | explanation_hi |
|------------|------:|----------:|-----------:|---------------:|
| QUANT      |   446 |  446/446  |  446/446  |     446/446    |
| REASONING  |   360 |  360/360  |  360/360  |     360/360    |
| GA         |   228 |  228/228  |  228/228  |     228/228    |
| COMPUTER   |   113 |  113/113  |  113/113  |     113/113    |
| STATISTICS |   100 |  100/100  |  100/100  |     100/100    |
| TECHNICAL  |   149 |  149/149  |  149/149  |     149/149    |
| ENGLISH    |   232 | 0 (by design) | 0 (by design) | 232/232 |
| **Total**  | **1,628** | **1,396/1,396 eligible (100%)** | **1,396/1,396 (100%)** | **1,628/1,628 (100%)** |

Numeric / proper-noun options are identical in both scripts by nature
(e.g. `["4","6","8","10"]`); where words differ, `options_hi` is a genuine
Hindi rendering (refined for the original 75 during cycle 2, ids
9, 24, 26, 27, 31, 39, 60–63, 66–70, 74–76, and authored bilingually for
all expansion/import rows).

## How it was achieved (cycle 2)

1. `options_hi jsonb` column added to `ssc_questions` (live DB + `schema.sql`).
2. Seeded `options_hi = options` for the 61 non-English originals, then
   refined word-options into real Hindi; filled every missing `prompt_hi`
   and all `explanation_hi` on the original 75 (batches A–C).
3. All new rows (authored v2–v6 and the MIT Turkish-GK import) were authored
   bilingually at insert time; English-section rows keep prompt/options
   English-only with Hindi explanations.
4. Plumbing: `optionsHi` now round-trips through the Edge API **and** the
   Java DTOs/entities/service (uncompiled in sandbox — no JDK; compile in CI).
   Frontend renders EN-only, HI-only, or stacked EN+HI (`.q-hi` / `.opt-hi`)
   in the simulator and mirrors the same modes in the result review.

## Verification

- SQL rollup + coverage queries (2026-12-25): 334/334 eligible
  prompt_hi & options_hi, 386/386 explanation_hi, 52/52 English rows
  prompt_hi NULL (EN-only by design).
- jsdom UI test of the shipped `app.js`: 27/27 — BOTH default, EN/HI/BOTH
  cycling in the run view and result review, English-section forced EN,
  answer + highlight retained across switches, preference persisted.

## Gaps / rules going forward

- No row may be served into a test unless its explanation exists in English
  **and** Hindi; non-English rows additionally require prompt_hi + options_hi.
- Machine translation alone is not accepted for `VERIFIED` status: imported
  questions are human-translated/checked here (see `SOURCE_REGISTRY.md`).
- Real-browser visual check of the BOTH-mode stacking is still owed
  (sandbox has no browser; jsdom covers DOM behaviour only).
