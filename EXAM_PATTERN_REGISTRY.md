# Exam Pattern Registry

The tables below are the live contents of `ssc_exams.config` (pulled from the
database 2026-12-25). Patterns are **data, not code**: admins can edit them at
runtime via `PUT /api/ssc/exams/{code}` (Admin UI / API), and the simulator +
grader read them at attempt creation — the relevant slice is frozen into the
attempt snapshot, so editing a pattern mid-flight never changes an attempt
already in progress.

> **Re-verify before each cycle.** SSC patterns change between notifications.
> Before publishing a new cycle, check the latest notification on ssc.gov.in
> and update the config here — no redeploy needed.

## Patterns (8 exams, 11 papers)

### SSC CGL — Combined Graduate Level
| Paper | Duration | Marking | Sections (questions) |
|---|---|---|---|
| Tier I | 60 min | +2 / −0.5 | Reasoning 25 · GA 25 · Quant 25 · English 25 (100 Q, 200 marks) |
| Tier II Paper-I | 135 min | +3 / −1 | Quant 30 · Reasoning 30 · English 45 · GA 25 · Computer 20 (qualifying) (150 Q, 450 marks) |
| Tier II Paper-II (Statistics, JSO) | 120 min | +2 / −0.5 | Statistics 100 (100 Q, 200 marks) |
| Tier II Paper-III (General Studies, AAO) | 120 min | +2 / −0.5 | General Studies 100 (100 Q, 200 marks) |

### SSC CHSL — Combined Higher Secondary Level
| Paper | Duration | Marking | Sections (questions) |
|---|---|---|---|
| Tier I | 60 min | +2 / −0.5 | English 25 · Reasoning 25 · Quant 25 · GA 25 (100 Q, 200 marks) |
| Tier II Session-I | 135 min | +3 / −1 | Quant 30 · Reasoning 30 · English 40 · GA 20 · Computer 15 (qualifying) (135 Q, 405 marks) |

### SSC MTS & Havaldar
| Paper | Duration | Marking | Sections (questions) |
|---|---|---|---|
| Session 1 | 45 min | +3 / −0 | Quant 20 · Reasoning 20 (40 Q, 120 marks) |
| Session 2 | 45 min | +3 / −1 | English 25 · GA 25 (50 Q, 150 marks) |

### SSC GD Constable
| Paper | Duration | Marking | Sections (questions) |
|---|---|---|---|
| CBT | 60 min | +2 / −0.25 | Reasoning 20 · GA 20 · Quant 20 · English 20 (80 Q, 160 marks) |

### SSC CPO — Sub Inspector (Delhi Police & CAPFs)
| Paper | Duration | Marking | Sections (questions) |
|---|---|---|---|
| Paper-I | 60 min (15-min sectional timers) | +1 / −0.25 | Reasoning 25 · GA 25 · Quant 25 · English 25 (100 Q, 100 marks) |
| Paper-II | 120 min | +2 / −0.5 | English 100 · Reasoning 20 · GA 20 · Quant 20 (160 Q, 320 marks) |

### SSC JE — Junior Engineer
| Paper | Duration | Marking | Sections (questions) |
|---|---|---|---|
| CBT-1 | 120 min | +1 / −0.25 | Reasoning 25 · GA 25 · Technical 150 (200 Q, 200 marks) |

### SSC Stenographer Grade C & D
| Paper | Duration | Marking | Sections (questions) |
|---|---|---|---|
| CBT | 120 min | +1 / −0.25 | Reasoning 50 · GA 50 · English 100 (200 Q, 200 marks) |

### SSC Selection Post
| Paper | Duration | Marking | Sections (questions) |
|---|---|---|---|
| CBE (Graduation level) | 60 min | +2 / −0.5 | Reasoning 25 · GA 25 · Quant 25 · English 25 (100 Q, 200 marks) |

## Config schema

```json
{
  "papers": [
    {
      "name": "Tier I",
      "durationMinutes": 60,
      "marksPerQuestion": 2,
      "negative": 0.5,
      "sectionalMinutes": 15,
      "sections": [
        { "subject": "REASONING", "questions": 25 },
        { "subject": "COMPUTER", "questions": 20, "qualifying": true }
      ]
    }
  ]
}
```

## Simulator behaviour notes

- **MOCK sampling** draws per-section counts from the config (optionally scaled
  proportionally by a requested total count). Sectional timers appear when the
  config sets `sectionalMinutes` (currently CPO Paper-I only).
- **Qualifying sections** (Computer in CGL/CHSL Tier-II) are flagged in config
  as metadata; grading today scores all sections uniformly.
- **Bank-depth caveat:** tests are pattern-shaped, but section pools are still
  shallow (see `QUESTION_BANK_REPORT.md`) — e.g. JE Technical asks for 150
  questions while the bank holds 3, so those mocks run short until the bank
  grows. A selection with no questions at all returns a friendly "bank still
  being built" error instead of an empty test.
