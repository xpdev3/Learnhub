# Question Bank Report

*Live counts re-verified 2026-12-25 (`count(*)` group-by on `ssc_questions`).*

## Inventory (525 questions: 472 AUTHORED originals + 53 VERIFIED imports)

| Subject    | Total | Easy | Medium | Hard | With Hindi prompt |
|------------|------:|-----:|-------:|-----:|------------------:|
| QUANT      |    94 |   40 |     40 |   14 |            94/94  |
| REASONING  |    90 |   35 |     45 |   10 |            90/90  |
| ENGLISH    |    52 |   23 |     27 |    2 | 0 (EN-only by design) |
| GA         |    95 |   53 |     37 |    5 |            95/95  |
| COMPUTER   |    24 |   16 |      7 |    1 |            24/24  |
| STATISTICS |    16 |    6 |      7 |    3 |            16/16  |
| TECHNICAL  |    15 |    5 |      9 |    1 |            15/15  |
| **Total**  | **386** | **178** | **172** | **36** | **334/334 eligible (100%)** |

## Structure per question

Subject · chapter · topic · difficulty (EASY / MEDIUM / HARD) · `exam_codes`
(comma list, e.g. `CGL,CHSL`) · prompt (EN, optional HI) · 4 options (JSON
array) · answer A–D · explanation (EN, optional HI) · provenance fields (see
`SOURCE_REGISTRY.md`) · `content_hash` = SHA-256 of the lowercased, trimmed
English prompt (unique → dedupe).

## Quality gates

- Exactly 4 non-empty options; answer ∈ {A, B, C, D}; English explanation
  required at authoring time.
- Authoring errors (wrong series keys, factual slips) are corrected pre-seed,
  and every seed batch is count-verified afterwards — silent `ON CONFLICT`
  skips are explicitly checked, never trusted.
- Admin import (`POST /api/ssc/admin/questions/import`) re-validates every row
  and skips hash duplicates, returning per-index errors.

## How tests sample the bank

- Pool = `verification_status IN (AUTHORED, VERIFIED)`, plus optional
  exam / subject / chapter / topic / difficulty filters.
- EXAM payloads omit answer + explanation; PRACTICE and post-submit reveal them.
- Full-length MOCKs sample per-section counts from the exam pattern config; if
  a section's pool is shallower than the real paper, the test is shorter than
  the real paper (max score uses the questions actually served). Bank depth per
  section is therefore the fidelity bottleneck — tracked in
  `IMPLEMENTATION_PROGRESS.md`.

## Growing toward 50k (honestly)

50,000 is the long-term target, reachable only via (a) chapter-wise authored
sets (slow, fully owned) and (b) licensed PYQ imports through the registry in
`SOURCE_REGISTRY.md`, with verification burn-down. Until rows exist and verify,
no count beyond the live `count(*)` above is claimed. Reproduce anytime:

```sql
select subject, difficulty, count(*),
       count(*) filter (where prompt_hi is not null) as hindi
from public.ssc_questions
group by rollup(subject, difficulty)
order by 1, 2;
```
