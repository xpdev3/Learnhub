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

## Current bank provenance (2026-12-25, cycle 5)

- 1,628 rows total: **1,575** `ORIGINAL` / `AUTHORED`
  (`source_ref` = `LearnHub original practice set v1–v6 (authored 2026-12-25)`,
  `licence = 'LearnHub original — free for learners'`) and **53** `OPEN_SOURCE` /
  `VERIFIED` imports (below). M1 = 500 crossed in cycle 4; cycle 5 added
  +1,103 net v6 rows (1,118 intended, 15 content-hash duplicates skipped).
- **0 PYQs imported.** No PYQ claim is made anywhere in the product.

## Cycle 2 source decisions (2026-12-25)

### Imported — quizApp-bil5 (MIT)
- Source: `github.com/kemalgundogdu/quizApp-bil5`, `src/questions.json`
  (125 Turkish GK MCQs, MIT (c) 2025 Kemal Gundogdu). Each imported row records
  `source_url`, `licence = MIT` and the source item id in `source_ref`.
- Funnel: 125 items -> 100 unique question texts (25 were in-file repeats)
  -> **53 imported** after translation (TR->EN->HI) and per-item answer
  verification. The other 47 unique items were quarantined, never imported:
  internal duplicates/repeats of meaning, one internal answer conflict
  (most-populous-country: resolved to India per UN 2023 estimates), several
  source-**wrong** answers (e.g. Atlantic-coast item, oxygen-carrier item,
  Bosphorus first-bridge item), contested/ambiguous items (largest island
  nation, baklava origin), and Turkey-specific civic trivia with no transfer
  value for SSC learners.
- These 53 rows are `verification_status = VERIFIED` (answer cross-checked
  by a human reviewer at import); the rest of the file stays out of the bank.

### Examined & not usable in this environment — Aptitude-API (MIT)
- `github.com/Thiru-kumaran-R/Aptitude-API` (MIT): live per-topic endpoints
  return one random aptitude question per call (Mongo `$sample`). Bulk
  harvest needs hundreds of calls; the sandbox cannot reach the host
  (curl empty, fetch failed) — deferred, **nothing imported**. Retry from an
  unrestricted network, then solve-verify + dedupe + translate before import.

### Examined & REJECTED for import — official-paper PDF via esenotes (Google Drive)
- A full SSC CGL Tier-1 paper (12 Sep 2025, Shift 1) was readable, but the
  PDF embeds the SSC candidate undertaking: personal use only; sharing,
  distributing or commercial use strictly prohibited. **Link-only; no
  content imported.** Same caution applies to other aggregator PDFs
  (prepp, examstocks, etc.): free-to-view is not redistribution permission.

### Excluded — Hugging Face `rasoultilburg/ssc` (GPL-3.0)
- A social-science causal-language corpus, not SSC exam questions; irrelevant.
