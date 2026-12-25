# Source Registry — question provenance & licensing

*Rule: if we can't point to a licence or an official publication right, the
material does not enter the bank.*

## Provenance model (per question)

`source_type` (`OFFICIAL_PYQ` | `DOCUMENTED_PYQ` | `MEMORY_BASED` | `OPEN_SOURCE` |
`ORIGINAL`) · `source_ref` · `source_url` · `licence` · `exam_year` · `shift` ·
`verification_status` (`VERIFIED` | `AUTHORED` | `UNVERIFIED` | `DISPUTED`).

**Serving rule:** only `AUTHORED` or `VERIFIED` rows are sampled into tests.
Everything else stays admin-visible only.

## Examined & EXCLUDED (GitHub search "ssc question bank", 2026-12-25)

All six results carry **no licence** (no LICENSE file / SPDX id) → no permission
to copy or redistribute → **excluded from import**. These are registry-only
entries; no content was imported from them.

| Repository | Licence | Decision |
|---|---|---|
| `WiseChoice-Hub/SSC_Question_Bank` | none found | excluded |
| `a02809890-del/ssc-question-bank` | none found | excluded |
| `0xSatwik/ssc-question-bank` | none found | excluded |
| `ashish7836/ssc-question-bank` | none found | excluded |
| `sujitbhai7710/ssc-question-bank` | none found | excluded |
| `mdtuhinislam104718-source/ssc-question-bank-test` | none found | excluded |

If any of these adds a permissive licence later, re-review before any import —
and still require per-question spot-verification before `VERIFIED`.

## Approved source classes

1. **Official SSC publications** (ssc.gov.in question papers / answer keys) —
   recorded as `OFFICIAL_PYQ` with exam year/shift; re-check reuse terms at
   import time.
2. **Permissively licensed datasets** (CC-BY, CC0, MIT, …) — licence text/URL
   recorded per batch as `OPEN_SOURCE`; attribution preserved in `source_ref`.
3. **LearnHub-authored originals** — `ORIGINAL` / `AUTHORED`; the current bank.

## Current bank provenance

- 75/75 questions: `source_type = ORIGINAL`, `verification_status = AUTHORED`
- `source_ref = 'LearnHub original practice set v1 (authored 2026-12-25)'`
- `licence = 'LearnHub original — free for learners'`
- **0 PYQs imported.** No PYQ claim is made anywhere in the product.
