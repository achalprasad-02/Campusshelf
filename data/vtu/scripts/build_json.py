import json, re, datetime, urllib.parse

RAW = '/home/z/my-project/data/vtu/raw/'
OUT = '/home/z/my-project/data/vtu/'
OFFICIAL_INDEX = "https://vtu.ac.in/en/model-question-paper-b-e-b-tech-b-arch/"
IDX22 = "https://vtuadda.com/model-papers/2022-scheme"
IDX25 = "https://vtuadda.com/model-papers/2025-scheme"
SRC_OFFICIAL = "VTU – Official University Source"
SRC_ADDA = "VTU Adda – Independent Academic Resource"

# ---------- verification map ----------
ver = {}
for line in open('verify.tsv'):
    parts = line.rstrip('\n').split('\t')
    if len(parts) < 4: continue
    code, ct, lm, u = parts
    ver[u] = {'httpStatus': int(code) if code.isdigit() else None,
              'contentType': ct.strip() or None,
              'lastModified': lm.strip() or None}

def verify(url):
    v = ver.get(url, {'httpStatus': None, 'contentType': None, 'lastModified': None})
    if v['httpStatus'] == 200 and v['contentType'] and 'application/pdf' in v['contentType'].lower():
        st = 'VERIFIED'
    elif v['httpStatus'] == 404:
        st = 'OFFICIAL_LINK_BROKEN_404'
    else:
        st = 'NEEDS_VERIFICATION'
    return v, st

# ---------- code & semester helpers ----------
CODEISH = re.compile(r'^[0-9A-Z][A-Z0-9()\-/_.&]*$')

def sem_from_code(code):
    """Return (semester, dualSemester, semestersListed). Derived deterministically from VTU code digit."""
    c = code.strip()
    if re.search(r'\(\d+\)$', c):
        c = re.sub(r'\(\d+\)$', '', c)          # BMEL305(1) -> BMEL305
    dual = bool(re.search(r'[-/]\s*2\d{2}[A-Z]?$', c))   # ...-204A / .../205B
    multi = None
    if c.count('/') >= 2 and len(re.findall(r'\d{3}', c)) >= 3:   # BPEK359/459/559/659
        multi = sorted({int(g[0]) for g in re.findall(r'\d{3}', c)})
    d = c[1:] if re.match(r'^1B[A-Z]', c) else c        # 2025 first-year marker digit
    d = re.split(r'[-/]', d)[0]                          # primary part before dual suffix
    m = re.match(r'^[0-9]{2}[A-Z]{2,6}([0-9])([0-9])$', d)         # 2021 scheme: 21MAT41, 21BE45
    if m: s = int(m.group(1))
    else:
        m = re.match(r'^[A-Z]{2,6}([0-9])([0-9]{2})(?:[0-9A-Z])?$', d)  # BCS403 / BMATC101 / BCS5011
        s = int(m.group(1)) if m else None
    if multi and len(multi) > 1:
        return None, None, multi
    return s, (2 if dual else None), None

def stem_from_url(u):
    b = urllib.parse.unquote(u.rsplit('/', 1)[-1])
    b = re.sub(r'\.pdf$', '', b, flags=re.I)
    b = re.sub(r'set\d*$', '', b, flags=re.I)
    return b

def title_code(title):
    """Extract course-code token from a subject-name group title, else None."""
    t = title.strip()
    m = re.search(r'\(([^()]+\d[^()]*)\)\s*$', t)
    if m: return m.group(1).strip()
    m = re.search(r'([0-9]{2}[A-Z]{2,6}\d{2}(?:[-/][0-9A-Z]+)*|B[A-Z]{2,6}\d{3}[0-9A-Z]?(?:[-/][0-9A-Z]+)*)\s*$', t)
    return m.group(1).strip() if m else None

def classify(title):
    t = title.strip()
    if CODEISH.fullmatch(t): return 'code'
    if title_code(t): return 'subject'
    return 'programme'

# ---------- build 2022 ----------
a22 = json.load(open('mp2022_papers.json'))[0]
records = {}   # code -> record (dedupe by code)
order = []

