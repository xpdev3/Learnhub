#!/usr/bin/env python3
"""LearnHub SSC question-bank import pipeline (Loop A tooling).

Reads candidate questions from JSON or CSV, validates and deduplicates them,
and emits (a) a SQL file of INSERT statements and (b) a JSON report listing
accepted rows vs quarantined rows with reasons.

Licence discipline (see SOURCE_REGISTRY.md):
  * Only feed this script material you have the right to redistribute
    (permissive licence, official publication rights, or your own authoring).
  * Every imported row carries the provenance you pass on the command line
    (--source-ref / --source-type / --licence / --source-url).
  * Imported rows default to verification_status=UNVERIFIED (quarantined,
    never served) until a human/agent verification pass promotes them.
    Never mark third-party data VERIFIED on the strength of the import alone.

Dedupe key: SHA-256 of the lowercased, trimmed English prompt — identical to
the Edge Function's content_hash, so API imports and SQL imports agree.

Input formats
  JSON: [ {prompt_en|question, prompt_hi, options:[4], answer (letter or
          option text), subject, chapter, topic, difficulty, explanation_en,
          explanation_hi, options_hi, exam_codes, source_type, source_ref,
          source_url, licence, verification_status, exam_year, shift}, ... ]
        or {"questions": [ ... ]}
  CSV : same field names as columns; `options` may be pipe-separated
        ("opt1|opt2|opt3|opt4") or a JSON array string.

PDF mode (--pdf): extracts raw text with pypdf (if installed) into a
candidates JSON for MANUAL review. Extraction never auto-imports: OCR/text
errors are common, so a human must clean, solve and verify before import.

Usage:
  python3 import_questions.py candidates.json \
      --source-ref "Example licensed dataset v1" --source-type OPEN_SOURCE \
      --licence "CC-BY 4.0" --existing existing_hashes.json \
      --out imports.sql --report report.json
"""

import argparse
import csv
import hashlib
import json
import sys

SUBJECTS = {"QUANT", "REASONING", "ENGLISH", "GA", "COMPUTER", "TECHNICAL", "STATISTICS"}
DIFFICULTIES = {"EASY", "MEDIUM", "HARD"}
SOURCE_TYPES = {"OFFICIAL_PYQ", "DOCUMENTED_PYQ", "MEMORY_BASED", "OPEN_SOURCE", "ORIGINAL"}
VERIFICATIONS = {"VERIFIED", "AUTHORED", "UNVERIFIED", "DISPUTED"}
LETTERS = ["A", "B", "C", "D"]


def content_hash(prompt_en: str) -> str:
    return hashlib.sha256(prompt_en.strip().lower().encode("utf-8")).hexdigest()


def load_existing(path):
    hashes = set()
    if not path:
        return hashes
    with open(path, encoding="utf-8") as fh:
        text = fh.read().strip()
    if not text:
        return hashes
    try:
        data = json.loads(text)
        if isinstance(data, list):
            hashes.update(str(x) for x in data)
            return hashes
    except json.JSONDecodeError:
        pass
    hashes.update(line.strip() for line in text.splitlines() if line.strip())
    return hashes


def load_candidates(path):
    if path.lower().endswith(".csv"):
        with open(path, encoding="utf-8", newline="") as fh:
            return list(csv.DictReader(fh))
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    if isinstance(data, dict):
        data = data.get("questions", [])
    if not isinstance(data, list):
        raise SystemExit("Input must be a JSON list or {\"questions\": [...]}")
    return data


def normalise_options(raw):
    if isinstance(raw, list):
        return [str(o) for o in raw]
    if isinstance(raw, str):
        text = raw.strip()
        if text.startswith("["):
            try:
                parsed = json.loads(text)
                if isinstance(parsed, list):
                    return [str(o) for o in parsed]
            except json.JSONDecodeError:
                pass
        return [o.strip() for o in text.split("|")]
    return []


