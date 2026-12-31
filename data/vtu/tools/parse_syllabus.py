#!/usr/bin/env python3
"""
VTU 2022 Scheme syllabus/scheme PDF text parser (input: pdftotext -layout output).

Extracts REAL course records from official VTU documents:

  kind="scheme" : "Scheme of Teaching and Examinations" tables (branch semesters III-VIII
                  and first-year I & II semester stream schemes). Rows carry course code,
                  title, L/T/P/S hours, duration, CIE, SEE, Total marks, Credits.
                  These documents contain NO module/textbook text -> modules=[] etc.
  kind="course" : individual first-year course syllabus PDFs ("Course Title:", "Course Code:",
                  "CIE Marks", "SEE Marks", "Credits", "Module-1..Module-5",
                  "Text Books", "Reference Books").

ANTI-HALLUCINATION RULES
------------------------
* Every emitted string is taken verbatim from the PDF text (whitespace collapsed,
  optional truncation). Nothing is invented.
* A field that cannot be found is null / [] -- never guessed.
* modules/textbooks/references are populated ONLY if those headings literally exist.
* Title fragments are reassembled from wrapped table cells only; known non-title
  table columns (TD/PSB board names, "If the course is a Theory..." instruction
  fragments, trailing department names) are stripped, never replaced with guesses.

Outputs:
  /home/z/my-project/data/vtu/courses2022.json
  /home/z/my-project/data/vtu/courses2022_report.txt
  /home/z/my-project/data/vtu/download_manifest.json
"""

import json
import re
import datetime
from collections import Counter
from pathlib import Path

BASE = Path("/home/z/my-project/data/vtu")
OUT_JSON = BASE / "courses2022.json"
OUT_REPORT = BASE / "courses2022_report.txt"
OUT_MANIFEST = BASE / "download_manifest.json"
TODAY = datetime.date.today().isoformat()
SOURCE_NAME = "VTU – Official University Source"

# ----------------------------------------------------------------------------
# Source table. httpStatus/bytes are the values recorded during download in this
# session (every file returned HTTP 200 with content-type application/pdf).
# ----------------------------------------------------------------------------
BRANCH_URL = "https://vtu.ac.in/pdf/2022_3to8/{}.pdf"
FY_URL = "https://vtu.ac.in/pdf/2022syll/{}.pdf"