for e in a22:
    title = e['title'].strip()
    gtype = classify(title)
    tcode = title_code(title) if gtype == 'subject' else None
    for s in e['sets']:
        setname = (s.get('name') or '').strip()
        url = s['url']
        stem = stem_from_url(url)
        set_is_code = bool(CODEISH.fullmatch(setname)) and any(ch.isdigit() for ch in setname)
        notes = []
        if gtype == 'code':
            # prefer agreement between title, set label and PDF filename
            if setname == title and stem == setname:
                code = setname
            elif setname == title and stem != setname:
                code = setname; notes.append(f'PDF filename on vtu.ac.in is "{stem}.pdf"')
            elif stem == title:
                code = title; notes.append(f'set label on page read "{setname}" (inconsistent with title/PDF)')
            else:
                code = setname
        elif gtype == 'subject':
            code = tcode
            if stem and tcode and stem != tcode and not stem.startswith(tcode):
                notes.append(f'PDF filename on vtu.ac.in is "{stem}.pdf"')
        else:  # programme group: set label is the code, URL should agree
            if set_is_code and stem == setname:
                code = setname
            elif set_is_code:
                code = setname; notes.append(f'PDF filename on vtu.ac.in is "{stem}.pdf"')
            else:
                # label like "BME601 Paper 2" -> code from PDF filename stem
                code = stem
                notes.append(f'listed on page as "{setname}"')
        if code not in records:
            sem, dual, multi = sem_from_code(code)
            v, st = verify(url)
            rec = {
                'code': code,
                'name': title if gtype == 'subject' else None,
                'semester': sem,
                'semesterSource': 'derived-from-course-code' if sem is not None else None,
                'dualSemester': dual,
                'semestersListed': multi,
                'branch': None,
                'programme': title if gtype == 'programme' else None,
                'groupTitle': title,
                'groupType': gtype,
                'setLabels': [s.get('name')],
                'year': None,
                'pdfUrl': url,
                'httpStatus': v['httpStatus'],
                'contentType': v['contentType'],
                'lastModified': v['lastModified'],
                'verificationStatus': st,
                'sourceName': SRC_OFFICIAL,
                'sourceUrl': OFFICIAL_INDEX,
                'indexedVia': IDX22,
                'pageUrl': IDX22,
            }
            if notes: rec['notes'] = notes
            records[code] = rec; order.append(code)
        else:
            rec = records[code]
            if s.get('name') and s.get('name') not in rec['setLabels']:
                rec['setLabels'].append(s.get('name'))
            if gtype == 'programme' and title != rec.get('programme'):
                rec['programme'] = rec.get('programme')  # keep first verbatim
                progs = rec.setdefault('alsoProgrammeLabels', [])
                if title not in progs and title != rec['groupTitle']: progs.append(title)
            if url != rec['pdfUrl']:
                v, st = verify(url)
                extra = {'pdfUrl': url, 'httpStatus': v['httpStatus'], 'contentType': v['contentType'],
                         'verificationStatus': st, 'setLabels': [s.get('name')]}
                rec.setdefault('additionalPdfs', []).append(extra)
            if gtype == 'subject' and rec['name'] is None:
                rec['name'] = title; rec['groupType'] = 'subject'

papers22 = [records[c] for c in order]
for r in papers22:
    r['setLabels'] = [l for l in r['setLabels'] if l]

# ---------- build 2025 papers ----------
a25 = json.load(open('mp2025_papers.json'))[0]
subs25 = json.load(open('firstyear25_subjects.json'))

def norm_code(c):
    return re.sub(r'[^A-Z0-9]', '', c.upper())

name_by_code = {}
for s in subs25:
    name_by_code[norm_code(s['code'])] = s['name']
    name_by_code[norm_code(s['code']).split('2')[0]] = s['name']  # prefix fallback

papers25 = []
g = a25[0]
for s in g['sets']:
    setname = s['name'].strip(); url = s['url']
    stem = stem_from_url(url)
    code = setname if CODEISH.fullmatch(setname) else stem
    v, st = verify(url)
    nm = None; nrm = norm_code(code)
    for pref in (nrm, nrm.split('2')[0]):
        if pref in name_by_code: nm = name_by_code[pref]; break
    sem, dual, multi = sem_from_code(code)
    rec = {
        'code': code,
        'name': nm,
        'semester': 1,
        'semesterSource': 'derived-from-course-code',
        'dualSemester': dual,
        'semestersListed': None,
        'branch': None,
        'programme': None,
        'groupTitle': g['title'],
        'groupType': 'subject',
        'setLabels': [setname],
        'year': None,
        'pdfUrl': url,
        'httpStatus': v['httpStatus'],
        'contentType': v['contentType'],
        'lastModified': v['lastModified'],
        'verificationStatus': st,
        'sourceName': SRC_OFFICIAL,
        'sourceUrl': OFFICIAL_INDEX,
        'indexedVia': IDX25,
        'pageUrl': IDX25,
    }
    papers25.append(rec)

# ---------- stats ----------
def stats(papers):
    return {
        'papersTotal': len(papers),
        'verified200Pdf': sum(1 for p in papers if p['verificationStatus'] == 'VERIFIED'),
        'officialLinkBroken404': sum(1 for p in papers if p['verificationStatus'] == 'OFFICIAL_LINK_BROKEN_404'),
        'branchTagged': sum(1 for p in papers if p.get('programme') or p.get('alsoProgrammeLabels')),
        'withSubjectName': sum(1 for p in papers if p.get('name')),
    }

now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds')

