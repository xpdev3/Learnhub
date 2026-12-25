# Question Bank Report

*Live counts re-verified 2026-12-25 (`count(*)` group-by on `ssc_questions`).*

## Inventory (227 questions: 174 AUTHORED originals + 53 VERIFIED imports)

| Subject    | Total | Easy | Medium | Hard | With Hindi prompt |
|------------|------:|-----:|-------:|-----:|------------------:|
| QUANT      |    46 |   25 |     18 |    3 |            46/46  |
| REASONING  |    46 |   20 |     21 |    5 |            46/46  |
| ENGLISH    |    24 |    9 |     13 |    2 | 0 (EN-only by design) |
| GA         |    87 |   48 |     34 |    5 |            87/87  |
| COMPUTER   |    11 |    6 |      4 |    1 |            11/11  |
| STATISTICS |     8 |    3 |      4 |    1 |             8/8   |
| TECHNICAL  |     5 |    0 |      4 |    0 |             5/5   |
| **Total**  | **227** | **110** | **100** | **17** | **203/203 eligible (100%)** |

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
