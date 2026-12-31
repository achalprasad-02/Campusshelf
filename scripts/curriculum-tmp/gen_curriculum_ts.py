#!/usr/bin/env python3
"""Build src/components/campusshelf/data/curriculumDatabase.ts from verified sources:
 - 2022_programmes_final.json (parsed scheme PDFs ∪ DB Subject table)
 - /tmp/curriculum/2025_programmes.json (agent B)
 - /tmp/curriculum/2025_firstyear.json (agent C)
 - verified syllabus-doc coverage map (from pdftotext inspection)
 - 2022 per-subject first-year syllabus URL list (from the official page)
"""
import json, re, os

D = "/home/z/my-project/scripts/curriculum-tmp"
OUT_TS = "/home/z/my-project/src/components/campusshelf/data/curriculumDatabase.ts"

# ---------- load sources ----------
p22 = json.load(open(os.path.join(D, "2022_programmes_final.json")))
p25 = json.load(open("/tmp/curriculum/2025_programmes.json"))
fy25 = json.load(open("/tmp/curriculum/2025_firstyear.json"))

# 2022 first-year per-subject syllabus links (from official page html)
page_links = set()
for line in open("/tmp/syllabus_links.txt"):
    m = re.search(r'https://vtu\.ac\.in/pdf/2022syll/([A-Za-z0-9]+\.pdf)', line)
    if m:
        page_links.add(m.group(1))

PROG_META = {
    "CSE": ("Computer Science & Engineering", "CSE", "CS"),
    "ISE": ("Information Science & Engineering", "ISE", "CS"),
    "AI & ML": ("Artificial Intelligence & Machine Learning", "AIML", "CS"),
    "AI & Data Science": ("Artificial Intelligence & Data Science", "AIML", "CS"),
    "ECE": ("Electronics & Communication Engineering", "ECE", "EEE"),
    "EEE": ("Electrical & Electronics Engineering", "ECE", "EEE"),
    "Civil": ("Civil Engineering", "CSE", "CV"),
    "Mechanical": ("Mechanical Engineering", "ME", "ME"),
}

# syllabus doc per programme per semester (verified by content inspection)
SYL_2022 = {
    "CSE":       {"3": "2csessyll.pdf", "4": "2csessyll.pdf", "5": "3csesyll.pdf", "6": "6csesyll.pdf", "7": "7csesyll.pdf", "8": "7csesyll.pdf"},
    "ISE":       {"3": "2issyll.pdf", "4": "2issyll.pdf", "5": "3issyll.pdf", "6": "6issyll.pdf", "7": "7issyll.pdf", "8": "7issyll.pdf"},
    "AI & ML":   {"3": "2aimlsyll.pdf", "4": "2aimlsyll.pdf", "5": "3aimlsyll.pdf", "6": "6aimlsyll.pdf", "7": "7aimlsyll.pdf", "8": "7aimlsyll.pdf"},
    "AI & Data Science": {"3": "2aidssyll.pdf", "4": "2aidssyll.pdf", "5": "3aidssyll.pdf", "6": "6aidssyll.pdf", "7": "7aidssyll.pdf", "8": "7aidssyll.pdf"},
    "ECE":       {"3": "2ecesyll.pdf", "4": "2ecesyll.pdf", "5": "3ecesyll.pdf", "6": "6ecesyll.pdf", "7": "7ecesyll.pdf", "8": "7ecesyll.pdf"},
    "EEE":       {"3": "2eesyll.pdf", "4": "3eesyll.pdf", "5": "4eesyll.pdf", "6": "4eesyll.pdf"},
    "Civil":     {"3": "2civsyll.pdf", "4": "2civsyll.pdf", "5": "3civsyll.pdf", "6": "3civsyll.pdf"},
    "Mechanical":{"3": "2mecsyll.pdf", "4": "2mecsyll.pdf"},
}
SYL_2025 = {
    "CSE":       {"3": "34cscommsyll.pdf", "4": "4csesyll.pdf", "5": "34csesch.pdf", "6": "34csesch.pdf", "7": "34csesch.pdf", "8": "34csesch.pdf"},
    "ISE":       {"3": "34cscommsyll.pdf", "4": "4issyll.pdf", "5": "34issch.pdf", "6": "34issch.pdf", "7": "34issch.pdf", "8": "34issch.pdf"},
    "AI & ML":   {"3": "34cscommsyll.pdf", "4": "4aimlsyll.pdf", "5": "34aimlsch.pdf", "6": "34aimlsch.pdf", "7": "34aimlsch.pdf", "8": "34aimlsch.pdf"},
    "AI & Data Science": {"3": "34cscommsyll.pdf", "4": "4aidssyll.pdf", "5": "34aidssch.pdf", "6": "34aidssch.pdf", "7": "34aidssch.pdf", "8": "34aidssch.pdf"},
    "ECE":       {"3": "34ecesyll.pdf", "4": "34ecesyll.pdf", "5": "34ecesch.pdf", "6": "34ecesch.pdf", "7": "34ecesch.pdf", "8": "34ecesch.pdf"},
    "EEE":       {"3": "34eeeyll.pdf", "4": "34eeeyll.pdf", "5": "34eeesch.pdf", "6": "34eeesch.pdf", "7": "34eeesch.pdf", "8": "34eeesch.pdf"},
    "Civil":     {"3": "3civilsyll.pdf", "4": "4civilsyll.pdf", "5": "34civilsch.pdf", "6": "34civilsch.pdf", "7": "34civilsch.pdf", "8": "34civilsch.pdf"},
    "Mechanical":{"3": "34mecsyll.pdf", "4": "34mecsyll.pdf", "5": "34mecsch.pdf", "6": "34mecsch.pdf", "7": "34mecsch.pdf", "8": "34mecsch.pdf"},
}
SCHEME_2025 = {p["programme"]: p["schemePdfs"][0]["url"] for p in p25}
SCHEME_2022 = {
    "CSE": "https://vtu.ac.in/pdf/2022_3to8/38csesch.pdf",
    "ISE": "https://vtu.ac.in/pdf/2022_3to8/38issch.pdf",
    "AI & ML": "https://vtu.ac.in/pdf/2022_3to8/38aimlsch.pdf",
    "AI & Data Science": "https://vtu.ac.in/pdf/2022_3to8/38aidssch.pdf",
    "ECE": "https://vtu.ac.in/pdf/2022_3to8/ecesch.pdf",
    "EEE": "https://vtu.ac.in/pdf/2022_3to8/34eesch.pdf",
    "Civil": "https://vtu.ac.in/pdf/2022_3to8/civsch.pdf",
    "Mechanical": "https://vtu.ac.in/pdf/2022_3to8/mecsch.pdf",
}

