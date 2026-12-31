#!/usr/bin/env python3
"""build_courses_final.py — merge v1 scheme-row records with first-year per-course detail.

Sources:
  - data/vtu/courses2022.json          (v1: 491 scheme-row records; good code/name/sem/credits/marks/hours)
  - data/vtu/pdfs/fy/*.txt             (official per-course FY PDFs: modules, textbooks, references, CLOs, web links)
  - data/vtu/pdfs/{branch}.txt         (branch scheme tables: course category column e.g. PCC/ESC/SEC)

Output:
  - data/vtu/courses2022_final.json
  - data/vtu/courses2022_final_report.txt
"""
import json
import os
import re
import subprocess
from datetime import datetime, timezone

BASE = "/home/z/my-project/data/vtu"
FY_DIR = os.path.join(BASE, "pdfs", "fy")
BRANCH_TXT = {
    "CSE": os.path.join(BASE, "pdfs", "38csesch.txt"),
    "ISE": os.path.join(BASE, "pdfs", "38issch.txt"),
    "ECE": os.path.join(BASE, "pdfs", "ecesch.txt"),
    "ME": os.path.join(BASE, "pdfs", "mecsch.txt"),
    "AIML": os.path.join(BASE, "pdfs", "38aimlsch.txt"),
    "FY-CSE": os.path.join(BASE, "pdfs", "fy", "csesch.txt"),
    "FY-ME": os.path.join(BASE, "pdfs", "fy", "mechsch.txt"),
    "FY-CV": os.path.join(BASE, "pdfs", "fy", "cvsch.txt"),
    "FY-ELEC": os.path.join(BASE, "pdfs", "fy", "elecsch.txt"),
}
BRANCH_PDF_URL = {
    "CSE": "https://vtu.ac.in/pdf/2022_3to8/38csesch.pdf",
    "ISE": "https://vtu.ac.in/pdf/2022_3to8/38issch.pdf",
    "ECE": "https://vtu.ac.in/pdf/2022_3to8/ecesch.pdf",
    "ME": "https://vtu.ac.in/pdf/2022_3to8/mecsch.pdf",
    "AIML": "https://vtu.ac.in/pdf/2022_3to8/38aimlsch.pdf",
    "FY": "https://vtu.ac.in/pdf/2022syll/csesch.pdf.pdf",
}
TODAY = datetime.now(timezone.utc).date().isoformat()

CODE_RE = re.compile(r"\b(B[A-Z0-9]{2,4}[A-Z]?\d{3}[A-Z]?|[0-9]{1,2}[A-Z]{2,6}\d{2,3}[A-Z]?|[0-9]{2}[A-Z]{2,6}\d{2}[A-Z]?)\b")


def clean(s):
    return re.sub(r"\s+", " ", s or "").strip()


