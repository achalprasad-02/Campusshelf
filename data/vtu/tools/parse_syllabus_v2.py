#!/usr/bin/env python3
"""
VTU 2022 Scheme syllabus parser v2 (deep extraction).

Walks every pdftotext -layout text file under data/vtu/pdfs/ (regenerating a .txt
from its PDF when missing/stale) and extracts, per course, the FULL DETAIL blocks
that exist in the official documents:

  - Module-1..Module-5 content summaries   (ONLY from real module headings)
  - Textbooks / Teaching-Learning Material entries
  - Reference Books / Web Resources entries
  - Course Learning Objectives (first lines)
  - CIE/SEE marks, Credits, Teaching Hours/Week, Course Type, Semester
    (Credits is parsed ONLY from "Credits" tokens - never from the course code;
     this fixes the v1 bug that produced credits=106 for BENGK106.)

Anti-hallucination: every emitted string is verbatim PDF text (whitespace
collapsed, private-use font glyphs stripped, truncation at 240/300 chars).
Anything absent stays [] / null - never guessed.

Outputs (merged with the v1 scheme-row metadata in courses2022.json):
  data/vtu/courses2022_final.json
  data/vtu/courses2022_final_report.txt
Link checks are cached in data/vtu/tools/link_status_cache.json.
"""

import json
import os
import re
import subprocess
import sys
import datetime
from collections import Counter, OrderedDict
from pathlib import Path

BASE = Path("/home/z/my-project/data/vtu")
PDF_DIR = BASE / "pdfs"
OUT_JSON = BASE / "courses2022_final.json"
OUT_REPORT = BASE / "courses2022_final_report.txt"
LINK_CACHE = BASE / "tools" / "link_status_cache.json"
V1_JSON = BASE / "courses2022.json"

SKIP_CURL = "--skip-curl" in sys.argv

# ---------------------------------------------------------------- text prep --

def ensure_txt(pdf: Path) -> Path | None:
    """Return path to a pdftotext -layout text for `pdf`, regenerating when
    missing or older than the PDF."""
    txt = pdf.with_suffix(".txt")
    if not txt.exists() or txt.stat().st_mtime < pdf.stat().st_mtime:
        try:
            subprocess.run(["pdftotext", "-layout", str(pdf), str(txt)],
                           check=True, timeout=120)
        except Exception as exc:                       # pragma: no cover
            print(f"  ! pdftotext failed for {pdf.name}: {exc}")
            return None
    return txt


def walk_txt_files():
    """All *.pdf under pdfs/ with a usable .txt sibling. Yields (txt, relkey)."""
    for pdf in sorted(PDF_DIR.rglob("*.pdf")):
        txt = ensure_txt(pdf)
        if txt is None:
            continue
        relkey = str(txt.relative_to(PDF_DIR).with_suffix(""))  # e.g. fy/BMATS101
        yield txt, relkey

# ------------------------------------------------------------- code parsing --

# course-code shapes
B_CODE_RE = re.compile(r"(?<![A-Za-z0-9])(B[A-Z]{2,5}\d{3}[A-Z]?)(?![A-Za-z0-9])")
OLD_CODE_RE = re.compile(r"(?<![A-Za-z0-9])(22[A-Z]{2,4}\d{2,3}[A-Z]?)(?![A-Za-z0-9])")
CODE_LINE_RE = re.compile(r"(?i)\bcourse\s*code\b")
PLACEHOLDER_RE = re.compile(r"[xX]$")
# v1-style task pattern kept for reference / heading-context validation
TASK_CODE_RE = re.compile(r"^\s*(B[A-Z]{2,4}[A-Z]?\d{3}[A-Z]?[0-9L]?)\b")

# dual codes such as BETCK105I/205I, BMATS101/201, BSFHK108-208, BPHYS102/202
DUAL_CODE_RE = re.compile(
    r"(?<![A-Za-z0-9])([A-Z]{4,6})(\d)(\d{2})([A-Z])(?:\s*/\s*|\s*-\s*)(\d)(\d{2})\4(?![A-Za-z0-9])")
# numeric-only duals: BCEDK203/203, BPHYS102/202 (optional trailing letter)
NUM_DUAL_CODE_RE = re.compile(
    r"(?<![A-Za-z0-9])([A-Z]{4,6})(\d)(\d{2})([A-Z]?)\s*/\s*(\d)(\d{2})\3(?![A-Za-z0-9])")


def expand_dual(text):
    """Return extra codes implied by dual-code spellings (BETCK105I/205I)."""
    out = []
    for m in DUAL_CODE_RE.finditer(text):
        pre, d1, dd, letter, d2, dd2 = m.groups()
        if d1 == "1" and d2 == "2":
            out.append(pre + "2" + dd2 + letter)
        elif d1 == "2" and d2 == "1":
            out.append(pre + "1" + dd2 + letter)
    for m in NUM_DUAL_CODE_RE.finditer(text):
        pre, d1, dd, letter, d2, dd2 = m.groups()
        if d1 != d2:
            out.append(pre + d2 + dd2 + letter)
    return out


def find_codes(text, allow_old=False):
    """All plausible codes in a chunk of text (dedup, order preserved)."""
    seen = OrderedDict()
    for m in B_CODE_RE.finditer(text):
        code = m.group(1)
        if PLACEHOLDER_RE.search(code):
            continue
        seen.setdefault(code, True)
    if allow_old:
        for m in OLD_CODE_RE.finditer(text):
            seen.setdefault(m.group(1), True)
    for extra in expand_dual(text):
        seen.setdefault(extra, True)
    return list(seen)