def resolve_answer(raw_answer, options):
    """Return the letter A-D for raw_answer (letter or option text), else None."""
    if raw_answer is None:
        return None
    text = str(raw_answer).strip()
    if text.upper() in LETTERS and len(text) == 1:
        return text.upper()
    for i, opt in enumerate(options):
        if text.strip().lower() == opt.strip().lower():
            return LETTERS[i]
    return None


def build_row(item, idx, cli):
    """Return (row_dict, None) or (None, error_string)."""
    prompt_en = item.get("prompt_en") or item.get("question") or item.get("prompt") or ""
    prompt_en = str(prompt_en).strip()
    if not prompt_en:
        return None, "missing prompt_en/question"
    options = normalise_options(item.get("options"))
    if len(options) != 4 or any(not o.strip() for o in options):
        return None, "options must be exactly 4 non-empty strings"
    answer = resolve_answer(item.get("answer") or item.get("correct_option"), options)
    if not answer:
        return None, "answer not resolvable to A-D (letter or exact option text required)"
    options_hi = item.get("options_hi")
    if options_hi is not None:
        options_hi = normalise_options(options_hi)
        if len(options_hi) != 4 or any(not o.strip() for o in options_hi):
            return None, "options_hi must be 4 non-empty strings when provided"
    subject = str(item.get("subject") or cli.subject or "QUANT").strip().upper()
    if subject not in SUBJECTS:
        return None, f"unknown subject {subject!r} (expected one of {sorted(SUBJECTS)})"
    difficulty = str(item.get("difficulty") or "MEDIUM").strip().upper()
    if difficulty not in DIFFICULTIES:
        difficulty = "MEDIUM"
    source_type = str(item.get("source_type") or cli.source_type).strip().upper()
    if source_type not in SOURCE_TYPES:
        return None, f"unknown source_type {source_type!r}"
    verification = str(item.get("verification_status") or cli.verification).strip().upper()
    if verification not in VERIFICATIONS:
        verification = "UNVERIFIED"
    year = item.get("exam_year")
    row = {
        "exam_codes": str(item.get("exam_codes") or cli.exam_codes or ""),
        "subject": subject,
        "chapter": str(item.get("chapter") or ""),
        "topic": str(item.get("topic") or ""),
        "difficulty": difficulty,
        "prompt_en": prompt_en,
        "prompt_hi": (str(item["prompt_hi"]) if item.get("prompt_hi") else None),
        "options": options,
        "options_hi": options_hi,
        "answer": answer,
        "explanation_en": (str(item["explanation_en"]) if item.get("explanation_en") else None),
        "explanation_hi": (str(item["explanation_hi"]) if item.get("explanation_hi") else None),
        "source_type": source_type,
        "source_ref": str(item.get("source_ref") or cli.source_ref or ""),
        "source_url": (str(item["source_url"]) if item.get("source_url") else (cli.source_url or None)),
        "licence": str(item.get("licence") or cli.licence or ""),
        "verification_status": verification,
        "exam_year": (int(year) if str(year or "").strip().isdigit() else None),
        "shift": (str(item["shift"]) if item.get("shift") else None),
        "content_hash": content_hash(prompt_en),
        "_index": idx,
    }
    return row, None


def sql_str(value):
    if value is None:
        return "NULL"
    return "'" + str(value).replace("'", "''") + "'"


def sql_json(value):
    if value is None:
        return "NULL"
    return sql_str(json.dumps(value, ensure_ascii=False)) + "::jsonb"


COLUMNS = ["exam_codes", "subject", "chapter", "topic", "difficulty", "prompt_en",
           "prompt_hi", "options", "options_hi", "answer", "explanation_en",
           "explanation_hi", "source_type", "source_ref", "source_url", "licence",
           "verification_status", "exam_year", "shift", "content_hash"]