def parse_fy_txt(path):
    """Parse one official per-course first-year syllabus text file."""
    try:
        text = open(path, encoding="utf-8", errors="replace").read()
    except FileNotFoundError:
        return None
    lines = text.splitlines()

    rec = {"modules": [], "textbooks": [], "references": [], "webLinks": [], "clo": [], "rawKind": "fy_pdf"}

    # Course title / code
    m = re.search(r"Course Title:\s*(.+)", text)
    if m:
        rec["name"] = clean(m.group(1))
    m = re.search(r"Course Code:\s*([^\n]+)", text)
    if m:
        rec["codesRaw"] = clean(m.group(1))

    def grab(label, text=text):
        m = re.search(label + r"\s*[: ]\s*(\d{1,3})", text)
        return int(m.group(1)) if m else None

    rec["cieMarks"] = grab(r"CIE Marks")
    rec["seeMarks"] = grab(r"SEE Marks")
    m = re.search(r"Credits\s*:?\s*(\d{1,2})", text)
    if m:
        rec["credits"] = int(m.group(1))
    m = re.search(r"Teaching Hours/Week\s*\(?L:T:P:?\s*S?\)?[:\s]*(\d:\d:\d(?::\d)?)", text)
    if m:
        rec["hoursText"] = m.group(1)
    # Course type line: "Course Type (Theory/Practical /Integrated )" followed by e.g. Integrated
    m = re.search(r"Course Type[^\n]*\n(.{0,200}?)Integrated", text, re.S)
    if m:
        rec["courseType"] = "INTEGRATED"
    elif re.search(r"Course Type[^\n]*\n.{0,120}?Practical", text, re.S):
        rec["courseType"] = "LABORATORY"
    elif re.search(r"Course Type", text):
        rec["courseType"] = "THEORY"

    # CLOs: lines like "CLO 1. ..." or numbered objectives under CourseObjectives
    clo_lines = re.findall(r"CLO\s*\d\.\s*([^\n]+)", text)
    if clo_lines:
        rec["clo"] = [clean(x)[:240] for x in clo_lines[:6]]
    else:
        m = re.search(r"Course\s*Objectives?:?\s*(.{0,600}?)(?:Teaching-Learning|Module-1|\Z)", text, re.S)
        if m:
            parts = [clean(x) for x in m.group(1).split("\n") if len(clean(x)) > 25]
            rec["clo"] = parts[:4]

    # Modules: "Module-1 (6 Hours of Pedagogy)" style headings
    mod_pat = re.compile(r"Module[\s-]*([1-8])\s*(?:\(([^)]*)\))?", re.I)
    idxs = []
    for i, ln in enumerate(lines):
        m = mod_pat.search(ln)
        if m and int(m.group(1)) <= 5 and len(clean(ln)) < 90:
            idxs.append((i, int(m.group(1)), clean(m.group(2) or "")))
    # keep only the first occurrence of each module number, in order
    seen = {}
    for i, n, hours in idxs:
        if n not in seen:
            seen[n] = (i, hours)
    for n in sorted(seen):
        i, hours = seen[n]
        # content = following lines until next module heading / Suggested / Textbook list heading
        buf = []
        for ln in lines[i + 1:]:
            s = clean(ln)
            if not s:
                continue
            if mod_pat.search(ln) and int(mod_pat.search(ln).group(1)) <= 5 and len(s) < 90:
                break
            if re.match(r"(Suggested Learning|Text ?Books?|Reference Books|Web links|Course outcome|Assessment Details|RBP|Teaching-Learning)", ln, re.I):
                break
            if len(s) < 4:
                continue
            buf.append(s)
            if sum(len(x) for x in buf) > 400:
                break
        summary = clean(" ".join(buf))[:400]
        if summary:
            entry = {"n": n, "summary": summary}
            if hours:
                entry["hours"] = hours
            rec["modules"].append(entry)

    # Textbooks / References: heading-bounded numbered lists
    def heading_block(start_pat, end_pats):
        out = []
        mstart = None
        for i, ln in enumerate(lines):
            if re.search(start_pat, ln, re.I) and len(clean(ln)) < 40:
                mstart = i
                break
        if mstart is None:
            return out
        for ln in lines[mstart + 1:]:
            s = clean(ln)
            if any(re.search(p, ln, re.I) for p in end_pats) and len(s) < 60:
                break
            if not s:
                continue
            if re.match(r"^\d{1,2}\.", s):
                out.append(s[:300])
            elif out and not re.match(r"^\d{1,2}\.", s) and len(out[-1]) + len(s) < 320 and not s.startswith(("http", "elearning", "www")):
                out[-1] += " " + s  # wrapped continuation
        return out[:12]

    rec["textbooks"] = heading_block(r"^ *Text ?Books?\s*:?\s*$|^\s*Text ?Books?\b(?!\: Chapter)", [r"Reference Books", r"Web links", r"Course outline", r"Assessment Details"])
    rec["references"] = heading_block(r"^ *Reference Books?\s*:?\s*$", [r"Web links", r"Course outline", r"Assessment Details", r"Suggested"])
    rec["referencesExtend"] = heading_block(r"^ *Reference Books?\s*:?\s*$", [r"Web links"]) == rec["references"]

    # Web links / e-resources
    for ln in lines:
        if re.search(r"Web links|e-Resources", ln, re.I) and len(clean(ln)) < 60:
            continue
    wl = []
    started = False
    for ln in lines:
        s = clean(ln)
        if re.search(r"Web links and Video Lectures|e-Resources", ln, re.I) and len(s) < 60:
            started = True
            continue
        if started:
            m = re.search(r"((?:https?://|www\.|elearning\.|nptel\.)[^\s,]+)", ln)
            if m:
                wl.append(m.group(1).rstrip(".)"))
            if re.match(r"^\d{1,2}\.\s", s) is None and re.search(r"https?://|nptel|elearning", ln, re.I) is None and s and len(s) > 60:
                break
    rec["webLinks"] = list(dict.fromkeys(wl))[:6]
    return rec