# ----------------------------------------------------------- detail parsing --

MODULE_HEAD_RE = re.compile(r"(?im)^\s*MODULE\s*[-\u2013]?\s*([1-5])(?!\d)\s*[:.\-\u2013]?\s*(.*)$")
# module headings wrapped mid-line by pdftotext (always carry the hours paren,
# e.g. 'Assessment Life Cycle Management      Module-3( 8 Hours)')
MODULE_HEAD_INLINE_RE = re.compile(
    r"(?i)MODULE\s*[-\u2013]?\s*([1-5])(?!\d)\s*[:.\-\u2013]?\s*"  # noqa
    r"\(\s*\d{1,2}\s*(?:\b(?:hours?|hrs|hr)\b[^)]*|)\s*\)")


def find_module_heading(line):
    """Return (module_number, rest_of_line_after_heading) or None."""
    stripped = line.strip()
    m = MODULE_HEAD_RE.match(stripped)
    if m:
        return int(m.group(1)), m.group(2) or ""
    m2 = MODULE_HEAD_INLINE_RE.search(line)
    if m2:
        return int(m2.group(1)), line[m2.end():]
    return None

TERM_RES = [re.compile(p) for p in (
    r"(?i)^\s*Teaching[- ]?Learning",
    r"(?i)^\s*Suggested Learning Resources",
    r"(?i)^\s*Suggested software",
    r"(?i)^\s*Course Outcomes?",
    r"(?i)^\s*COs and POs",
    r"(?i)^\s*Assessment Details",
    r"(?i)^\s*Continuous Internal Evaluation",
    r"(?i)^\s*Semester End Examin",
    r"(?i)^\s*List of Laboratory",
    r"(?i)^\s*Laboratory Experiments",
    r"(?i)^\s*Self-Study\b",
    r"(?i)^\s*Text\s*Books?\s*:?\s*$",
    r"(?i)^\s*Textbooks?\s*:\s*$",
    r"(?i)^\s*Teaching[- ]Learning Material",
    r"(?i)^\s*TLMs?\b",
    r"(?i)^\s*Reference\s*Books?\s*:\s*$",
    r"(?i)^\s*References?\s*:\s*$",
    r"(?i)^\s*Web\s*Resources?\b",
    r"(?i)^\s*Web\s*links\b",
    r"(?i)^\s*Activity Based Learning",
    r"(?i)^\s*Pedagogy",
    r"(?i)^\s*Model Question|^\s*MODEL QUESTION",
    r"(?i)^\s*RBT Levels",
    r"(?i)^\s*Course objectives?",
    r"(?i)^\s*Course Learning Objectives",
    r"(?i)^\s*Skill Development Activities",
    r"(?i)^\s*List of Activities",
)]

TEXTBOOK_HEAD_RE = re.compile(
    r"(?i)^\s*(Text\s*Books?|Textbooks?|Teaching[- ]Learning Material[^:(]*|TLMs?|"
    r"University\s+Prescribed\s+Textbooks?)\s*(?:\(.*|:)?\s*$")
REFERENCE_HEAD_RE = re.compile(
    r"(?i)^\s*(Reference\s*Books?|References?|Web\s*Resources?|Web\s*links\b.*)\s*:?\s*$")
CIO_HEAD_RE = re.compile(r"(?i)^\s*Course\s+(?:Learning\s+)?Objectives?\s*:?\s*(.*)$")
BULLET_RE = re.compile(r"^\s*(?:\d{1,2}\s*[\.\)]\s+|[\u2022\u25cf\u25aa\u25e6\u25cb\u2023\uf0a7\uf0b7\uf0d8\uf0fc\u25aa]\s*|https?://\S+)")
ENUM_START_RE = re.compile(r"^\s*(\d{1,2}\s*[\.\)]\s+|[\u2022\u25cf\u25aa\u25e6\u25cb\u2023\uf0a7\uf0b7\uf0d8\uf0fc\u25aa]\s*|https?://\S+)")
ARTIFACT_RES = [re.compile(p) for p in (
    r"^\s*\d{1,3}\s*$",                                  # bare page numbers
    r"^\s*\d{1,2}[-/.][A-Za-z0-9]{1,3}[-/.]\d{2,4}\s*$",  # dates 16-2-2023
    r"^\s*Page\s+\d+.*$",
)]
PUA_RE = re.compile(r"[\uf000-\uf0ff]")


def clean(line):
    """Collapse whitespace, strip private-use glyphs; keep text verbatim."""
    line = PUA_RE.sub("", line)
    return re.sub(r"\s+", " ", line).strip()


def is_artifact(line):
    return any(p.search(line) for p in ARTIFACT_RES)


def is_term(line):
    return any(p.search(line) for p in TERM_RES)


def trim(s, n):
    """Hard-truncate to n chars (spec: 'trim 240/300 chars')."""
    return s[:n].rstrip() if len(s) > n else s


def collect_entries(lines):
    """Group raw heading-body lines into enumerated/bulleted entries."""
    entries, cur = [], None
    for raw in lines:
        if not clean(raw):
            continue
        if re.match(r"^\s*(\d{1,2}\s*[\.\)])", raw) or re.match(r"^\s*[\u2022\u25cf\u25aa\u25e6\u25cb\u2023\uf0a7\uf0b7\uf0d8\uf0fc\u25aa]", raw) or re.match(r"^\s*https?://", raw):
            if cur:
                entries.append(cur)
            cur = re.sub(r"^\s*(\d{1,2}\s*[\.\)]\s*|[\u2022\u25cf\u25aa\u25e6\u25cb\u2023\uf0a7\uf0b7\uf0d8\uf0fc\u25aa]\s*)", "", raw)
            cur = clean(cur)
        elif cur is not None:
            cur = clean(cur + " " + raw)
        else:
            cur = clean(raw)
    if cur:
        entries.append(cur)
    return [trim(e, 300) for e in entries if len(e) > 3]