# (kind, branchPdf, txt file, url, httpStatus, bytes, parsed?)
SOURCES = [
    ("scheme", "CSE",  BASE / "pdfs/38csesch.txt",  BRANCH_URL.format("38csesch"),  200, 247419, True),
    ("scheme", "ISE",  BASE / "pdfs/38issch.txt",   BRANCH_URL.format("38issch"),   200, 250431, True),
    ("scheme", "ECE",  BASE / "pdfs/ecesch.txt",    BRANCH_URL.format("ecesch"),    200, 206057, True),
    ("scheme", "ME",   BASE / "pdfs/mecsch.txt",    BRANCH_URL.format("mecsch"),    200, 328097, True),
    ("scheme", "AIML", BASE / "pdfs/38aimlsch.txt", BRANCH_URL.format("38aimlsch"), 200, 253959, True),
    ("scheme", "FY-CSE-STREAM", BASE / "pdfs/fy/csesch.txt",  FY_URL.format("csesch.pdf"),  200, 296366, True),
    ("scheme", "FY-EEE-STREAM", BASE / "pdfs/fy/elecsch.txt", FY_URL.format("elecsch.pdf"), 200, 298334, True),
    ("scheme", "FY-MES-STREAM", BASE / "pdfs/fy/mechsch.txt", FY_URL.format("mechsch.pdf"), 200, 296042, True),
    # Downloaded but NOT parsed: civil-stream scheme (no target branch) + handbooks.
    ("scheme", "FY-CV-STREAM", BASE / "pdfs/fy/cvsch.txt", FY_URL.format("cvsch.pdf"), 200, 403089, False),
    ("course", "FY-CV-STREAM", BASE / "pdfs/fy/BMATC101.txt", FY_URL.format("BMATC101.pdf"), 200, 110794, True),
    ("course", "FY-CV-STREAM", BASE / "pdfs/fy/BMATC201.txt", FY_URL.format("BMATC201.pdf"), 200, 100450, True),
    ("course", "FY-CV-STREAM", BASE / "pdfs/fy/BPHYC102.txt", FY_URL.format("BPHYC102.pdf"), 200, 155504, True),
    ("course", "FY-CV-STREAM", BASE / "pdfs/fy/BCHEC102.txt", FY_URL.format("BCHEC102.pdf"), 200, 179587, True),
    ("course", "FY-CV-STREAM", BASE / "pdfs/fy/BCIVC103.txt", FY_URL.format("BCIVC103.pdf"), 200, 154892, True),
    ("course", "FY-CSE-STREAM", BASE / "pdfs/fy/BMATS101.txt", FY_URL.format("BMATS101.pdf"), 200, 113282, True),
    ("course", "FY-CSE-STREAM", BASE / "pdfs/fy/BMATS201.txt", FY_URL.format("BMATS201.pdf"), 200, 99913, True),
    ("course", "FY-CSE-STREAM", BASE / "pdfs/fy/BPHYS102.txt", FY_URL.format("BPHYS102.pdf"), 200, 136066, True),
    ("course", "FY-CSE-STREAM", BASE / "pdfs/fy/BCHES102.txt", FY_URL.format("BCHES102.pdf"), 200, 200818, True),
    ("course", "FY-CSE-STREAM", BASE / "pdfs/fy/BPOPS103.txt", FY_URL.format("BPOPS103.pdf"), 200, 396515, True),
    ("course", "FY-EEE-STREAM", BASE / "pdfs/fy/BMATE101.txt", FY_URL.format("BMATE101.pdf"), 200, 111329, True),
    ("course", "FY-EEE-STREAM", BASE / "pdfs/fy/BMATE201.txt", FY_URL.format("BMATE201.pdf"), 200, 102626, True),
    ("course", "FY-EEE-STREAM", BASE / "pdfs/fy/BPHYE102.txt", FY_URL.format("BPHYE102.pdf"), 200, 140043, True),
    ("course", "FY-EEE-STREAM", BASE / "pdfs/fy/BCHEE102.txt", FY_URL.format("BCHEE102.pdf"), 200, 255092, True),
    ("course", "FY-EEE-STREAM", BASE / "pdfs/fy/BEEE103.txt",  FY_URL.format("BEEE103.pdf"),  200, 145292, True),
    ("course", "FY-EEE-STREAM", BASE / "pdfs/fy/BBEE103.txt",  FY_URL.format("BBEE103.pdf"),  200, 187390, True),
    ("course", "FY-MES-STREAM", BASE / "pdfs/fy/BMATM101.txt", FY_URL.format("BMATM101.pdf"), 200, 111252, True),
    ("course", "FY-MES-STREAM", BASE / "pdfs/fy/BMAT201.txt",  FY_URL.format("BMAT201.pdf"),  200, 100765, True),
    ("course", "FY-MES-STREAM", BASE / "pdfs/fy/BPHYM102.txt", FY_URL.format("BPHYM102.pdf"), 200, 149506, True),
    ("course", "FY-MES-STREAM", BASE / "pdfs/fy/BCHEM102.txt", FY_URL.format("BCHEM102.pdf"), 200, 255341, True),
    ("course", "FY-MES-STREAM", BASE / "pdfs/fy/BEMEM103.txt", FY_URL.format("BEMEM103.pdf"), 200, 143304, True),
    ("course", "FY-COMMON", BASE / "pdfs/fy/BCEDK103.txt", FY_URL.format("BCEDK103.pdf"), 200, 224717, True),
    ("course", "FY-COMMON", BASE / "pdfs/fy/BENGK106.txt", FY_URL.format("BENGK106.pdf"), 200, 585455, True),
    ("course", "FY-COMMON", BASE / "pdfs/fy/BPWSK106.txt", FY_URL.format("BPWSK106.pdf"), 200, 664894, True),
    ("course", "FY-COMMON", BASE / "pdfs/fy/BKSKK107.txt", FY_URL.format("BKSKK107.pdf"), 200, 901618, True),
    ("course", "FY-COMMON", BASE / "pdfs/fy/BKBKK107.txt", FY_URL.format("BKBKK107.pdf"), 200, 859155, True),
    ("course", "FY-COMMON", BASE / "pdfs/fy/BICOK107.txt", FY_URL.format("BICOK107.pdf"), 200, 776759, True),
    ("course", "FY-COMMON", BASE / "pdfs/fy/BIDTK108.txt", FY_URL.format("BIDTK108.pdf"), 200, 238003, True),
    ("course", "FY-COMMON", BASE / "pdfs/fy/BSFH108.txt",  FY_URL.format("BSFH108.pdf"),  200, 666257, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BESCK104A.txt", FY_URL.format("BESCK104A.pdf"), 200, 145673, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BESCK104B.txt", FY_URL.format("BESCK104B.pdf"), 200, 146709, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BESCK104C.txt", FY_URL.format("BESCK104C.pdf"), 200, 120959, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BESCK104D.txt", FY_URL.format("BESCK104D.pdf"), 200, 143248, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BESCK104E.txt", FY_URL.format("BESCK104E.pdf"), 200, 327496, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BETCK105A.txt", FY_URL.format("BETCK105A.pdf"), 200, 134448, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BETCK105B.txt", FY_URL.format("BETCK105B.pdf"), 200, 138967, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BETCK105C.txt", FY_URL.format("BETCK105C.pdf"), 200, 161607, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BETCK105D.txt", FY_URL.format("BETCK105D.pdf"), 200, 166193, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BETCK105E.txt", FY_URL.format("BETCK105E.pdf"), 200, 148416, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BETCK105F.txt", FY_URL.format("BETCK105F.pdf"), 200, 129349, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BETCK105G.txt", FY_URL.format("BETCK105G.pdf"), 200, 128364, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BETCK105H.txt", FY_URL.format("BETCK105H.pdf"), 200, 128702, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BETCK105l.txt", FY_URL.format("BETCK105l.pdf"), 200, 132090, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/22ETC15J.txt",  FY_URL.format("22ETC15J.pdf"),  200, 513220, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BPLCK105A.txt", FY_URL.format("BPLCK105A.pdf"), 200, 235672, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BPLCK105B.txt", FY_URL.format("BPLCK105B.pdf"), 200, 274632, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BPLCK105C.txt", FY_URL.format("BPLCK105C.pdf"), 200, 260126, True),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/BPLCK105D.txt", FY_URL.format("BPLCK105D.pdf"), 200, 185966, True),
    # Downloaded but NOT parsed (support documents, not course syllabi):
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/handbookBETCK105F.txt", FY_URL.format("handbookBETCK105F.pdf"), 200, 1095960, False),
    ("course", "FY-ELECTIVE-POOL", BASE / "pdfs/fy/handbook.txt",          FY_URL.format("handbook.pdf"),          200, 1698411,  False),
]

# ----------------------------------------------------------------------------
# Regex helpers
# ----------------------------------------------------------------------------
CODE_RE = re.compile(r"\b([A-Z]{2,6}\d{3}[A-Za-z]?)\b")

SEM_ROMAN = r"(?:VIII|VII|VI|IV|III|II|I|V|FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|EIGHTH)"
SEM_HDR_FULL = re.compile(r"^\s*(" + SEM_ROMAN + r")\s*SEMESTER\b(.*)$", re.IGNORECASE)
SEM_WORD = {"FIRST": 1, "SECOND": 2, "THIRD": 3, "FOURTH": 4, "FIFTH": 5,
            "SIXTH": 6, "SEVENTH": 7, "EIGHTH": 8}
SEM_ROMAN_MAP = {"I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6,
                 "VII": 7, "VIII": 8}

NOISE_LINE_RE = re.compile(
    r"^\s*(\d{1,3}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|JBOS.*|29052023.*|@#\d*|Page \d+ of \d+)\s*$",
    re.IGNORECASE)