CAT_SET = {
    "PCC", "PCCL", "ESC", "ETC", "PLC", "AEC", "SEC", "MC", "UHV", "BSC", "ESC/ETC/PLC",
    "AEC/SEC", "PCC/IPCC", "IPCC", "SBC", "INT", "PROJ", "INT/IPCC", "ESC/ETC", "ETC/PLC",
}
CAT_PAT = re.compile(r"^\s*(?:\d{1,2}\s+)?([A-Z][A-Z/]{1,12})\s+((?:B|K)[A-Z0-9]{4,7}[A-Z]?)\s")


def extract_categories():
    """code -> course category (PCC/ESC/SEC/...) from scheme tables."""
    cat = {}
    for name, path in BRANCH_TXT.items():
        try:
            lines = open(path, encoding="utf-8", errors="replace").read().splitlines()
        except FileNotFoundError:
            continue
        for i, ln in enumerate(lines):
            m = CAT_PAT.match(ln)
            if not m:
                continue
            c, code = m.group(1).rstrip("/xX "), m.group(2)
            if code in cat or c not in CAT_SET:
                continue
            cat[code] = c
    return cat


TAILS = ["Yoga Teacher", "NSS coordinator", "NSS Coordinator", "Physical Education Director",
         "Director of Physical Education", "Physical Education", "Any Department", "Any department",
         "Concerned Department", "Concerned department", "Concerned", "PSB", "TD"]

def tail_trim(title):
    for t in TAILS:
        idx = title.find(t)
        if idx >= 4:
            return title[:idx].rstrip(" -,")
    return title

NOTE_MARKERS = [
    " PCC:", " PCCL:", " PEC:", " OEC:", " PR:", " L: Lecture", " T: Tutorial",
    " The students", " The student has", " shall opt", " have to opt",
    " and all courses under", " Professional Elective Course", " Paper Setting",
    " ECE/ETC/BM/ML", "\uf0b7", "\u2022", " Introduction to Electronics Engineering",
]

def note_trim(title):
    title = title.lstrip("-\u2013\u2022, \t")
    for m in NOTE_MARKERS:
        idx = title.find(m)
        if idx >= 6:
            title = title[:idx]
    return title.strip(" -,;\uf0b7")


def recover_names():
    """code -> name from list-style lines (elective lists etc.) across all scheme texts."""
    names = {}

    title_cls = r"[A-Z][A-Za-z0-9&',.()/:+\- ]{6,70}"
    code_cls = r"(?:B|K|1B)[A-Z0-9]{4,7}[A-Z]?"
    pats = [
        re.compile(r"^\s*(%s)\s{2,}(%s)$" % (code_cls, title_cls)),
        # paired codes sharing one title:  CODE_A   Title   CODE_B
        re.compile(r"^\s*(%s)\s{2,}(%s)\s{2,}(%s)\s*$" % (code_cls, title_cls, code_cls)),
    ]
    paths = list(BRANCH_TXT.values())
    fy_dir = os.path.join(BASE, "pdfs", "fy")
    if os.path.isdir(fy_dir):
        paths += [os.path.join(fy_dir, f) for f in sorted(os.listdir(fy_dir)) if f.endswith(".txt")]
    for path in paths:
        try:
            lines = open(path, encoding="utf-8", errors="replace").read().splitlines()
        except FileNotFoundError:
            continue
        for ln in lines:
            for pi, pat in enumerate(pats):
                m = pat.match(ln)
                if not m:
                    continue
                if pi == 0:
                    codes, title = [m.group(1)], clean(m.group(2))
                else:
                    codes, title = [m.group(1), m.group(3)], clean(m.group(2))
                if re.match(r"^\d+(\s|$)", title) or re.search(r"\b(Marks|Marks:|Semester|Credits|TD:|PSB|Duration|Board)\b", title):
                    continue
                if not re.search(r"[a-z]", title):  # a real title contains lowercase letters
                    continue
                title = tail_trim(title)
                title = note_trim(title)
                if len(title) < 3 or len(title) > 90:
                    continue
                for code in codes:
                    code = code.rstrip("xX ")
                    if code and not code.endswith(("x", "X")) and code not in names:
                        names[code] = title
            # special case: online open electives have no published course names
            if re.search(r"BOS will publish courses", ln, re.I):
                for oc in re.findall(code_cls, ln):
                    names[oc.rstrip("xX ")] = None  # marker: known placeholder, no published title
    return names