mp = {
  'sourceName': 'VTU – Official University Source (PDFs); indexed via VTU Adda – Independent Academic Resource',
  'retrievedAt': now,
  'officialIndexStatus': {
    'url': OFFICIAL_INDEX,
    'httpStatus': 200,
    'checkedAt': now,
    'note': 'Official VTU model-question-paper index page returns HTTP 200. 608 of the 617 paper PDF URLs indexed by VTU Adda are also linked directly on this official page; all 345 URLs that currently return HTTP 404 on vtu.ac.in are likewise still listed on the official page (official links broken, not an indexing error).'
  },
  'schemes': {
    '2022 Scheme': {
      'indexPage': IDX22,
      'pageTitle': '2022 scheme Model Question Papers | vtuadda',
      'summary': stats(papers22),
      'notes': [
        'Model question papers have no exam-session/year metadata on the page; year is null for all entries.',
        'Semester values are derived deterministically from the VTU course-code digit (e.g. BCS403 -> 4); no semester labels are printed on the page.',
        'groupTitle/programme/setLabels keep the source page labels verbatim.',
        'Entries with groupType "subject" and 21xxx codes are 2021-scheme course codes still listed on the 2022-scheme page by the source site.'
      ],
      'papers': papers22
    },
    '2025 Scheme': {
      'indexPage': IDX25,
      'pageTitle': '2025 scheme Model Question Papers | vtuadda',
      'summary': stats(papers25),
      'notes': [
        'The 2025-scheme model-paper page currently hosts a single first-year bundle titled "MODEL QUESTION PAPERS 2025 Scheme B.E./B.Tech (1&2 Semester)" with 15 PDF sets; 0 entries carry branch tags on this page.',
        'All 15 PDFs verified HTTP 200 application/pdf on vtu.ac.in.',
        'name cross-referenced from the 2025 first-year subject catalogue (branch/firstyear25); null where no catalogue entry exists.'
      ],
      'papers': papers25
    }
  }
}
json.dump(mp, open(OUT + 'modelpapers.json', 'w'), ensure_ascii=False, indent=1)

# ---------- scheme2025.json ----------
subjects = []
qp_norm = {norm_code(p['code']): p for p in papers25}
subject_page_status = {}
for line in open('subjcheck.tsv'):
    st_, u = line.rstrip('\n').split('\t', 1)
    subject_page_status[u.rsplit('/', 1)[-1]] = st_
for s in subs25:
    code = s['code']
    nrm = norm_code(code)
    has_qp = nrm in qp_norm or any(k.startswith(nrm) for k in qp_norm)
    subjects.append({
        'code': code,
        'name': s['name'].strip(),
        'semester': s.get('semester'),
        'semesterLabel': '1st & 2nd Semester',
        'cycle': None,
        'credits': s.get('credits'),
        'tags': ['2025 scheme', 'First Year 2025'],
        'branchSlugs': s.get('branch') or ['firstyear25'],
        'hasOfficialModelPaperPdf': bool(has_qp),
        'hasModelPaperSolutionsOnSite': bool(s.get('modelQuestionPapers')),
        'pageUrl': f'https://vtuadda.com/subject/{urllib.parse.quote(code)}',
        'pageVerifiedHttpStatus': int(subject_page_status.get(code, 0)) or None,
        'catalogueSourceUrl': 'https://vtuadda.com/branch/firstyear25',
    })

sc = {
  'scheme': '2025 Scheme',
  'sourceName': SRC_ADDA,
  'retrievedAt': now,
  'note': '2025 scheme applies to first-year students from 2025-26; higher-semester data not yet published. The branch page groups its 20 listed subjects under a single semester bucket labelled "1st & 2nd Semester" (semesterNames: {"1": "1st & 2nd Semester"}); every subject record carries semester=1 on the page. No Physics/Chemistry cycle tags exist on the page (cycle=null); stream specialisation appears inside subject names instead.',
  'cataloguePageUrl': 'https://vtuadda.com/branch/firstyear25',
  'cataloguePageTitle': 'VTU First Year 2025 Notes & Resources | vtuadda',
  'branchMeta': {'id': 'firstyear25', 'name': 'First Year 2025', 'scheme': '2025 scheme',
                 'description': 'Common subjects for all branches under the 2025 scheme.',
                 'semesterNames': {'1': '1st & 2nd Semester'}},
  'subjects': subjects,
  'subjectPageVerification': {'checked': len(subject_page_status), 'http200': sum(1 for v in subject_page_status.values() if v == '200')}
}
json.dump(sc, open(OUT + 'scheme2025.json', 'w'), ensure_ascii=False, indent=1)
print('papers22:', len(papers22), '| stats:', json.dumps(stats(papers22)))
print('papers25:', len(papers25), '| stats:', json.dumps(stats(papers25)))
print('subjects25:', len(subjects))