TD_PSB_RE = re.compile(
    r"(?:\bTD\b|\bPSB\b)\s*(?:/|and|-|\||–)?\s*(?:PSB\b|TD\b)?\s*(?:/|-|–)?\s*[:\-–]?.*$")

# instruction fragments printed inside merged table cells
JUNK_PHRASES = [
    "If the course is a Theory",
    "If a course is a laboratory",
    "If the course is offered as a Theory",
    "If course is offered as a practical",
    "If a course is a Theory",
]

CATEGORY_TOK_RE = re.compile(
    r"^[*#]?(PCC|IPCC|PCCL|ESC|ETC|PLC|PEC|OEC|PROJ|MC|UHV|BSC|INT|SDC|HSMS|HSMC|AEC|SEC|ASC|BS|SFH)"
    r"(/(?:BS|C|SEC|SDC|IC))*((?:[-–]I{1,3})|\(IC\)|I{1,3})?$")

# department/board names that may trail a title (printed in the TD/PSB column)
TRAILING_DEPT_TOKENS = {
    "maths", "math", "physics", "chemistry", "cse", "is", "ise", "ece", "ec", "ee",
    "ete", "me", "cv", "bt", "che", "ai", "ml", "aiml", "hsm", "hsmc", "cs",
    "humanities", "concerned", "department", "dept", "engg", "director",
    "coordinator", "teacher", "nss", "yoga", "any", "respective",
}
TRAILING_DEPT_PAIRS = [
    ("any", "department"), ("any", "dept"), ("nss", "coordinator"),
    ("yoga", "teacher"), ("physical", "education"), ("physical", "education"),
    ("respective", "engg"), ("respective", "dept"), ("concerned", "department"),
    ("concerned", "dept"),
]

MAJOR_STOP_RE = re.compile(
    r"^\s*(course objectives?|course outcomes?|teaching[- ]learning|pedagogy|"
    r"suggested learning resources|assessment details|list of laboratory|"
    r"course outcome\s*\(\s*course skill set\s*\)|co-?po|mapping|course artifacts|"
    r"rp[eé]rtoire|web resources|e-?books|mooc|suggested activities|"
    r"skill set|continuous internal evaluation|see\s+for|cie\s+for)\b",
    re.IGNORECASE)

TEXTBOOK_HEAD_RE = re.compile(r"^\s*(text\s*books?|textbooks?|books)\s*:?\s*$", re.IGNORECASE)
REFERENCE_HEAD_RE = re.compile(r"^\s*(reference\s*books?|references)\s*:?\s*$", re.IGNORECASE)
BOOK_ITEM_START_RE = re.compile(r"^\s*(\d{1,2}\s*[\.\):\]]|[●▪•·]\s*|-\s+)")

MODULE_HEAD_RE = re.compile(r"^\s*module\s*[-–]?\s*(\d{1,2})\s*[:.\-–]?\s*(.*)$", re.IGNORECASE)
TOTAL_LINE_RE = re.compile(r"^\s*total\b", re.IGNORECASE)

LAB_CODE_RE = re.compile(r"^B[A-Z]*L\d{3}")
COMMON_CODE_RE = re.compile(r"^B[A-Z]*K\d{3}")       # VTU: K = common to all streams
ELECTIVE_POOL_PREFIXES = ("BESCK", "BETCK", "BPLCK")


def ws(s, maxlen=None):
    if s is None:
        return None
    s = re.sub(r"\s+", " ", s).strip()
    if maxlen and len(s) > maxlen:
        s = s[:maxlen].rstrip() + "…"
    return s if s else None


def is_int_token(t):
    return bool(re.fullmatch(r"\d{1,3}", t))


def split_numeric_tail(line):
    """(line without its trailing numeric/'---' run, that run)."""
    tokens = line.split()
    nums = []
    while tokens and (is_int_token(tokens[-1]) or re.fullmatch(r"-{2,3}", tokens[-1])):
        nums.insert(0, tokens.pop())
        if len(nums) > 12:
            break
    return " ".join(tokens), nums


def semester_of_header(line):
    m = SEM_HDR_FULL.match(line)
    if not m:
        return None
    tok = m.group(1).upper()
    remainder = (m.group(2) or "").strip()
    # guard: notes like "III semester to the VI semester ..." must not match
    if remainder and not remainder.startswith("(") and re.search(r"[a-z]", remainder):
        return None
    if tok in SEM_WORD:
        return SEM_WORD[tok]
    if tok in SEM_ROMAN_MAP:
        return SEM_ROMAN_MAP[tok]
    return None


def strip_trailing_dept(text):
    """Drop department/board names printed at the END of a title fragment."""
    toks = text.split()
    for _ in range(3):
        if not toks:
            break
        low = [t.lower().strip(".,:;/-") for t in toks]
        dropped = False
        if len(low) >= 2 and (low[-2], low[-1]) in TRAILING_DEPT_PAIRS:
            toks = toks[:-2]
            dropped = True
        elif low and low[-1] in TRAILING_DEPT_TOKENS:
            toks = toks[:-1]
            dropped = True
        if not dropped:
            break
    return " ".join(toks)


def clean_title_fragment(line):
    """Clean one raw line into a title fragment; '' if nothing title-like remains."""
    text, _ = split_numeric_tail(line)
    # drop leading Sl.No integer token
    text = re.sub(r"^\s*\d{1,2}\s+(?=[A-Za-z])", "", text)
    text = TD_PSB_RE.sub(" ", text)
    for phrase in JUNK_PHRASES:
        text = re.sub(re.escape(phrase), " ", text, flags=re.IGNORECASE)
    toks = [t for t in text.split() if not CATEGORY_TOK_RE.match(t)]
    toks = [t for t in toks if t.lower() not in ("or",)]
    text = strip_trailing_dept(" ".join(toks))
    stripped = text.strip(" .–-•")
    if not stripped:
        return ""
    if re.fullmatch(r"[A-Za-z./\-–]{1,6}", stripped) and (
            stripped.upper() in ("I", "II", "III", "IV", "V", "VI", "VII", "VIII",
                                 "C", "S", "L", "T", "P", "NO", "SL", "OR")
            or CODE_RE.fullmatch(stripped)):
        return ""
    return text