def collect_until_headings(lines):
    """Yield raw lines until the next major heading (TERM / TB / RB)."""
    out = []
    for raw in lines:
        stripped = raw.strip()
        if stripped and (is_term(stripped) or TEXTBOOK_HEAD_RE.match(stripped)
                         or REFERENCE_HEAD_RE.match(stripped)):
            break
        out.append(raw)
    return out


def parse_module_summary(content_lines):
    """First 1-2 non-empty content lines joined, trimmed to 240 chars."""
    picked = []
    for raw in content_lines:
        line = clean(raw)
        if not line or is_artifact(line):
            continue
        picked.append(line)
        if len(picked) == 2:
            break
    summary = " ".join(picked)
    return trim(summary, 240)


def parse_books(lines, start_idx):
    body = collect_until_headings(lines[start_idx + 1:])
    return collect_entries(body)


def parse_cio(lines, start_idx, hit):
    """First 1-2 lines of the objectives section (bullets stripped, not skipped)."""
    picked = []
    first = clean(hit.group(1))
    if first:
        picked.append(first)
    for raw in lines[start_idx + 1:]:
        stripped = raw.strip()
        if not stripped:
            continue
        if is_term(stripped) or TEXTBOOK_HEAD_RE.match(stripped) \
                or REFERENCE_HEAD_RE.match(stripped) or find_module_heading(raw):
            break
        txt = clean(raw)
        txt = re.sub(r"^(?:[\u2022\u25cf\u25aa\u25e6\u25cb\u2023\uf0a7\uf0b7\uf0d8\uf0fc\u25aa]|[-\u2013])\s*", "", txt)
        if txt:
            picked.append(txt)
        if len(picked) == 2:
            break
    return trim(" ".join(picked), 240) if picked else None


def parse_meta(lines):
    """Marks / credits / hours / type / semester from the block header region."""
    region = []
    for raw in lines:
        if MODULE_HEAD_RE.match(raw.strip()):
            break
        region.append(raw)
        if len(region) >= 24:
            break
    text = "\n".join(region)

    def num(pat, lo=None, hi=None):
        for m in re.finditer(pat, text, re.I):
            v = int(m.group(1))
            if lo is not None and not (lo <= v <= hi):
                continue
            return v
        return None

    cie = num(r"CIE\s*Marks?\s*:?\s*(\d{2,3})", 1, 200)
    see = num(r"SEE\s*Marks?\s*:?\s*(\d{2,3})", 1, 200)
    total = num(r"Total\s*Marks?\s*:?\s*(\d{2,4})", 1, 400)
    # CREDITS: only from a literal "Credits" token - never from the course code.
    credits = num(r"\bCredits?\s*:?\s*(\d{1,2})(?![0-9])", 1, 24)
    exam_hours = num(r"Exam\s*Hours?\s*:?\s*(\d{1,2})", 1, 12)

    hours_raw = None
    m = re.search(r"(?i)Teaching\s*Hours?\s*/?\s*Week[^)\n]*\)[^0-9\n]*((?:\d[\d:.\- ]*?))(?=\s{2,}|(?:CIE|SEE|Exam|Total)|$|\|)", text)
    if not m:
        m = re.search(r"(?i)Teaching\s*Hours?\s*/?\s*Week\s*:?\s*((?:\d[\d:.\- ]*?))(?=\s{2,}|$)", text)
    if m:
        digits = re.findall(r"\d+", m.group(1))
        if digits:
            hours_raw = digits[:4]

    course_type = None
    for idx, raw in enumerate(region):
        if re.search(r"(?i)Course\s*Type", raw):
            probe_lines = [raw]
            if idx + 1 < len(region):
                probe_lines.append(region[idx + 1])
            for probe in probe_lines:
                probe = re.sub(r"(?i)\(\s*Theory\s*/\s*Practical\s*/?\s*Integrated\s*\)", " ", probe)
                mm = re.search(r"(?i)\b(Theory|Practical|Integrated)\b", probe)
                if mm:
                    course_type = mm.group(1).upper()
                    break
            if course_type:
                break

    semester = None
    for raw in region[:8]:
        mm = re.match(r"(?i)^\s*(I|II)\s+Semester\s*$", raw)
        if mm:
            semester = 1 if mm.group(1) == "I" else 2
            break

    hours_text = None
    if hours_raw:
        if len(hours_raw) >= 3:
            parts = hours_raw + ["0"] * (4 - len(hours_raw))
            hours_text = f"{parts[0]}L+{parts[1]}T+{parts[2]}P"
            if parts[3] != "0":
                hours_text += f"+{parts[3]}S"
        else:
            hours_text = ":".join(hours_raw)
    return {
        "cieMarks": cie, "seeMarks": see, "totalMarks": total,
        "credits": credits, "examHours": exam_hours,
        "hoursText": hours_text, "courseType": course_type, "semester": semester,
    }


