# Question Bank Report

*Live counts re-verified 2026-12-25 (`count(*)` group-by on `ssc_questions`).*

## Inventory (1,628 questions: 1,575 AUTHORED originals + 53 VERIFIED imports)

| Subject    | Total | Easy | Medium | Hard | With Hindi prompt |
|------------|------:|-----:|-------:|-----:|------------------:|
| QUANT      |   446 |  192 |    225 |   29 |          446/446  |
| REASONING  |   360 |  125 |    223 |   12 |          360/360  |
| ENGLISH    |   232 |   95 |    118 |   19 | 0 (EN-only by design) |
| GA         |   228 |  122 |    100 |    6 |          228/228  |
| COMPUTER   |   113 |   78 |     34 |    1 |          113/113  |
| STATISTICS |   100 |   34 |     49 |   17 |          100/100  |
| TECHNICAL  |   149 |   56 |     86 |    7 |          149/149  |
| **Total**  | **1,628** | **702** | **835** | **91** | **1,396/1,396 eligible (100%)** |

Hindi explanations: 1,628/1,628. ENGLISH section is English-only by design
(232/232 with `prompt_hi`/`options_hi` null); every other subject is fully
bilingual.

## Cycle 5 (v6, +1,103 net-new — the 1,000-in-one-pass push)

Single-pass authored expansion on top of the 525-question bank, inserted as
17 SQL-templated batches (`source_ref = 'LearnHub original practice set v6
(authored 2026-12-25)'`, ids 564–1681, hash-dedupe via `ON CONFLICT DO
NOTHING`): QUANT +328, REASONING +246, ENGLISH +160, GA +113, COMPUTER +77,
STATISTICS +70, TECHNICAL +109. Bank: 525 → **1,628**.

Verification caught and repaired a template bug before ship: in batches
Q-B…T-B2 the position-4 rotation case placed the correct option at index C
while the answer letter said D (240 rows). Detected by per-batch D-key
sampling, fixed by swapping C↔D in `options`/`options_hi`, then re-sampled
clean. One colliding distractor (id 1609, cube of 6) and four ENGLISH
antonyms with a second defensible answer (ids 1187, 1198, 1202, 1213) were
also fixed in place during self-review.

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