def clean(name):
    n = re.sub(r'\s+', ' ', name or '').strip()
    n = re.sub(r'^Teaching\s+', '', n)
    n = re.sub(r'\s+Course$', '', n) if len(n) > 16 else n
    return n

def build_2022():
    out = {}
    for entry in p22:
        prog = entry["programme"]
        name, dept, stream = PROG_META[prog]
        sems = {}
        for sstr, items in entry["semesters"].items():
            s = int(sstr)
            subs = []
            for c in items:
                code = c["code"].upper()
                syll = None
                if s <= 2 and (code + ".pdf") in page_links:
                    syll = f"https://vtu.ac.in/pdf/2022syll/{code}.pdf"
                subs.append({"code": code, "name": clean(c["name"]), "category": c.get("category") or "", "syllabusUrl": syll})
            sems[s] = subs
        syl_docs = {int(k): "https://vtu.ac.in/pdf/2022_3to8/" + v for k, v in SYL_2022[prog].items()}
        stream_doc = {"CS": "csesch", "CV": "cvsch", "EEE": "elecsch", "ME": "mechsch"}[stream]
        out[prog] = {"name": name, "deptCode": dept, "stream": stream,
                     "schemeDoc": SCHEME_2022[prog],
                     "streamSchemeDoc": f"https://vtu.ac.in/pdf/2022syll/{stream_doc}.pdf",
                     "syllabusDocs": syl_docs, "semesters": sems}
    return out

def build_2025():
    out = {}
    for entry in p25:
        prog = entry["programme"]
        name, dept, stream = PROG_META[prog]
        sems = {}
        for sstr, items in entry["semesters"].items():
            sems[int(sstr)] = [{"code": c["code"].upper(), "name": clean(c["name"]),
                                "category": c.get("category") or "", "syllabusUrl": None} for c in items]
        # first-year subjects from agent C (verified per-subject syllabus URLs)
        for stream_key, plist in fy25["streamProgrammes"].items():
            ours = PROG_META[prog][2] == stream_key
            if not ours:
                continue
        stream = PROG_META[prog][2]
        for sstr in ("1", "2"):
            subs = fy25["semesters"].get(stream, {}).get(sstr, []) + fy25["semesters"].get("ALL", {}).get(sstr, [])
            rows = []
            for c in subs:
                rows.append({"code": c["code"].upper(), "name": clean(c["name"]),
                             "category": c.get("category") or "", "syllabusUrl": c.get("syllabusUrl")})
            # dedupe by code keeping first
            seen = set()
            dedup = []
            for r in rows:
                if r["code"] not in seen:
                    seen.add(r["code"])
                    dedup.append(r)
            sems[int(sstr)] = dedup
        syl_docs = {int(k): "https://vtu.ac.in/pdf/2025syll3to8/" + v for k, v in SYL_2025[prog].items()}
        max_sem = max(sems.keys())
        out[prog] = {"name": name, "deptCode": dept, "stream": stream,
                     "schemeDoc": SCHEME_2025[prog], "streamSchemeDoc": None,
                     "syllabusDocs": syl_docs,
                     "semesters": {k: v for k, v in sorted(sems.items()) if k <= 8}}
    return out