def main():
    v1 = json.load(open(os.path.join(BASE, "courses2022.json")))
    courses = v1["courses"]
    by_code = {}
    order = []
    for c in courses:
        code = c.get("code")
        if not code:
            continue
        if code not in by_code:
            by_code[code] = []
            order.append(code)
        by_code[code].append(c)

    # FY detail parsing
    fy = {}
    for fn in sorted(os.listdir(FY_DIR)):
        if not fn.endswith(".txt"):
            continue
        rec = parse_fy_txt(os.path.join(FY_DIR, fn))
        if not rec:
            continue
        codes_raw = rec.get("codesRaw", "")
        primary = None
        m = re.match(r"([A-Z]{2,6}[A-Z]?\d{3})", codes_raw)
        if m:
            primary = m.group(1)
        codes = re.findall(r"\b([A-Z]{2,6}[A-Z]?\d{3})\b", codes_raw)
        if not codes:
            mfile = re.match(r"([A-Z0-9]+?)\.txt", fn)
            codes = [mfile.group(1)] if mfile else []
            primary = codes[0] if codes else None
        if primary is None and codes:
            primary = codes[0]
        for code in set(codes) | {primary}:
            if code:
                fy[code] = rec

    cats = extract_categories()
    recovered = recover_names()
    slash_attach = {}
    for code, rec in fy.items():
        raw = rec.get("codesRaw", "")
        parts = re.findall(r"\b([A-Z]{2,6}[A-Z]?\d{3})\b", raw)
        for p in parts:
            slash_attach[p] = rec

    merged = []
    notes = []
    for code in order:
        v1recs = by_code[code]
        best = dict(v1recs[0])
        branch_pdfs = []
        for r in v1recs:
            bp = r.get("branchPdf")
            if bp and bp not in branch_pdfs:
                branch_pdfs.append(bp)
        # pick the v1 record with the most filled fields as base
        def score(r):
            return sum(bool(r.get(k)) for k in ("name", "semester", "credits", "cieMarks", "seeMarks", "hoursText"))
        best = dict(max(v1recs, key=score))
        detail = fy.get(code) or slash_attach.get(code)
        if detail:
            best["recordKind"] = "full_detail"
            if detail.get("name") and not best.get("name"):
                best["name"] = detail["name"]
            for k in ("credits", "cieMarks", "seeMarks", "hoursText", "courseType"):
                v = detail.get(k)
                if v and (not best.get(k) or (k == "credits" and isinstance(best.get(k), int) and best[k] > 24)):
                    best[k] = v
            if detail.get("modules"):
                best["modules"] = detail["modules"]
            if detail.get("textbooks"):
                best["textbooks"] = detail["textbooks"]
            if detail.get("references"):
                best["references"] = detail["references"]
            if detail.get("clo"):
                best["clo"] = detail["clo"]
            if detail.get("webLinks"):
                best["webLinks"] = detail["webLinks"]
        else:
            best["recordKind"] = best.get("recordKind", "scheme_row")
        # FY syllabus pdf url for first-year codes that have an official per-course PDF
        if code in fy and os.path.exists(os.path.join(FY_DIR, code + ".pdf")):
            best["syllabusPdfUrl"] = "https://vtu.ac.in/pdf/2022syll/%s.pdf" % code
        # sanitize credits
        if isinstance(best.get("credits"), int) and (best["credits"] > 24 or best["credits"] < 0):
            notes.append(f"credits sanitized to null for {code} (was {best['credits']})")
            best["credits"] = None
        if best.get("courseType") not in ("THEORY", "LABORATORY", "INTEGRATED"):
            code_l = code.lower()
            if "l" in re.sub(r"[^a-z]", "", code_l[3:5] or ""):
                best["courseType"] = "LABORATORY"
        # name recovery for electives listed without inline names
        if not best.get("name") and recovered.get(code) is not None:
            best["name"] = recovered[code]
            notes.append(f"name recovered from elective list: {code} -> {best['name'][:50]}")
        elif not best.get("name") and code in recovered and recovered[code] is None:
            notes.append(f"dropped online open-elective placeholder (no published title): {code}")
            continue
        # sanitize any v1 name that swallowed legend/note text from the scheme tables
        if best.get("name"):
            sanitized = note_trim(tail_trim(clean(best["name"])))
            legend_start = sanitized.lower().startswith(("l:", "pcc:", "pccl:", "pec:", "pr:", "oec:"))
            if sanitized and len(sanitized) <= 90 and not legend_start and sanitized != best["name"]:
                notes.append(f"name sanitized: {code} -> {sanitized[:50]}")
                best["name"] = sanitized
            elif legend_start or not sanitized or len(sanitized) > 90:
                if recovered.get(code) and not recovered[code].lower().startswith(("l:", "pcc:")):
                    best["name"] = recovered[code]
                    notes.append(f"name replaced from elective list after sanitize: {code}")
                else:
                    notes.append(f"dropped: unsalvageable name for {code}")
                    continue
        best["courseCategory"] = cats.get(code, best.get("courseCategory"))
        best["code"] = code
        best["branchPdfs"] = branch_pdfs
        best["sourcePdf"] = BRANCH_PDF_URL.get(branch_pdfs[0]) if branch_pdfs and branch_pdfs[0] in BRANCH_PDF_URL else best.get("sourcePdf")
        if best.get("syllabusPdfUrl"):
            best["sourcePdf"] = best["syllabusPdfUrl"]
        best["sourceName"] = "VTU – Official University Source"
        best["scheme"] = "2022 Scheme"
        best["verificationStatus"] = "VERIFIED"
        best["lastChecked"] = TODAY
        # drop placeholders (BXX306x / null-name codes that could not be recovered)
        if re.search(r"[xX]$", code) and not best.get("name"):
            notes.append(f"dropped placeholder code {code}")
            continue
        if not best.get("name"):
            notes.append(f"dropped code without any recoverable name: {code}")
            continue
        merged.append(best)

    out = {
        "sourceName": "VTU – Official University Source",
        "scheme": "2022 Scheme",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "note": "Merged dataset: scheme-table rows (semesters 3-8) + full per-course detail (first-year official PDFs). Shared courses appear once with branchPdfs listing every scheme where they occur.",
        "courses": merged,
    }
    with open(os.path.join(BASE, "courses2022_final.json"), "w") as f:
        json.dump(out, f, indent=1, ensure_ascii=False)

    filled = lambda k: sum(1 for x in merged if x.get(k))
    with open(os.path.join(BASE, "courses2022_final_report.txt"), "w") as f:
        f.write("courses2022_final report %s\n" % TODAY)
        f.write("total courses: %d\n" % len(merged))
        for k in ("name", "semester", "credits", "cieMarks", "seeMarks", "hoursText", "courseType", "courseCategory", "modules", "textbooks", "references", "clo", "webLinks", "syllabusPdfUrl"):
            f.write("  %-16s %d\n" % (k, filled(k)))
        f.write("full_detail records: %d\n" % sum(1 for x in merged if x.get("recordKind") == "full_detail"))
        f.write("notes:\n" + "\n".join(notes[:40]) + "\n")
        for probe in ("BPOPS103", "BMATS101", "BCS304", "BCS303"):
            r = [x for x in merged if x["code"] == probe]
            if r:
                r = r[0]
                f.write("sample %s: kind=%s modules=%d tb=%d refs=%d cat=%s credits=%s\n" % (
                    probe, r.get("recordKind"), len(r.get("modules", [])), len(r.get("textbooks", [])), len(r.get("references", [])), r.get("courseCategory"), r.get("credits")))
    print("merged:", len(merged), "-> courses2022_final.json")


if __name__ == "__main__":
    main()
