#!/usr/bin/env python3
"""VTU 2022 curriculum build v4 — final.

sem 1-2: official stream scheme PDFs (csesch/cvsch/elecsch/mechsch) ∪ DB union
sem 3-8: programme scheme PDFs ∪ DB union (owner + alsoOfferedTo)
DB names win when clean; parse names used for programmes absent from DB (EEE, Civil, AI&DS).
"""
import re, json, os
from collections import OrderedDict

TXT_DIR = "/home/z/my-project/scripts/curriculum-tmp"
CODE_RE = re.compile(r'\b([A-Z]{2,5}\d{3}[A-Z]?)\b')
SEM_RE = re.compile(r'^\s*(I{1,3}|IV|V|VI|VII|VIII)\s*-?\s*SEMESTER\b', re.I)
FYSEM_RE = re.compile(r'^\s*(II|I)\s*Semester\b', re.I)

def norm_ws(s):
    return re.sub(r'\s+', ' ', s).strip()
ROMAN = {"I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7, "VIII": 8}
BOARD_SPLIT_RE = re.compile(r'\s(TD|PSB)\s*:')
JUNK = [
    "JBOS", "oordinator", "Teacher", "Non-credit", "Degree of Bachelor",
    "vertical progression", "SGPA", "CGPA", "calendar prepared", "requisite CIE",
    "Physical Education Director", "All students have to register",
    "successful completion", "Successful completion", "PSB", "TD:", "TD :",
    "Question Paper Setting", "Teaching Department", "Scheme of Teaching",
    "Outcome Based", "Choice Based", "VISVESVARAYA", "BELAGAVI", "CIE Marks",
    "SEE Marks", "Teaching Hours", "Sl. No", "Course Code", "Course Title",
    "Duration", "V4/HB", "V5/HB", "2022-23 may", "BOS will publish",
    "Paper Setting department", "Internship Note", "Swapping Facility",
    "Elucidation", "Unnat Bharat", "Unnatid", "SGPA", "PCC: Professional",
    "SDA-Skill", "Skill Development Activities", "Note-", "Note:",
]
JUNK_RE = re.compile("|".join(re.escape(j) for j in JUNK), re.I)
NOISE_RE = re.compile(
    r'(VISVESVARAYA|BELAGAVI|Jnana Sangam|Outcome-?Based|Scheme of Teaching|'
    r'Teaching Hours|Examination|Sl\.?\s*No|Course\s+Code|Course\s+[Tt]itle|'
    r'V4/HB|V5/HB|Practical|Tutorial|Lecture|Duration|CIE\s+Mar|SEE\s+Mar|Total\s+Marks|'
    r'2022 [Ss]cheme|Effective from|Page \d+|Prerequisite|BOS |Marks)', re.I)
NUMROW_RE = re.compile(r'^[\s\d.\-]*\d[\s\d.\-]*$')
LEGEND_CUTS = [
    " Open Elective Course", " Professional Elective Course", " Open Elective",
    " Professional Elective", " Paper Setting", " Course the development",
    " the Degree of Bachelor", " (Online courses)", " Ability Enhancement",
    " National Service Scheme /", " Engineering Science Course",
    " If the course is", " If a course is", " Any Department", " Concerned department",
    " Concerned Department", " B.E. in ", " TD and ", " department,", " PROJ:",
    " the development of small", " ESC BXX", " SEC ", " ESC ", " department 50",
    " 0 03 100", " Respective Engg", " Humanities", " TD/PSB", " PSB", " Maths",
    " CSE Department", " Concerned", " TD ",
]
KEEP_PREFIXES = ("Open Elective", "Professional Elective", "Internship", "Mini Project",
                 "Project Phase", "Major Project", "Research Methodology")

# teaching-department tokens that trail a title on the same layout line
TD_TAIL = re.compile(r'\s+(Maths|Physics|Chemistry|CSE|ISE|EEE|ECE|Civil|CV|ME|EE|ETC|ETE|BT|EI|ML|TE|Humanities|'
                     r'Electronics|Mechanical|Any Dept|Concerned|Respective|Engg dept|'
                     r'Engg\.? Dept|Humanities Dept|Concerned department|Concerned Dept|'
                     r'CSE Department|Physics Dept|Chemistry Dept|Maths Dept|Civil/Mech)\s*$')
DIGIT_RUN = re.compile(r'\s+\d+([\s:]+\d+)+(\s.*$|$)')
JUNK_TAIL = re.compile(r'\s+(TOTAL|Any Dept|Respective|Concerned|Director|AEC/SDC|AEC/|'
                       r'ESC-II|ESC-I|ETC-I|PLC-I|ESC|ETC|PLC|SEC|HSMC|ASC\(IC\)|ASC|NCMC|'
                       r'Code|mathematics subject|OR)\s.*$|\s+(TOTAL|OR|Director|Code)$')
PAREN_RUN = re.compile(r'\s*\(\d[:/]\d\).*$')

CANONICAL = {
    "BNSK359": "National Service Scheme (NSS)", "BNSK559": "National Service Scheme (NSS)",
    "BPEK359": "Physical Education (PE) (Sports and Athletics)",
    "BPEK559": "Physical Education (PE) (Sports and Athletics)",
    "BYOK359": "Yoga", "BYOK559": "Yoga",
    "BICOK107": "Indian Constitution", "BICOK207": "Indian Constitution",
    "BKSKK107": "Samskrutika Kannada/ Balake Kannada",
    "BKSKK207": "Samskrutika Kannada/ Balake Kannada",
    "BKBKK107": "Balake Kannada", "BKBKK207": "Balake Kannada",
    "BENGK106": "Communicative English", "BENGK206": "Communicative English",
    "BPWSK106": "Professional Writing Skills in English",
    "BPWSK206": "Professional Writing Skills in English",
    "BSFHK158": "Scientific Foundations of Health", "BSFHK258": "Scientific Foundations of Health",
    "BIDTK158": "Innovation and Design Thinking", "BIDTK258": "Innovation and Design Thinking",
    "KIDTK258": "Innovation and Design Thinking",
    "BCEDK103": "Computer Aided Engineering Drawing", "BCEDK203": "Computer Aided Engineering Drawing",
    "BSCK307": "Social Connect and Responsibility", "BRMK557": "Research Methodology and IPR",
    "BEMEM103": "Elements of Mechanical Engineering (Mechanical Stream)",
    "BESCK104C": "Introduction to Electronics & Communication Engineering",
    "BCV303": "Engineering Geology",
    "BME305": "Introduction to Modelling and Design for Manufacturing",
    "BMEL305": "Introduction to Modelling and Design for Manufacturing Lab",
    "BME304": "Basic Thermodynamics",
}

def sanitize(name):
    t = norm_ws(name)
    if not t:
        return ""
    prev = None
    while prev != t and t:
        prev = t
        t = TD_TAIL.sub('', t)
        t = DIGIT_RUN.sub('', t)
        t = JUNK_TAIL.sub('', t)
        t = PAREN_RUN.sub('', t)
        t = re.sub(r'\s+B\.?E\.? in .*$', '', t)
        t = re.sub(r'\s+semester or VIII.*$', '', t)
        t = re.sub(r'\s+TD-.*$', '', t)
        t = re.sub(r'\s+Course development.*$', '', t)
        t = re.sub(r'\s+Energy Efficiency.*$', '', t)
        t = re.sub(r'\s+Applied Chemistry for.*$', '', t)
        t = re.sub(r'\s+Engineering Dept.*$', '', t)
        t = re.sub(r'\s+ARP Development Course.*$', '', t)
        t = re.sub(r'\s+OEC or VIII.*$', '', t)
        t = re.sub(r'\s+Students belonging.*$', '', t)
        t = re.sub(r'\s+Course CIE procedure.*$', '', t)
        t = re.sub(r'\s+Annexure-I Course.*$', '', t)
        t = re.sub(r'\s+Course$', '', t)
        t = re.sub(r'\s+(and )?ECE/ETC.*$', '', t)
        words = t.split(' ')
        if len(words) >= 5:
            t = re.sub(r'\s+\d+\s+[A-Z].*$', '', t)
        t = norm_ws(t)
    return t.strip(' .:-')

def clean_frag(t):
    t = BOARD_SPLIT_RE.split(t)[0]
    t = re.sub(r'\s+\d+(\.\d+)?\s*$', '', t)
    t = re.sub(r'\s{2,}\d+\s*', ' ', t)
    return re.sub(r'\s+', ' ', t).strip(' .:-–')

def plausible(t):
    if not t or len(t) < 3:
        return False
    if JUNK_RE.search(t):
        return False
    if re.fullmatch(r'[\d\s.\-]+', t):
        return False
    if not re.match(r"^[A-Z][A-Za-z0-9&/(),.:'\-\s+]+$", t):
        return False
    return True

def tidy_name(t):
    t = re.sub(r'\s+', ' ', t).strip()
    t = re.sub(r'^#+\s*', '', t)
    m = re.match(r'^Course Code[:\s]*([A-Z0-9x/]+)', t)
    if m:  # DB rows polluted with "Course Code: XXX /202 CIE Marks 50"
        t = m.group(1)
    if not t.startswith(KEEP_PREFIXES):
        changed = True
        while changed:
            changed = False
            for cut in LEGEND_CUTS:
                i = t.find(cut)
                if i > 0 and len(t[:i].strip()) >= 8:
                    t = t[:i].strip()
                    changed = True
    t = re.sub(r'\s+', ' ', t).strip(' .:-')
    return t

def cap_name(t):
    if len(t) > 70:
        cut = t[:70].rsplit(' ', 1)[0]
        return cut.strip(' .:-')
    return t

def parse_file(path, fy=False):
    sems = OrderedDict()
    cur_sem = None
    cur = None
    expect_title = 0
    with open(path, encoding='utf-8', errors='ignore') as fh:
        lines = fh.readlines()
    for raw in lines:
        line = raw.rstrip('\n')
        stripped = line.strip()
        m = FYSEM_RE.match(norm_ws(stripped)) if fy else SEM_RE.match(stripped)
        if m and len(norm_ws(stripped)) < 170:
            cur_sem = ROMAN[m.group(1).upper()]
            sems.setdefault(cur_sem, [])
            cur, expect_title = None, 0
            continue
        if NOISE_RE.search(line) and not CODE_RE.search(line):
            continue
        if NUMROW_RE.match(line):
            continue
        codes = CODE_RE.findall(line)
        if codes:
            real = [c for c in codes if c[-1] not in 'xX']
            if not real:
                cur, expect_title = None, 0
                continue
            first = codes[0]
            parts = CODE_RE.split(line)
            idx = parts.index(first)
            after = parts[idx + 1] if idx + 1 < len(parts) else ""
            title = tidy_name(clean_frag(after))
            before = parts[idx - 1] if idx > 0 else line[:line.index(first)]
            catm = re.findall(r'\b(PCC|IPCC|AEC|PEC|OEC|PCCL|SDC|ASC|NCMC|ESC|UHV|SEC|BSC|HSMC|LIC|TDC|ETC|PLC|SBC|IEC|BSCC|MC|ASC|ESC-I|ETC-I|PLC-I|AEC/SDC)\b', before)
            cat = '/'.join(dict.fromkeys(catm)) if catm else ''
            cur = {"code": first, "name": title if plausible(title) else "", "category": cat}
            if cur_sem is not None:
                add(cur, sems, cur_sem)
            else:
                cur = None
                continue
            if not cur["name"]:
                expect_title = 3
            continue
        if cur is None:
            continue
        cont_src = BOARD_SPLIT_RE.split(line)[0] if BOARD_SPLIT_RE.search(line) else line
        cont = re.sub(r'^\s*\d{1,2}\s+', '', clean_frag(cont_src))
        if not cont:
            if expect_title:
                expect_title -= 1
            continue
        if JUNK_RE.search(cont) or NUMROW_RE.match(cont) or not plausible(cont):
            if expect_title:
                expect_title -= 1
            continue
        target = next((c for c in sems.get(cur_sem, []) if c["code"] == cur["code"]), None)
        if target is not None:
            if expect_title and not target["name"]:
                target["name"] = cont
            elif target["name"] and not target["name"].endswith(cont):
                target["name"] = tidy_name(target["name"] + " " + cont)
        if expect_title:
            expect_title -= 1
    for s in sems:
        sems[s] = [c for c in sems[s] if c["name"] and len(c["name"]) > 2]
    return sems

def add(cur, sems, cur_sem):
    if cur_sem is None:
        return
    if not any(c["code"] == cur["code"] for c in sems[cur_sem]):
        sems[cur_sem].append(cur)

PLAN = {
    "CSE": [("38csesch")], "ISE": [("38issch")], "AI & ML": [("38aimlsch")],
    "AI & Data Science": [("38aidssch")],
    "ECE": [("ecesch"), ("5ecesch")], "EEE": [("34eesch"), ("58eesch")],
    "Civil": [("civsch"), ("58civsch")], "Mechanical": [("mecsch"), ("58mecsch")],
}
STREAM_FILES = {"CS": "csesch_fy", "CV": "cvsch_fy", "EEE": "elecsch_fy", "ME": "mechsch_fy"}
STREAM_PROGRAMMES = {
    "CS": ["CSE", "ISE", "AI & ML", "AI & Data Science"],
    "CV": ["Civil"],
    "EEE": ["ECE", "EEE"],
    "ME": ["Mechanical"],
}
OFFERED_CODE = {"CSE": "CSE", "ISE": "ISE", "AI & ML": "AIML", "ECE": "ECE", "Mechanical": "ME"}

def norm(s):
    return re.sub(r'[^a-z0-9]+', '', s.lower())

def main():
    db = json.load(open(os.path.join(TXT_DIR, "db_2022_subjects.json")))
    global_db_names = {}
    for r in db:
        global_db_names.setdefault(norm(r["code"]), tidy_name(r["name"]))
    db_by_prog = {}
    for r in db:
        progs = set()
        if r["dept"] and r["dept"] not in ("ASH", "MCA"):
            progs.add(r["dept"])
        for o in (r["offeredTo"] or "").split(","):
            o = o.strip()
            if o and o not in ("ASH", "MCA"):
                progs.add(o)
        for p in progs:
            db_by_prog.setdefault(p, {}).setdefault(str(r["semester"]), {})[norm(r["code"])] = r

    # ---- first-year stream parse ----
    fy = {}
    for stream, stem in STREAM_FILES.items():
        parsed = parse_file(os.path.join(TXT_DIR, stem + ".txt"), fy=True)
        fy[stream] = parsed
        print("FY", stream, {k: len(v) for k, v in parsed.items()})

    out = []
    for prog, files in PLAN.items():
        sems = OrderedDict()
        pdfs = []
        # 3-8 from programme scheme PDFs
        for stem in files:
            parsed = parse_file(os.path.join(TXT_DIR, stem + ".txt"))
            for s, courses in parsed.items():
                sems.setdefault(s, [])
                seen = {norm(c["code"]) for c in sems[s]}
                sems[s] += [c for c in courses if norm(c["code"]) not in seen]
            pdfs.append({"semesters": sorted(parsed.keys()),
                         "url": f"https://vtu.ac.in/pdf/2022_3to8/{stem}.pdf", "file": stem + ".pdf"})
        # sem 1-2 from stream
        for stream, plist in STREAM_PROGRAMMES.items():
            if prog in plist:
                for s, courses in fy[stream].items():
                    sems.setdefault(s, [])
                    seen = {norm(c["code"]) for c in sems[s]}
                    sems[s] += [dict(c, source="pdf") for c in courses if norm(c["code"]) not in seen]
        # DB union
        dbc = db_by_prog.get(OFFERED_CODE.get(prog, prog), {})
        for s, rows in dbc.items():
            s_int = int(s)
            sems.setdefault(s_int, [])
            seen = {norm(c["code"]) for c in sems[s_int]}
            for k, r in rows.items():
                if k not in seen:
                    sems[s_int].append({"code": r["code"].upper(), "name": r["name"], "category": "", "source": "db"})
        entry = {"programme": prog, "schemePdfs": pdfs, "semesters": {}}
        for s in sorted(sems):
            items = []
            seen = set()
            for c in sems[s]:
                key = norm(c["code"])
                if key in seen or c["code"][-1] in 'xX' or c["code"].upper().startswith(('BXX', 'BIL', 'BOK')):
                    continue
                seen.add(key)
                dbrow = dbc.get(str(s), {}).get(key)
                if c["code"] in CANONICAL:
                    name = CANONICAL[c["code"]]
                else:
                    name = tidy_name(dbrow["name"]) if dbrow else c["name"]
                    if not plausible(name):
                        name = c["name"]
                    name = sanitize(name)
                    if not plausible(name) and key in global_db_names:
                        name = sanitize(global_db_names[key])
                if not plausible(name):
                    continue
                items.append({"code": c["code"].upper(), "name": cap_name(name),
                              "category": c["category"], "source": "db" if dbrow else "pdf"})
            entry["semesters"][str(s)] = items
        out.append(entry)
        print(prog, {k: len(v) for k, v in entry["semesters"].items()})
    with open(os.path.join(TXT_DIR, "2022_programmes_final.json"), "w") as fh:
        json.dump(out, fh, indent=1)
    print("written 2022_programmes_final.json")

if __name__ == "__main__":
    main()