def row_sql(row):
    vals = []
    for col in COLUMNS:
        v = row[col]
        if col in ("options", "options_hi"):
            vals.append(sql_json(v))
        elif col == "exam_year":
            vals.append("NULL" if v is None else str(v))
        else:
            vals.append(sql_str(v))
    return "(" + ", ".join(vals) + ")"


def write_sql(rows, path):
    lines = [
        "-- Generated by tools/ssc_import/import_questions.py — review before applying.",
        "-- ON CONFLICT keeps re-runs idempotent (content_hash is unique).",
        "",
    ]
    for i in range(0, len(rows), 100):
        chunk = rows[i:i + 100]
        lines.append(
            "INSERT INTO public.ssc_questions (" + ", ".join(COLUMNS) + ") VALUES\n"
            + ",\n".join(row_sql(r) for r in chunk)
            + "\nON CONFLICT (content_hash) DO NOTHING;\n"
        )
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines))


def extract_pdf(path):
    try:
        from pypdf import PdfReader  # optional dependency
    except ImportError:
        raise SystemExit("PDF mode needs pypdf: pip install pypdf")
    reader = PdfReader(path)
    pages = []
    for n, page in enumerate(reader.pages, start=1):
        pages.append({"page": n, "text": page.extract_text() or ""})
    return pages


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("input", help="candidates .json/.csv, or a .pdf with --pdf")
    ap.add_argument("--pdf", action="store_true", help="extract PDF text to candidates JSON (manual review only)")
    ap.add_argument("--subject", default="QUANT")
    ap.add_argument("--exam-codes", default="")
    ap.add_argument("--source-ref", default="")
    ap.add_argument("--source-url", default="")
    ap.add_argument("--source-type", default="OPEN_SOURCE", choices=sorted(SOURCE_TYPES))
    ap.add_argument("--licence", default="")
    ap.add_argument("--verification", default="UNVERIFIED", choices=sorted(VERIFICATIONS),
                    help="default UNVERIFIED (quarantined) — promote only after verification")
    ap.add_argument("--existing", default="", help="existing content_hashes (.json list or one-per-line)")
    ap.add_argument("--out", default="imports.sql")
    ap.add_argument("--report", default="import_report.json")
    cli = ap.parse_args(argv)

    if cli.pdf:
        pages = extract_pdf(cli.input)
        out = cli.out if cli.out.endswith(".json") else "pdf_candidates.json"
        with open(out, "w", encoding="utf-8") as fh:
            json.dump({"source_pdf": cli.input, "pages": pages,
                       "note": "Raw extraction for MANUAL cleaning/verification. Do not import directly."},
                      fh, ensure_ascii=False, indent=2)
        print(f"Wrote {len(pages)} pages of raw text to {out} (manual review required)")
        return 0

    existing = load_existing(cli.existing)
    items = load_candidates(cli.input)
    accepted, quarantined, seen = [], [], set()
    for idx, item in enumerate(items):
        row, err = build_row(item if isinstance(item, dict) else {}, idx, cli)
        if err:
            quarantined.append({"index": idx, "reason": err})
            continue
        h = row["content_hash"]
        if h in seen:
            quarantined.append({"index": idx, "reason": "duplicate within input payload"})
            continue
        if h in existing:
            quarantined.append({"index": idx, "reason": "already in bank (content_hash match)"})
            continue
        seen.add(h)
        accepted.append(row)

    write_sql(accepted, cli.out)
    report = {
        "input": cli.input,
        "total": len(items),
        "accepted": len(accepted),
        "quarantined": len(quarantined),
        "defaults": {"source_type": cli.source_type, "verification_status": cli.verification,
                     "source_ref": cli.source_ref, "licence": cli.licence},
        "quarantine": quarantined,
    }
    with open(cli.report, "w", encoding="utf-8") as fh:
        json.dump(report, fh, ensure_ascii=False, indent=2)
    print(f"total={len(items)} accepted={len(accepted)} quarantined={len(quarantined)}")
    print(f"SQL -> {cli.out} | report -> {cli.report}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