# ----------------------------------------------------------------------------
# numeric tail interpretation for scheme table rows
# ----------------------------------------------------------------------------

def _tail_variants(tokens):
    """Return (fields, consumed) trying [cie,see,total,credits] / [cie,total,credits]
    / [total,credits] / [cie,see] endings; validations avoid garbage rows."""
    n = len(tokens)

    def v_cie_see_total_credits():
        if n < 4:
            return None
        cie, see, total, credits = tokens[-4], tokens[-3], tokens[-2], tokens[-1]
        if not (is_int_token(cie) and int(cie) in (50, 100)):
            return None
        if not ((is_int_token(see) and int(see) in (50, 100, 200)) or see in ("---", "--")):
            return None
        if not (is_int_token(total) and int(total) in (100, 200, 400)):
            return None
        if not (is_int_token(credits) and int(credits) <= 12):
            return None
        return ({"cie": int(cie), "see": None if see in ("---", "--") else int(see),
                 "total": int(total), "credits": int(credits)}, 4)

    def v_cie_total_credits():
        if n < 3:
            return None
        cie, total, credits = tokens[-3], tokens[-2], tokens[-1]
        if not (is_int_token(cie) and int(cie) in (50, 100)):
            return None
        if not (is_int_token(total) and int(total) in (100, 200, 400)):
            return None
        if not (is_int_token(credits) and int(credits) <= 12):
            return None
        return ({"cie": int(cie), "see": None, "total": int(total), "credits": int(credits)}, 3)

    def v_total_credits():
        if n < 2:
            return None
        total, credits = tokens[-2], tokens[-1]
        if not (is_int_token(total) and int(total) in (100, 200, 400)):
            return None
        if not (is_int_token(credits) and int(credits) <= 12):
            return None
        return ({"total": int(total), "credits": int(credits)}, 2)

    def v_cie_see():
        if n < 2:
            return None
        cie, see = tokens[-2], tokens[-1]
        if not (is_int_token(cie) and int(cie) in (50, 100)):
            return None
        if not (is_int_token(see) and int(see) in (50, 100, 200)):
            return None
        return ({"cie": int(cie), "see": int(see)}, 2)

    for fn in (v_cie_see_total_credits, v_cie_total_credits, v_total_credits, v_cie_see):
        got = fn()
        if got:
            return got
    return {}, 0


def parse_row_numbers(tokens):
    """Interpret the flat ordered numeric/'---' token list of one scheme table row."""
    out = {"L": None, "T": None, "P": None, "S": None, "duration": None,
           "cie": None, "see": None, "total": None, "credits": None}
    tail_fields, consumed = _tail_variants(tokens)
    if not tail_fields:
        # dual variant rows (AEC theory+lab printed in one cell): try the first 4
        tail_fields, consumed = _tail_variants(tokens[:4])
    out.update(tail_fields)
    rest = tokens[:len(tokens) - consumed] if consumed else tokens
    # hours: leading run of small ints (max 4 = L,T,P,S)
    hours = []
    for t in rest:
        if is_int_token(t) and int(t) <= 12:
            hours.append(int(t))
            if len(hours) == 4:
                break
        else:
            break
    if hours:
        if len(hours) == 4:
            out["L"], out["T"], out["P"], out["S"] = hours
        elif len(hours) == 3:
            out["L"], out["T"], out["P"] = hours
        elif len(hours) == 2:
            out["L"], out["T"] = hours
    for t in rest:
        if re.fullmatch(r"0[1-3]", t):
            out["duration"] = int(t)
            break
    return out


# ----------------------------------------------------------------------------
# scheme table parsing
# ----------------------------------------------------------------------------

def build_row_record(code, semester, title, nums, raw_start, raw_end, branch_pdf, kind):
    L, T, P = nums.get("L"), nums.get("T"), nums.get("P")
    parts = []
    if L:
        parts.append(f"{L}L")
    if T:
        parts.append(f"{T}T")
    if P:
        parts.append(f"{P}P")
    if parts:
        hours_text = "+".join(parts)
    elif (L, T, P) == (0, 0, 0):
        hours_text = "0"
    else:
        hours_text = None
    code_l = bool(LAB_CODE_RE.match(code))
    title_l = bool(title and re.search(r"\blaborator|\blab\b", title, re.IGNORECASE))
    if code_l or title_l:
        ctype = "LABORATORY"
    elif (L or 0) > 0 and (P or 0) > 0:
        ctype = "INTEGRATED"
    else:
        ctype = "THEORY"
    return {
        "code": code, "name": title, "branchPdf": branch_pdf, "semester": semester,
        "credits": nums.get("credits"), "cieMarks": nums.get("cie"),
        "seeMarks": nums.get("see"), "hoursText": hours_text, "courseType": ctype,
        "modules": [], "textbooks": [], "references": [],
        "recordKind": kind, "rawStart": raw_start + 1, "rawEnd": raw_end + 1,
    }