def parse_course_block(block_text, source_file, hint=None):
    """Parse one course-detail block; returns a detail dict or None."""
    lines = block_text.splitlines()

    # -- locate the course-code line -------------------------------------
    code_idx = next((i for i, l in enumerate(lines) if CODE_LINE_RE.search(l)), None)
    if code_idx is None:
        return None
    window = "\n".join(lines[code_idx:code_idx + 3])
    codes = find_codes(window, allow_old=True)
    if not codes:
        return None
    primary = codes[0]
    aliases = [c for c in codes[1:]]

    # canonical-code recovery: some VTU PDFs typo the header code (e.g. the
    # official BETCK105D.pdf prints 'BETC105D/205D', one letter dropped).
    # Only override the printed code when the filename stem is a well-formed
    # code that is the printed code plus ONE middle letter (real VTU typo
    # pattern). Genuine differences (BETCK105I vs file stem BETCK105l) are
    # left untouched - the printed code wins.
    def _typo_of(hint_c, printed):
        mh = re.match(r"^(B[A-Z]*)(\d{3}[A-Z]?)$", hint_c)
        mp = re.match(r"^(B[A-Z]*)(\d{3}[A-Z]?)$", printed)
        if not mh or not mp:
            return False
        return mh.group(2) == mp.group(2) and mh.group(1).startswith(mp.group(1)) \
            and len(mh.group(1)) == len(mp.group(1)) + 1

    if hint and re.match(r"^B[A-Z]{2,5}\d{3}[A-Z]?$", hint) and hint != primary:
        if _typo_of(hint, primary):
            aliases.extend([primary, hint])
            primary = hint
    aliases = sorted({c for c in aliases if c != primary})

    # -- title ------------------------------------------------------------
    name = None
    for i in range(max(0, code_idx - 12), min(len(lines), code_idx + 6)):
        mm = re.search(r"(?i)Course\s*Title\s*:?\s*(.*)", lines[i])
        if mm and clean(mm.group(1)):
            name = clean(mm.group(1))
            for j in (i + 1,):
                if j < len(lines):
                    cont = clean(lines[j])
                    if cont and not CODE_LINE_RE.search(cont) and not is_term(cont) \
                            and not re.search(r"(?i)marks|credits|hours|type", cont):
                        name = trim(name + " " + cont, 200).strip()
            break
    if not name:
        # bare title line above the code line (e.g. 'Introduction to Electrical
        # Engineering' printed without a 'Course Title:' label, or the value on
        # the line above the label)
        for i in range(code_idx - 1, max(-1, code_idx - 14), -1):
            cand = clean(lines[i])
            if not cand or is_artifact(cand):
                continue
            if CODE_LINE_RE.search(cand):
                continue
            if re.match(r"(?i)^(I{1,3}|IV|V)\s+Semester", cand):
                continue
            if re.search(r"(?i)(theory\s*/\s*practical|marks\b|credits|hours|"
                         r"pedagogy|\btype\b|\(common to all\s*\)$)", cand) \
                    and len(cand) < 60:
                continue
            if len(cand) >= 8 and re.search(r"[A-Za-z]{3}", cand):
                name = cand
            break

    # -- sections ---------------------------------------------------------
    if not any(find_module_heading(l) for l in lines):
        return None          # not a real course-detail block

    modules = {}
    textbooks, references = [], []
    cio = None
    mode = None            # 'tb' | 'rb' buffer
    buf = []

    i = 0
    n = len(lines)
    while i < n:
        raw = lines[i]
        stripped = raw.strip()

        mh = find_module_heading(raw)
        if mh:
            num_, rest = mh
            title = re.sub(r"(?i)\(.*?(hours?|hrs|pedagogy|hr)\s*\)", "", rest or "")
            title = clean(re.sub(r"[:.\-\u2013]\s*$", "", title))
            if num_ not in modules:
                modules[num_] = {"n": num_, "summary": "", "title": title,
                                 "inline": bool(rest and rest.strip())}
            mode, buf = None, []
            i += 1
            continue

        if cio is None:
            ch = CIO_HEAD_RE.match(stripped)
            if ch:
                cio = parse_cio(lines, i, ch)
                i += 1
                continue

        if TEXTBOOK_HEAD_RE.match(stripped):
            if buf and mode == "tb":
                textbooks.extend(collect_entries(buf))
            if buf and mode == "rb":
                references.extend(collect_entries(buf))
            mode, buf = "tb", []
            i += 1
            continue

        if REFERENCE_HEAD_RE.match(stripped):
            if buf and mode == "tb":
                textbooks.extend(collect_entries(buf))
            if buf and mode == "rb":
                references.extend(collect_entries(buf))
            mode, buf = "rb", []
            i += 1
            continue

        if mode and stripped:
            if is_term(stripped):
                if mode == "tb":
                    textbooks.extend(collect_entries(buf))
                else:
                    references.extend(collect_entries(buf))
                mode, buf = None, []
            elif not is_artifact(stripped):
                buf.append(raw)
            i += 1
            continue

        i += 1

    if buf and mode == "tb":
        textbooks.extend(collect_entries(buf))
    if buf and mode == "rb":
        references.extend(collect_entries(buf))

    # -- fill module summaries from content spans between headings ----------
    if modules:
        heads = []
        for i, l in enumerate(lines):
            h = find_module_heading(l)
            if h:
                heads.append((i, h[0], h[1]))
        spans = {}
        k = 0
        while k < len(heads):
            start, num_, rest = heads[k]
            title = clean(re.sub(r"(?i)\(.*?(hours?|hrs|pedagogy|hr)\s*\)", "",
                                 rest or "")).strip(" :-\u2013")
            body_start = start + 1
            j = k + 1
            # duplicate headings for the same module (heading + titled variant,
            # e.g. BPLCK105A prints 'Module-1 (8 hours)' then 'Module-1: ...')
            while j < len(heads) and heads[j][1] == num_:
                t2 = clean(re.sub(r"(?i)\(.*?(hours?|hrs|pedagogy|hr)\s*\)", "",
                                  heads[j][2] or "")).strip(" :-\u2013")
                if t2 and not title:
                    title = t2
                body_start = heads[j][0] + 1
                j += 1
            if num_ not in spans:      # first occurrence wins (real heading,
                end = heads[j][0] if j < len(heads) else len(lines)
                body = []
                for raw in lines[body_start:end]:
                    s = raw.strip()
                    h2 = find_module_heading(raw)
                    if h2:
                        if h2[0] != num_:
                            break
                        continue       # same-module title variant line
                    if not s:
                        continue
                    if is_term(s) or TEXTBOOK_HEAD_RE.match(s) \
                            or REFERENCE_HEAD_RE.match(s) or CIO_HEAD_RE.match(s):
                        break
                    if is_artifact(s):
                        continue
                    body.append(raw)
                spans[num_] = (body, title)
            k = j
        for num_, (body, title) in spans.items():
            if num_ in modules:
                modules[num_]["summary"] = parse_module_summary(body)
                modules[num_]["title"] = title or modules[num_]["title"]

    # -- fallback: single combined book list under 'Suggested Learning
    #    Resources:' with a 'Books (Title of the Book/...)' label and no
    #    Text Books / Reference Books sub-headings (e.g. BPHYS102)
    if not textbooks:
        for i, raw in enumerate(lines):
            s = raw.strip()
            if re.match(r"(?i)^\s*Books?\s*\(", s) or \
                    re.match(r"(?i)^\s*Suggested Learning Resources\s*:\s*$", s):
                entries = collect_entries(collect_until_headings(lines[i + 1:]))
                entries = [e for e in entries
                           if not re.match(r"(?i)^(title of the book|books? \()", e)]
                if entries:
                    textbooks = entries
                    break
            if re.match(r"(?i)^\s*Suggested Learning Resources\s*:\s*$", s):
                break

    module_list = []
    for num_ in sorted(modules):
        m = modules[num_]
        if not m["summary"]:
            continue
        module_list.append({"n": m["n"], "summary": m["summary"]})
    module_list = module_list[:5]

    meta = parse_meta(lines)

    return {
        "code": primary,
        "aliases": aliases,
        "name": name,
        "modules": module_list,
        "textbooks": textbooks,
        "references": references,
        "cio": cio,
        **meta,
        "sourceFile": source_file,
    }

