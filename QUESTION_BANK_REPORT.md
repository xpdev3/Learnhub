# Question Bank Report

*Live counts re-verified 2026-12-25 (`count(*)` group-by on `ssc_questions`).*

## Inventory (75 questions, all ORIGINAL / AUTHORED)

| Subject    | Total | Easy | Medium | Hard | With Hindi prompt |
|------------|------:|-----:|-------:|-----:|------------------:|
| QUANT      |    22 |   16 |      6 |    0 |                 4 |
| REASONING  |    22 |   11 |      8 |    3 |                 3 |
| ENGLISH    |    14 |    6 |      7 |    1 |                 0 |
| GA         |    10 |    7 |      3 |    0 |                10 |
| COMPUTER   |     4 |    3 |      1 |    0 |                 0 |
| TECHNICAL  |     3 |    1 |      2 |    0 |                 0 |
| **Total**  | **75** | **44** | **27** | **4** |        **17 / 75 (23%)** |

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