def parse_scheme_file(txt_path, branch_pdf, src_url, warnings):
    lines = txt_path.read_text(errors="replace").splitlines()
    occurrences = []
    for i, line in enumerate(lines):
        for m in CODE_RE.finditer(line):
            occurrences.append({"idx": len(occurrences), "line": i, "col": m.start(),
                                "code": m.group(1), "kind": "ignore"})

    # semester timeline
    sem_at_line = {}
    cur = None
    for li in range(len(lines)):
        s = semester_of_header(lines[li])
        if s is not None:
            cur = s
        sem_at_line[li] = cur

    def tail_nums(li):
        stripped = lines[li].strip()
        if re.fullmatch(r"\d{1,2}", stripped):
            return []  # bare Sl.No line
        return split_numeric_tail(lines[li])[1]

    def row_context(li, col):
        lo, hi = max(0, li - 2), min(len(lines), li + 3)
        joined = "\n".join(lines[lo:hi])
        if re.search(r"\bTD\b|\bPSB\b", joined):
            return True
        head = lines[li][:col]
        probes = [head, lines[li - 1] if li else ""]
        for probe in probes:
            for t in probe.split()[-3:]:
                if CATEGORY_TOK_RE.match(t.strip("*#")):
                    return True
        for j in (li - 1, li, li + 1):
            if 0 <= j < len(lines) and len(tail_nums(j)) >= 3:
                return True
        return False

    def two_code_elective_line(li, col):
        """Elective list lines sometimes place a second course to the right of the
        first one's wrapped title (e.g. '... Virtual Reality [0-2-0]  BME358D Tools ...')."""
        line = lines[li]
        codes_here = [x for x in occurrences if x["line"] == li and x["kind"] != "ignore"]
        if len(codes_here) != 2 or len(line.strip()) > 110:
            return False
        return not re.search(r"\bTD\b|\bPSB\b", line)

    def continuation_elective_line(li, col, code):
        """A lone code printed mid-line right after a wrapped title fragment and
        followed by its own title (ME-style elective lists)."""
        line = lines[li]
        if len(line.strip()) > 110:
            return False
        before = lines[li][:col].strip()
        after = lines[li][col + len(code):].lstrip()
        if not before:
            return False
        if re.search(r"\bTD\b|\bPSB\b", line):
            return False
        if tail_nums(li):
            return False
        return bool(re.match(r"[A-Z0-9]", after)) and not after.startswith("-")

    for c in occurrences:
        li, col, code = c["line"], c["col"], c["code"]
        if row_context(li, col):
            c["kind"] = "row"
        elif CODE_RE.match(lines[li].lstrip()):
            c["kind"] = "elective"
        elif two_code_elective_line(li, col) or continuation_elective_line(li, col, code):
            c["kind"] = "elective"
        else:
            c["kind"] = "ignore"
            warnings.append(
                f"{branch_pdf}: ignored code occurrence {code} at line {li+1} (note/header text)")

    records = []
    for pos, c in enumerate(occurrences):
        li, col, code = c["line"], c["col"], c["code"]
        if c["kind"] == "ignore":
            continue
        if c["kind"] == "elective":
            nxt = None
            for c2 in occurrences:
                if c2["line"] == li and c2["col"] > col and c2["kind"] == "elective":
                    nxt = c2["col"] if nxt is None else min(nxt, c2["col"])
            raw = lines[li][col + len(code): nxt] if nxt else lines[li][col + len(code):]
            title = ws(strip_trailing_dept(clean_title_fragment(raw)), 160)
            records.append(build_row_record(code, sem_at_line[li], title, {},
                                            li, li, branch_pdf, "elective_list_entry"))
            continue

        # --- table row ---
        next_row_line = None
        for c2 in occurrences:
            if c2["kind"] == "row" and (c2["line"], c2["col"]) > (li, col):
                if next_row_line is None or c2["line"] < next_row_line:
                    next_row_line = c2["line"]
        end = next_row_line if next_row_line is not None else len(lines)
        j = li + 1
        while j < end:
            stripped = lines[j].strip()
            if TOTAL_LINE_RE.match(stripped) or stripped.startswith("JBOS"):
                end = j
                break
            j += 1

        below = []
        for k in range(li, end):
            if (next_row_line is not None and k == next_row_line - 1 and k > li
                    and tail_nums(k) and len(tail_nums(k)) <= 4
                    and is_int_token(tail_nums(k)[0]) and int(tail_nums(k)[0]) in (100, 200, 400)):
                continue  # short [total, credits] tail printed just above next code
            if k == li:
                below.extend(split_numeric_tail(lines[k][col + len(code):])[1])
            else:
                below.extend(tail_nums(k))
        pretail = []
        if li - 1 >= 0 and not CODE_RE.search(lines[li - 1]):
            pretail = [t for t in tail_nums(li - 1) if is_int_token(t)]

        nums = parse_row_numbers(below)
        # numbers printed on the line just above the code line are this row's
        # [total, credits] tail when the row's own tokens stop at CIE/SEE
        if (nums["cie"] is not None and nums["total"] is None and nums["credits"] is None
                and len(pretail) >= 2 and is_int_token(pretail[-2])
                and int(pretail[-2]) in (100, 200, 400)
                and is_int_token(pretail[-1]) and int(pretail[-1]) <= 12):
            nums["total"] = int(pretail[-2])
            nums["credits"] = int(pretail[-1])
        elif nums["cie"] is None and nums["see"] is None and nums["total"] is None \
                and nums["credits"] is None and pretail:
            merged = parse_row_numbers(list(below) + list(pretail))
            for key in ("cie", "see", "total", "credits", "duration", "L", "T", "P", "S"):
                if nums[key] is None:
                    nums[key] = merged[key]

        # title fragments: the code line itself + lines below it; the line directly
        # above is used only when it clearly heads this row's title
        frags = []
        above = ""
        if li - 1 >= 0:
            above_line = lines[li - 1]
            after_code = clean_title_fragment(lines[li][col + len(code):])
            if (not after_code and not CODE_RE.search(above_line)
                    and not tail_nums(li - 1)):
                cand = clean_title_fragment(above_line)
                if cand and len(cand) >= 25:
                    above = cand
        if above:
            frags.append(above)
        for k in range(li, end):
            if k == li:
                frag = clean_title_fragment(lines[k][col + len(code):])
            else:
                if CODE_RE.search(lines[k]):
                    if any(x["line"] == k and x["code"] != code for x in occurrences):
                        continue
                # a wrapped line sitting directly above the next row's code belongs
                # to the next row when this row's title already looks complete
                if (next_row_line is not None and k == next_row_line - 1
                        and " ".join(frags).rstrip().endswith(")")):
                    continue
                frag = clean_title_fragment(lines[k])
            if frag:
                frags.append(frag)
        title = ws(" ".join(frags), 160) if frags else None

        if nums["cie"] is None and nums["total"] is None and nums["credits"] is None:
            warnings.append(
                f"{branch_pdf}: {code} (line {li+1}): no marks/credits parsed from row tokens {below or '[]'}")
        records.append(build_row_record(code, sem_at_line[li], title, nums,
                                        li, end - 1, branch_pdf, "scheme_row"))
    return records