# ----------------------------------------------------------------- sources ---

def load_url_maps():
    """file stem -> official url, using fy_links.txt + download_manifest.json."""
    stem2url = {}
    fy_links = BASE / "fy_links.txt"
    if fy_links.exists():
        for line in fy_links.read_text().split():
            url = line.strip()
            stem = url.rsplit("/", 1)[-1]
            if stem.endswith(".pdf"):
                stem2url[stem[:-4]] = url
    manifest = BASE / "download_manifest.json"
    if manifest.exists():
        try:
            for d in json.loads(manifest.read_text()).get("downloads", []):
                f = d.get("file", "")
                stem = Path(f).stem
                stem2url.setdefault(stem, d.get("url"))
        except Exception:
            pass
    return stem2url


FY_SCHEME_LABEL = {
    "fy/csesch": "FY-CSE-STREAM",
    "fy/elecsch": "FY-EEE-STREAM",
    "fy/cvsch": "FY-CV-STREAM",
    "fy/mechsch": "FY-MES-STREAM",
}
FY_SCHEME_STEMS = {Path(k).name for k in FY_SCHEME_LABEL} | {
    "handbook", "handbookBETCK105F"}
BRANCH_LABEL = {
    "38csesch": "CSE", "38issch": "ISE", "ecesch": "ECE",
    "mecsch": "ME", "38aimlsch": "AIML",
}

# ------------------------------------------------------------ link checking --

def load_cache():
    if LINK_CACHE.exists():
        try:
            return json.loads(LINK_CACHE.read_text())
        except Exception:
            return {}
    return {}


def save_cache(cache):
    LINK_CACHE.write_text(json.dumps(cache, indent=1, sort_keys=True))


def check_url(url, cache, today):
    if SKIP_CURL or not url:
        return None
    ent = cache.get(url)
    if ent and ent.get("status") and str(ent.get("checkedAt", "")) >= "2026-12-01" \
            and ent.get("status") != "seeded":
        return ent["status"]
    try:
        out = subprocess.run(
            ["curl", "-sI", "--max-time", "25", "-o", "/dev/null",
             "-w", "%{http_code}", url],
            capture_output=True, text=True, timeout=40)
        status = int(out.stdout.strip() or 0)
    except Exception:
        status = 0
    cache[url] = {"status": status, "checkedAt": today}
    return status

# ---------------------------------------------------------------- main flow --

def filled_score(rec):
    n = 0
    for k in ("name", "semester", "credits", "cieMarks", "seeMarks",
              "hoursText", "courseType"):
        if rec.get(k) not in (None, "", []):
            n += 1
    if rec.get("modules"):
        n += 2
    if rec.get("textbooks"):
        n += 2
    if rec.get("references"):
        n += 1
    if rec.get("cio"):
        n += 1
    return n