data = {"2022 Scheme": build_2022(), "2025 Scheme": build_2025()}

# ---------- emit TS ----------
header = """/*
 * Official VTU undergraduate curriculum catalogue (CampusShelf data file).
 *
 * Programme -> semester -> subject structure for the 2022 and 2025 schemes,
 * built from VTU's official scheme & syllabus documents (vtu.ac.in/en/b-e-scheme-syllabus/):
 * every subject row was extracted from the printed course tables of the
 * programme scheme PDFs (cross-checked against CampusShelf's verified Subject
 * records) and every document URL was verified to return HTTP 200
 * application/pdf on the vtu.ac.in server before being included.
 *
 *  - semesters 1-2: official stream scheme tables (CSE / CV / EEE / ME streams)
 *    with per-subject syllabus PDFs where VTU publishes one.
 *  - semesters 3-8: programme scheme tables; `syllabusDocs` maps each semester
 *    to the official syllabus document that actually covers it (combined
 *    programme documents are attached per semester — no per-subject files are
 *    invented for courses VTU publishes only inside the combined document).
 *  - Semester 8 under the 2025 scheme carries VTU's online-elective /
 *    internship structure (placeholder codes in the official scheme), so its
 *    subject list holds only the concrete rows VTU prints.
 *
 * ASH (Applied Sciences & Humanities) is the teaching department for common
 * first-year courses; it is intentionally NOT a programme in this catalogue.
 * MCA is postgraduate and intentionally absent.
 */

export type CurriculumSubject = {
  code: string;
  name: string;
  category?: string;
  syllabusUrl?: string | null;
};

export type CurriculumProgramme = {
  name: string;
  deptCode: string;
  stream: string;
  schemeDoc: string;
  /** Official scheme document covering the programme's first-year stream
      (2022 scheme only — VTU publishes one stream scheme per cycle group). */
  streamSchemeDoc: string | null;
  syllabusDocs: Record<number, string>;
  semesters: Record<number, CurriculumSubject[]>;
};

export const CURRICULUM: Record<string, Record<string, CurriculumProgramme>> =
"""

def ts_str(v):
    return json.dumps(v, ensure_ascii=False)

def render():
    # compact custom rendering to keep the file readable and small
    lines = []
    for scheme, progs in data.items():
        lines.append(f"  {ts_str(scheme)}: {{")
        for prog, pd in progs.items():
            lines.append(f"    {ts_str(prog)}: {{")
            lines.append(f'      name: {ts_str(pd["name"])}, deptCode: {ts_str(pd["deptCode"])}, stream: {ts_str(pd["stream"])},')
            lines.append(f'      schemeDoc: {ts_str(pd["schemeDoc"])}, streamSchemeDoc: {ts_str(pd["streamSchemeDoc"])},')
            docs = "{" + ", ".join(f'{k}: {ts_str(v)}' for k, v in sorted(pd["syllabusDocs"].items())) + "}"
            lines.append(f"      syllabusDocs: {docs},")
            lines.append("      semesters: {")
            for s, subs in sorted(pd["semesters"].items(), key=lambda x: int(x[0])):
                lines.append(f"        {s}: [")
                for sub in subs:
                    parts = [f'code: {ts_str(sub["code"])}', f'name: {ts_str(sub["name"])}']
                    if sub.get("category"):
                        parts.append(f'category: {ts_str(sub["category"])}')
                    if sub.get("syllabusUrl"):
                        parts.append(f'syllabusUrl: {ts_str(sub["syllabusUrl"])}')
                    lines.append("          { " + ", ".join(parts) + " },")
                lines.append("        ],")
            lines.append("      },")
            lines.append("    },")
        lines.append("  },")
    return "{\n" + "\n".join(lines) + "\n};\n"

body = render()
with open(OUT_TS, "w") as f:
    f.write(header + body)

print("written", OUT_TS)
print("sizes:", {s: sum(len(v) for v in d.values()) for s, d in (("2022", data["2022 Scheme"]), ("2025", data["2025 Scheme"]))})