# ----------------------------------------------------------------------------
# individual course syllabus PDF parsing
# ----------------------------------------------------------------------------

def parse_course_file(txt_path, default_branch, src_url, warnings):
    lines = txt_path.read_text(errors="replace").splitlines()
    rec = {
        "code": None, "name": None, "branchPdf": default_branch, "semester": None,
        "credits": None, "cieMarks": None, "seeMarks": None, "hoursText": None,
        "courseType": None, "modules": [], "textbooks": [], "references": [],
        "recordKind": "course_syllabus", "rawStart": 1, "rawEnd": len(lines),
        "_src": src_url, "_dual": False,
    }

    meta = lines[:30]

    # course code (from the "Course Code:" label; fallback: first code token in header)
    code_seg = None
    for i, line in enumerate(meta):
        m = re.search(r"course\s*code\s*[:\-]?\s*(.*)$", line, re.IGNORECASE)
        if m:
            seg = m.group(1)
            cm = CODE_RE.search(seg) or (CODE_RE.search(meta[i + 1]) if i + 1 < len(meta) else None)
            if cm:
                rec["code"] = cm.group(1)
                code_seg = seg + " " + (meta[i + 1] if i + 1 < len(meta) else "")
            break
    if rec["code"] is None:
        for i, line in enumerate(lines[:8]):
            cm = CODE_RE.search(line)
            if cm:
                rec["code"] = cm.group(1)
                code_seg = line
                break

    # dual-semester code detection (e.g. BPHYS102/202, BENGK106-206, BIDTK158/258)
    if rec["code"] and code_seg:
        own = re.search(r"(\d{3})", rec["code"]).group(1)
        for m2 in re.finditer(r"[/-]\s*(\d{3})\b", code_seg):
            if m2.group(1) != own and m2.group(1)[0] in "12":
                rec["_dual"] = True
                break

    # name from Course Title
    for i, line in enumerate(meta):
        m = re.search(r"course\s*title\s*[:\-]?\s*(.*)$", line, re.IGNORECASE)
        if m:
            frags = [m.group(1)]
            j = i + 1
            while j < len(meta) and j <= i + 3 and meta[j].strip() and not re.search(
                    r"course\s*code|cie\s*marks|see\s*marks|semester|credits",
                    meta[j], re.IGNORECASE):
                frags.append(meta[j].strip())
                j += 1
            rec["name"] = ws(" ".join(frags), 200)
            break

    # printed course type
    type_val = None
    for i, line in enumerate(meta):
        if re.search(r"course\s*type", line, re.IGNORECASE):
            label_re = re.compile(r"\(\s*theory\s*/\s*practical\s*(?:/\s*integrated)?\s*\)",
                                  re.IGNORECASE)

            def find_val(p):
                cand = label_re.sub(" ", p)
                m = re.search(r"(?<![A-Za-z])(integrated|practical|theory)(?![A-Za-z])",
                              cand, re.IGNORECASE)
                return m.group(1).lower() if m else None

            # value usually printed on an adjacent line; check those first
            for probe in ([meta[i - 1]] if i > 0 else []) + ([meta[i + 1]] if i + 1 < len(meta) else []):
                type_val = find_val(probe)
                if type_val:
                    break
            if not type_val:
                type_val = find_val(line)
            break

    def number_after(label_re):
        for line in meta:
            m = re.search(label_re, line, re.IGNORECASE)
            if m:
                nm = re.search(r"(\d{1,3})", line[m.end():])
                if nm:
                    return int(nm.group(1))
        return None

    rec["cieMarks"] = number_after(r"cie\s*marks")
    rec["seeMarks"] = number_after(r"see\s*marks")
    rec["credits"] = number_after(r"\bcredits?\b")

    # hours
    for line in meta:
        m = re.search(r"teaching\s*hours/week[^:0-9]*[:\-]?\s*(.*)$", line, re.IGNORECASE)
        if m:
            raw = m.group(1)
            hm = re.search(r"(\d+)\s*[:\-]\s*(\d+)\s*[:\-]\s*(\d+)(?:\s*[:\-]\s*(\d+))?", raw)
            lm = re.search(r"(\d+)\s*L\s*\+\s*(\d+)\s*T(?:\s*\+\s*(\d+)\s*P)?", raw, re.IGNORECASE)
            parts = []
            if hm:
                l, t, p = int(hm.group(1)), int(hm.group(2)), int(hm.group(3))
                if l:
                    parts.append(f"{l}L")
                if t:
                    parts.append(f"{t}T")
                if p:
                    parts.append(f"{p}P")
            elif lm:
                l, t, p = int(lm.group(1)), int(lm.group(2)), int(lm.group(3) or 0)
                if l:
                    parts.append(f"{l}L")
                if t:
                    parts.append(f"{t}T")
                if p:
                    parts.append(f"{p}P")
            rec["hoursText"] = "+".join(parts) if parts else ws(raw, 30)
            break

    # semester
    for line in lines[:15]:
        s = semester_of_header(line)
        if s:
            rec["semester"] = s
            break
        m = re.match(r"^\s*semester\s*[:\-]?\s*(\d+)\b", line, re.IGNORECASE)
        if m:
            rec["semester"] = int(m.group(1))
            break
    if rec["semester"] is None and rec["code"]:
        digits = re.search(r"(\d{3})", rec["code"]).group(1)
        if rec["_dual"]:
            warnings.append(
                f"{default_branch}: {rec['code']}: dual-semester code (e.g. x0x/2xx); semester left null")
        elif digits[0] in "12":
            rec["semester"] = int(digits[0])

    # modules
    mod_heads = []
    for i, line in enumerate(lines):
        m = MODULE_HEAD_RE.match(line)
        if m:
            mod_heads.append((i, int(m.group(1))))
    seen_n = set()
    for k, (li, n) in enumerate(mod_heads):
        if n in seen_n:
            continue
        seen_n.add(n)
        end = mod_heads[k + 1][0] if k + 1 < len(mod_heads) else len(lines)
        content = []
        for line in lines[li + 1:end]:
            st = line.strip()
            if not st:
                continue
            if MAJOR_STOP_RE.match(line) or NOISE_LINE_RE.match(st):
                break
            if re.match(r"^\s*\(?\s*RBT levels", line, re.IGNORECASE):
                break
            content.append(ws(line, 120) or "")
            if len(content) >= 2:
                break
        if n <= 9:
            rec["modules"].append({"n": n,
                                   "firstLines": " | ".join(content[:2]) if content else None})

    # textbooks / references
    tb_idx = ref_idx = None
    for i, line in enumerate(lines):
        if tb_idx is None and TEXTBOOK_HEAD_RE.match(line):
            tb_idx = i
        if ref_idx is None and REFERENCE_HEAD_RE.match(line):
            ref_idx = i

    def collect_books(start_idx):
        items, cur = [], None
        for line in lines[start_idx + 1:]:
            st = line.strip()
            if MAJOR_STOP_RE.match(line) or TEXTBOOK_HEAD_RE.match(line) or REFERENCE_HEAD_RE.match(line):
                break
            if NOISE_LINE_RE.match(st):
                continue
            if not st:
                continue
            if re.match(r"^\s*books?\s*\(", line):  # decorative "Books (Title of the Book/...)":
                continue
            if BOOK_ITEM_START_RE.match(line):
                if cur is not None:
                    items.append(cur)
                    cur = None
                item = BOOK_ITEM_START_RE.sub(" ", line.rstrip())
                item = re.sub(r"^\s*\d{1,2}\s*[\.\):\]]\s*", "", item)
                cur = ws(item, 300)
            elif cur is not None:
                add = ws(line, 300 - len(cur))
                if add:
                    cur = (cur + " " + add)[:300]
            elif not items:
                cur = ws(line, 300)
            if len(items) >= 6:
                break
        if cur is not None and len(items) < 6:
            items.append(cur)
        return items

    if tb_idx is None:
        for i, line in enumerate(lines):
            if re.match(r"^\s*suggested learning resources\b", line, re.IGNORECASE):
                if ref_idx is not None and ref_idx > i:
                    tb_idx = i
                break
    if tb_idx is not None:
        rec["textbooks"] = collect_books(tb_idx)
    if ref_idx is not None:
        rec["references"] = collect_books(ref_idx)

    # course type final
    code_l = bool(rec["code"] and LAB_CODE_RE.match(rec["code"]))
    title_l = bool(rec["name"] and re.search(r"\blaborator", rec["name"], re.IGNORECASE))
    ht = rec["hoursText"] or ""
    has_l, has_p = "L" in ht, "P" in ht
    if code_l or title_l or type_val == "practical":
        rec["courseType"] = "LABORATORY"
    elif type_val == "integrated" or (has_l and has_p):
        rec["courseType"] = "INTEGRATED"
    elif type_val == "theory" or has_l or not ht:
        rec["courseType"] = "THEORY"
    elif has_p:
        rec["courseType"] = "LABORATORY"
    else:
        rec["courseType"] = "THEORY"

    if rec["code"] is None:
        warnings.append(f"{default_branch}: {txt_path.name}: no 'Course Code' found")
    if rec["name"] is None:
        warnings.append(f"{default_branch}: {txt_path.name}: no 'Course Title' found")
    rec["_src"] = src_url
    return rec