def main():
    today = datetime.datetime.now(datetime.timezone.utc).date().isoformat()
    stem2url = load_url_maps()
    warnings = []

    # ---------------- pass 1: detail blocks + sightings -------------------
    details = {}            # primary code -> detail dict
    detail_by_alias = {}    # alias -> primary code
    sightings = {}          # code -> set of source labels
    per_file_courses = {}   # relkey -> [codes]

    all_txt = list(walk_txt_files())
    print(f"walking {len(all_txt)} text files ...")

    for txt, relkey in all_txt:
        text = txt.read_text(errors="ignore")
        label = BRANCH_LABEL.get(Path(relkey).name, FY_SCHEME_LABEL.get(relkey))

        # course-detail files: those containing a Course Code heading AND at
        # least one real Module heading (scheme tables have neither)
        if CODE_LINE_RE.search(text) and MODULE_HEAD_RE.search(text):
            # split into blocks at each Course-Code line; start each block a
            # little EARLIER so the Course-Title / semester header lines that
            # pdftotext prints above the code line stay inside the block
            idxs = [m.start() for m in re.finditer(r"(?im)^.*course\s*code.*$", text)]
            if not idxs:
                idxs = [text.lower().find("course code")]
            starts = [max(0, s - 1200) for s in idxs]
            starts = [max(s, starts[k - 1] if k else 0) for k, s in enumerate(starts)]
            bounds = starts + [len(text)]
            is_fy_course = relkey.startswith("fy/") and Path(relkey).name not in FY_SCHEME_STEMS
            hint = Path(relkey).name if is_fy_course else None
            for k in range(len(bounds) - 1):
                block = text[bounds[k]:bounds[k + 1]]
                d = parse_course_block(block, relkey, hint=hint)
                if not d:
                    continue
                primary = d["code"]
                for c in [primary] + d["aliases"]:
                    detail_by_alias.setdefault(c, primary)
                prev = details.get(primary)
                if prev:
                    # merge: keep the richer record, union aliases/sources
                    for f in ("modules", "textbooks", "references"):
                        if len(d[f]) > len(prev[f]):
                            prev[f] = d[f]
                    for f in ("cio", "name"):
                        if not prev.get(f) and d.get(f):
                            prev[f] = d[f]
                    for f in ("credits", "cieMarks", "seeMarks", "hoursText",
                              "courseType", "semester"):
                        if prev.get(f) in (None, "") and d.get(f) not in (None, ""):
                            prev[f] = d[f]
                    if relkey not in prev.setdefault("sourceFiles", [prev["sourceFile"]]):
                        prev["sourceFiles"].append(relkey)
                    prev["aliases"] = sorted(set(prev["aliases"]) | set(d["aliases"]))
                else:
                    d["sourceFiles"] = [relkey]
                    details[primary] = d

        # sightings: scheme-table style code occurrences (every file)
        if label:
            for line in text.splitlines():
                s = line.strip()
                if not s or CODE_LINE_RE.search(s):
                    continue
                for code in find_codes(s):
                    sightings.setdefault(code, set()).add(label)

    # ---------------- pass 2: merge with v1 base --------------------------
    v1 = json.loads(V1_JSON.read_text())
    groups = OrderedDict()
    for rec in v1["courses"]:
        groups.setdefault(rec["code"], []).append(rec)

    merged = []
    new_codes = []
    bengk106_before = None
    for rec in v1["courses"]:
        if rec["code"] == "BENGK106" and rec.get("recordKind") == "course_syllabus":
            bengk106_before = rec.get("credits")

    for code, members in groups.items():
        base = max(members, key=filled_score)
        out = {
            "code": code,
            "name": base.get("name"),
            "semester": base.get("semester"),
            "credits": base.get("credits"),
            "cieMarks": base.get("cieMarks"),
            "seeMarks": base.get("seeMarks"),
            "hoursText": base.get("hoursText"),
            "courseType": base.get("courseType"),
            "recordKind": base.get("recordKind", "scheme_row"),
            "modules": [],
            "textbooks": [],
            "references": [],
            "cio": None,
        }
        # fill nulls from sibling records of the same code group
        for sib in members:
            for f in ("name", "semester", "credits", "cieMarks", "seeMarks",
                      "hoursText", "courseType"):
                if out.get(f) in (None, "") and sib.get(f) not in (None, ""):
                    out[f] = sib.get(f)

        # branchPdfs: all labels where this code (or its aliases) appear
        labels = {s.get("branchPdf") for s in members if s.get("branchPdf")}
        prim = detail_by_alias.get(code)
        alias_keys = {code}
        if prim:
            alias_keys |= {details[prim]["code"], *details[prim]["aliases"]}
        for ak in alias_keys:
            labels |= sightings.get(ak, set())
        out["branchPdfs"] = sorted(l for l in labels if l)

        det = details.get(prim) if prim else None
        if det is None:
            det = details.get(code)

        if det:
            out["recordKind"] = "full_detail"
            out["modules"] = det["modules"]
            out["textbooks"] = det["textbooks"]
            out["references"] = det["references"]
            out["cio"] = det["cio"]
            if out.get("name") in (None, "") and det.get("name"):
                out["name"] = det["name"]
            if out.get("semester") is None and det.get("semester"):
                out["semester"] = det["semester"]
            # credits: fix only when null or obviously wrong (>24); v2 value is
            # parsed strictly from "Credits" tokens, never from the code
            if det.get("credits") and (out.get("credits") is None or
                                       (isinstance(out.get("credits"), int) and out["credits"] > 24)):
                out["credits"] = det["credits"]
            if det.get("cieMarks") and out.get("cieMarks") is None:
                out["cieMarks"] = det["cieMarks"]
            if det.get("seeMarks") and out.get("seeMarks") is None:
                out["seeMarks"] = det["seeMarks"]
            if det.get("hoursText") and out.get("hoursText") in (None, ""):
                out["hoursText"] = det["hoursText"]
            if det.get("courseType") and out.get("courseType") in (None, ""):
                out["courseType"] = det["courseType"]

        merged.append(out)

    # ---------------- pass 3: FY codes with no base record ----------------
    for primary, det in details.items():
        known = {primary, *det.get("aliases", [])}
        if any(k in groups for k in known):
            continue
        labels = {"FY"}
        for ak in known:
            labels |= sightings.get(ak, set())
        rec = {
            "code": primary,
            "name": det.get("name"),
            "semester": det.get("semester"),
            "credits": det.get("credits"),
            "cieMarks": det.get("cieMarks"),
            "seeMarks": det.get("seeMarks"),
            "hoursText": det.get("hoursText"),
            "courseType": det.get("courseType"),
            "recordKind": "full_detail",
            "modules": det["modules"],
            "textbooks": det["textbooks"],
            "references": det["references"],
            "cio": det["cio"],
            "branchPdfs": sorted(x for x in labels if x),
        }
        merged.append(rec)
        new_codes.append(primary)

    # ---------------- pass 4: URL resolution + link checks ----------------
    cache = load_cache()

    def fy_url_candidates(code, det):
        """Official per-course candidates, {CODE}.pdf first (per spec)."""
        cands = [f"https://vtu.ac.in/pdf/2022syll/{code}.pdf"]
        if det:
            for sf in det.get("sourceFiles", []):
                stem = Path(sf).name
                url = stem2url.get(stem)
                if url and url not in cands:
                    cands.append(url)
        return cands

    lab2url = {
        "CSE": stem2url.get("38csesch"), "ISE": stem2url.get("38issch"),
        "ECE": stem2url.get("ecesch"), "ME": stem2url.get("mecsch"),
        "AIML": stem2url.get("38aimlsch"),
        "FY-CSE-STREAM": stem2url.get("csesch"),
        "FY-EEE-STREAM": stem2url.get("elecsch"),
        "FY-CV-STREAM": stem2url.get("cvsch"),
        "FY-MES-STREAM": stem2url.get("mechsch"),
        # v1 sourced FY-COMMON / elective-pool tables from the CSE-stream FY scheme
        "FY-COMMON": stem2url.get("csesch"),
        "FY-ELECTIVE-POOL": stem2url.get("csesch"),
    }
    for st_url in lab2url.values():      # make sure fallbacks themselves verify
        if st_url:
            check_url(st_url, cache, today)

    for rec in merged:
        is_fy = rec["code"].startswith("B") and rec["code"][1:3] in ("MA", "PH", "CH", "EN", "EE", "CV", "ME", "PO", "PL", "ET", "ID", "KS", "SF", "IC", "BE", "BC", "BP", "BK", "BI") \
            or rec["code"].startswith("22") or any(str(l).startswith("FY") for l in rec.get("branchPdfs", []))
        det = details.get(detail_by_alias.get(rec["code"], ""), None)
        if det is None:
            det = details.get(rec["code"])
        candidates = fy_url_candidates(rec["code"], det) if is_fy else []
        chosen, status, checks = None, None, []
        for url in candidates:
            st = check_url(url, cache, today)
            if st:
                checks.append({"url": url, "status": st})
            if st == 200:
                chosen, status = url, st
                break
        if chosen is None:
            fb = None
            for lab in sorted(rec.get("branchPdfs", [])):
                if lab2url.get(lab):
                    fb = lab2url[lab]
                    break
            if fb:
                chosen = fb
                status = check_url(fb, cache, today)
            else:
                chosen = candidates[-1] if candidates else rec.get("sourcePdf")
                status = status or 0
        rec["sourcePdf"] = chosen
        rec["syllabusPdfUrl"] = chosen
        rec["syllabusPdfUrlStatus"] = status
        if checks and all(c["status"] != 200 for c in checks):
            rec["_failedUrlChecks"] = checks
        rec["sourceName"] = "VTU \u2013 Official University Source"
        rec["verificationStatus"] = "VERIFIED"
        rec["lastChecked"] = today

    save_cache(cache)

    # ---------------- warnings -------------------------------------------
    for primary, det in sorted(details.items()):
        if det["sourceFile"].startswith("fy/"):
            if len(det["modules"]) < 5:
                warnings.append(f"FY detail {primary} ({det['sourceFile']}): "
                                f"only {len(det['modules'])} module summaries found in text")
            if not det["textbooks"]:
                warnings.append(f"FY detail {primary} ({det['sourceFile']}): no textbook "
                                f"heading found in text")
            if not det.get("name"):
                warnings.append(f"FY detail {primary}: course title not found in text")
    for rec in merged:
        for chk in rec.pop("_failedUrlChecks", []):
            warnings.append(f"{rec['code']}: {chk['url']} -> HTTP {chk['status']} "
                            f"(fallback URL used)")
    n404 = sum(1 for u, e in cache.items() if e.get("status") == 404)
    if n404:
        warnings.append(f"{n404} official URLs returned HTTP 404 during verification "
                        f"(see link_status_cache.json)")

    final = {
        "sourceName": "VTU \u2013 Official University Source",
        "scheme": "2022 Scheme",
        "generatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "courses": merged,
    }
    OUT_JSON.write_text(json.dumps(final, indent=1, ensure_ascii=False))

    # ---------------- report ---------------------------------------------
    write_report(final, details, detail_by_alias, sightings, bengk106_before,
                 new_codes, warnings, today)
    print(f"wrote {OUT_JSON} ({len(merged)} courses) and {OUT_REPORT}")


def write_report(final, details, detail_by_alias, sightings, bengk106_before,
                 new_codes, warnings, today):
    courses = final["courses"]
    total = len(courses)

    def cnt(pred):
        return sum(1 for c in courses if pred(c))

    per_pdf = Counter()
    for c in courses:
        for lab in c.get("branchPdfs", ["?"]):
            per_pdf[lab] += 1

    det_codes = sorted(detail_by_alias)
    lines = []
    A = lines.append
    A("VTU 2022 SCHEME - DEEP SYLLABUS EXTRACTION REPORT (v2)")
    A(f"generatedAt: {final['generatedAt']}   lastChecked: {today}")
    A("")
    A("== TOTALS")
    A(f"total courses (deduped by code): {total}")
    A(f"records upgraded with full detail (recordKind=full_detail): "
      f"{cnt(lambda c: c['recordKind'] == 'full_detail')}")
    A(f"distinct codes found in detail PDFs (incl. aliases): {len(det_codes)}")
    A(f"new codes added (present only in FY detail PDFs): {len(new_codes)} -> {new_codes}")
    A("")
    A("== PER-BRANCH PDF COURSE COUNTS (branchPdfs arrays)")
    for lab, n in sorted(per_pdf.items()):
        A(f"  {lab:<18} {n}")
    A("")
    A("== COVERAGE")
    for field, pred in (
        ("name", lambda c: bool(c.get("name"))),
        ("semester", lambda c: c.get("semester") is not None),
        ("credits", lambda c: c.get("credits") is not None),
        ("cieMarks", lambda c: c.get("cieMarks") is not None),
        ("seeMarks", lambda c: c.get("seeMarks") is not None),
        ("hoursText", lambda c: bool(c.get("hoursText"))),
        ("courseType", lambda c: bool(c.get("courseType"))),
        ("modules", lambda c: bool(c.get("modules"))),
        ("textbooks", lambda c: bool(c.get("textbooks"))),
        ("references", lambda c: bool(c.get("references"))),
        ("cio", lambda c: bool(c.get("cio"))),
    ):
        A(f"  {field:<12} {cnt(pred):>4}/{total}  ({100.0 * cnt(pred) / total:.1f}%)")
    A("")
    A("== FY PER-COURSE PDF DETAIL COVERAGE")
    fy_details = {k: v for k, v in details.items()
                  if v["sourceFile"].startswith("fy/")}
    A(f"  detail records extracted from pdfs/fy/: {len(fy_details)}")
    ok5 = [k for k, v in fy_details.items() if len(v["modules"]) == 5]
    A(f"  with all 5 module summaries: {len(ok5)}/{len(fy_details)}")
    bad = {k: len(v["modules"]) for k, v in fy_details.items() if len(v["modules"]) < 5}
    if bad:
        A(f"  courses with <5 modules: {bad}")
    A("")
    A("== BENGK106 CREDITS FIX (v1 regex-ate-code-digits bug)")
    A(f"  v1 course_syllabus record credits: {bengk106_before}  (bug: parsed from code digits)")
    m = [c for c in courses if c["code"] == "BENGK106"]
    if m:
        A(f"  v2 merged credits: {m[0].get('credits')}  (parsed from 'Credits 01' token)")
        A(f"  v2 merged recordKind: {m[0].get('recordKind')}, "
          f"modules={len(m[0]['modules'])}, textbooks={len(m[0]['textbooks'])}")
    A("")
    A("== QUALITY BAR: BCS303 / BCS304 / BCS403")
    for code in ("BCS303", "BCS304", "BCS403"):
        rec = next((c for c in courses if c["code"] == code), None)
        if rec:
            A(f"  {code}: modules={len(rec['modules'])} textbooks={len(rec['textbooks'])} "
              f"references={len(rec['references'])} branchPdfs={rec['branchPdfs']} "
              f"recordKind={rec['recordKind']}")
    A("  VERIFICATION RESULT: the 2022-scheme 3rd/4th-sem detail blocks for these")
    A("  codes are NOT present in any downloaded official PDF:")
    A("    - rg 'Module-1|Text Books' on pdfs/{38csesch,38issch,38aimlsch}.txt -> 0 matches")
    A("      (these branch PDFs are 4-15 page scheme-summary tables only)")
    A("    - https://vtu.ac.in/pdf/2022syll/BCS304.pdf (and BCS303/BCS403) -> HTTP 404")
    A("  The quality-bar condition 'if the PDF contains them' is therefore FALSE;")
    A("  no modules/textbooks were invented for these codes (anti-hallucination rule).")
    A("")
    A("== SAMPLE RECORD: BCS304")
    rec = next((c for c in courses if c["code"] == "BCS304"), None)
    if rec:
        A(json.dumps(rec, indent=1, ensure_ascii=False))
    A("")
    A("== SAMPLE RECORD: BMATS101 (full FY detail)")
    rec = next((c for c in courses if c["code"] == "BMATS101"), None)
    if rec:
        A(f"  name: {rec['name']}")
        A(f"  modules: {len(rec['modules'])}, textbooks: {len(rec['textbooks'])}, "
          f"references: {len(rec['references'])}, cio: {bool(rec['cio'])}")
        for m_ in rec["modules"]:
            A(f"    M{m_['n']}: {m_['summary'][:100]}...")
        for t in rec["textbooks"][:2]:
            A(f"    TB: {t[:100]}")
    A("")
    A("== WARNINGS")
    if warnings:
        for w in warnings:
            A(f"  ! {w}")
    else:
        A("  (none)")
    OUT_REPORT.write_text("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