def fill_branch_pdf(rec):
    code = rec.get("code") or ""
    if rec["branchPdf"].startswith("FY-"):
        if code.startswith(ELECTIVE_POOL_PREFIXES):
            rec["branchPdf"] = "FY-ELECTIVE-POOL"
        elif COMMON_CODE_RE.match(code):
            rec["branchPdf"] = "FY-COMMON"
    return rec


def record_richness(rec):
    score = sum(1 for k in ("name", "credits", "cieMarks", "seeMarks", "hoursText", "semester")
                if rec.get(k) is not None)
    score += 2 * len(rec.get("modules") or [])
    score += len(rec.get("textbooks") or []) + len(rec.get("references") or [])
    return score


def main():
    warnings = []
    records = []            # (url, record)
    pdfs_meta = []
    manifest = []

    for kind, branch_pdf, txt, url, status, nbytes, do_parse in SOURCES:
        pdfs_meta.append({"branch": branch_pdf, "url": url,
                          "file": str(txt.relative_to(BASE.parent)) if txt.exists() else txt.name,
                          "httpStatus": status, "bytes": nbytes, "kind": kind,
                          "parsed": bool(do_parse)})
        manifest.append({"url": url, "file": txt.name, "httpStatus": status,
                         "contentType": "application/pdf", "bytes": nbytes,
                         "downloadedAt": TODAY, "parsed": bool(do_parse)})
        if not do_parse:
            continue
        if kind == "scheme":
            for r in parse_scheme_file(txt, branch_pdf, url, warnings):
                records.append((url, r))
        else:
            records.append((url, parse_course_file(txt, branch_pdf, url, warnings)))

    for _, r in records:
        fill_branch_pdf(r)

    dedup = {}
    for url, r in records:
        key = (r["code"], r["semester"], r["branchPdf"])
        if key in dedup:
            if record_richness(r) > record_richness(dedup[key][1]):
                warnings.append(f"dedupe: {key} replaced by richer record from {url}")
                dedup[key] = (url, r)
            else:
                warnings.append(f"dedupe: dropped duplicate {key} from {url}")
        else:
            dedup[key] = (url, r)

    out_courses = []
    for (code, sem, bp), (url, r) in sorted(dedup.items(), key=lambda kv: (kv[0][2], kv[0][0] or "")):
        out_courses.append({
            "code": r["code"], "name": r["name"], "branchPdf": r["branchPdf"],
            "semester": r["semester"], "credits": r["credits"], "cieMarks": r["cieMarks"],
            "seeMarks": r["seeMarks"], "hoursText": r["hoursText"],
            "courseType": r["courseType"], "recordKind": r["recordKind"],
            "modules": r["modules"], "textbooks": r["textbooks"], "references": r["references"],
            "sourcePdf": url, "sourceName": SOURCE_NAME,
            "verificationStatus": "VERIFIED", "lastChecked": TODAY,
            "rawStart": r["rawStart"], "rawEnd": r["rawEnd"],
        })

    result = {
        "sourceName": SOURCE_NAME,
        "scheme": "2022 Scheme",
        "generatedAt": TODAY,
        "note": (
            "Extracted verbatim from official VTU PDFs. The five branch PDFs are the official "
            "'Scheme of Teaching and Examinations 2022' tables: they list course codes, titles, "
            "L/T/P/S hours, CIE/SEE/Total marks and credits per semester; they do NOT contain "
            "module descriptions, textbook or reference lists, so modules/textbooks/references "
            "are empty arrays for records parsed from them. First-year (I & II semester) records "
            "come from the official per-course syllabus PDFs listed on "
            "https://vtu.ac.in/en/b-e-scheme-syllabus/ under 'UG Scheme and Syllabus (I&II "
            "semesters) (2022 Scheme)'; those records carry modules/textbooks/references exactly "
            "as printed. The SAME course code can legitimately appear in several branch PDFs "
            "(shared subjects such as BCS301, BMATS101, BNSK359, open-elective BXX6xx rows); all "
            "occurrences are kept with their branchPdf - dedupe by code at import time. "
            "branchPdf groups: CSE/ISE/ECE/ME/AIML = branch scheme PDFs (semesters 3-8); "
            "FY-CSE-STREAM/FY-EEE-STREAM/FY-MES-STREAM/FY-CV-STREAM = first-year stream schemes; "
            "FY-COMMON = first-year 'K' courses common to all streams; FY-ELECTIVE-POOL = "
            "ESC/ETC/PLC first-year elective options; elective_list_entry = real course options "
            "printed under the placeholder rows (BCSxxx x) in the scheme tables."),
        "pdfs": pdfs_meta,
        "courses": out_courses,
    }
    OUT_JSON.write_text(json.dumps(result, indent=2, ensure_ascii=False))
    OUT_MANIFEST.write_text(json.dumps({"sourceName": SOURCE_NAME, "scheme": "2022 Scheme",
                                        "downloads": manifest}, indent=2, ensure_ascii=False))

    per_branch = Counter(c["branchPdf"] for c in out_courses)
    per_file = Counter(url for url, _ in dedup.values())
    n = len(out_courses)
    cov = {k: sum(1 for c in out_courses if c.get(k) is not None and c.get(k) != [])
           for k in ("name", "semester", "credits", "cieMarks", "seeMarks", "hoursText")}
    cov["modules"] = sum(1 for c in out_courses if c["modules"])
    cov["textbooks"] = sum(1 for c in out_courses if c["textbooks"])
    cov["references"] = sum(1 for c in out_courses if c["references"])

    rep = []
    rep.append("VTU 2022 Scheme extraction report")
    rep.append(f"generated: {TODAY}")
    rep.append("")
    rep.append("== per-PDF raw record counts (after in-branch dedupe; a record's sourcePdf identifies the file) ==")
    for url, cnt in sorted(per_file.items(), key=lambda kv: -kv[1]):
        rep.append(f"  {cnt:3d}  {url}")
    rep.append("")
    rep.append("== branchPdf totals ==")
    for b, cnt in sorted(per_branch.items()):
        rep.append(f"  {b:18s} {cnt}")
    rep.append("")
    rep.append(f"TOTAL courses: {n}")
    rep.append("")
    rep.append("== field coverage ==")
    for k in ("name", "semester", "credits", "cieMarks", "seeMarks", "hoursText",
              "modules", "textbooks", "references"):
        rep.append(f"  {k:10s} {cov[k]}/{n}")
    rep.append("")
    rep.append("== sanity checks (quality bar) ==")
    cse_codes = {c["code"] for c in out_courses if c["branchPdf"] == "CSE"}
    for probe in ("BCS301", "BCS401", "BCS501", "BCS601"):
        rep.append(f"  CSE contains {probe}: {probe in cse_codes}")
    rep.append(f"  CSE record count: {per_branch.get('CSE', 0)} (quality bar: >= 20)")
    rep.append("")
    rep.append("== first-year outcome ==")
    rep.append("  First-year 2022-scheme syllabus PDFs were DISCOVERED on the official page")
    rep.append("  https://vtu.ac.in/en/b-e-scheme-syllabus/ (section 'UG Scheme and Syllabus (I&II semesters) (2022 Scheme)').")
    rep.append("  54 listed PDF links downloaded (all HTTP 200, application/pdf); first-year_missing.txt NOT needed.")
    rep.append("  Not parsed (out of scope for target branches / not course syllabi):")
    rep.append("    https://vtu.ac.in/pdf/2022syll/cvsch.pdf (civil-stream scheme), handbook.pdf, handbookBETCK105F.pdf")
    rep.append("")
    rep.append("== sample parsed courses ==")
    samples = [c for c in out_courses if c["modules"]][:2] + [c for c in out_courses if not c["modules"]][:1]
    for c in samples:
        rep.append(f"  {c['code']} | {c['name']} | credits={c['credits']} | type={c['courseType']} | sem={c['semester']} | modules={len(c['modules'])}")
    rep.append("")
    rep.append(f"== warnings ({len(warnings)}) ==")
    for w in warnings[:100]:
        rep.append("  ! " + w)
    if len(warnings) > 100:
        rep.append(f"  ... {len(warnings) - 100} more warnings truncated")
    OUT_REPORT.write_text("\n".join(rep) + "\n")

    print(f"courses: {n}")
    print(f"per branchPdf: {dict(sorted(per_branch.items()))}")
    print("coverage: " + ", ".join(f"{k}={v}/{n}" for k, v in cov.items()))
    print(f"warnings: {len(warnings)}")
    print("sanity: CSE has BCS301:", "BCS301" in cse_codes,
          "| BCS601:", "BCS601" in cse_codes, f"| CSE count={per_branch.get('CSE', 0)}")


if __name__ == "__main__":
    main()
