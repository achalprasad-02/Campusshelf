#!/usr/bin/env python3
"""prefetch_branch.py — Fetch only the branch + subject pages (no link checks).

Use while Google Drive is rate-limiting us: caches every page so a later
`harvest_branch.py <branch>` run goes straight to link verification.

Usage: python3 prefetch_branch.py <branch> [--refetch]
"""
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harvest_branch import BASE, RAW, SUBJ_RAW, fetch_page
from parse_subject import extract_subjects

branch = sys.argv[1]
refetch = '--refetch' in sys.argv

burl = f'{BASE}/branch/{branch}'
bpath = os.path.join(RAW, f'branch_{branch}.html')
bhtml, reused = fetch_page(burl, bpath, refetch)
print(f'branch page: {bpath} reused={reused} size={len(bhtml)}')

bsubs = {s['code']: s for s in extract_subjects(bhtml)}
href_codes = re.findall(r'href="/subject/([A-Za-z0-9\-_.]+)"', bhtml)
codes = list(dict.fromkeys(list(bsubs.keys()) + href_codes))
codes = [c for c in codes
         if re.match(r'^(?:[A-Z]{2,4}\d{3}(?:[A-Z]|-[A-Z])?'
                     r'|\d[A-Z]{2,5}\d{3}(?:[A-Z])?(?:-\d{3}[A-Z])?)$', c, re.I)]
print(f'{len(codes)} subjects on /branch/{branch}: {codes[:8]}...')

fresh = 0
for i, code in enumerate(codes):
    safe = re.sub(r'[^A-Za-z0-9\-]', '_', code)
    spath = os.path.join(SUBJ_RAW, f'{safe}.html')
    if os.path.exists(spath) and os.path.getsize(spath) > 20000 and not refetch:
        continue
    html, _ = fetch_page(f'{BASE}/subject/{code}', spath, refetch)
    if len(html) < 20000:
        print(f'  WARN {code}: page too small ({len(html)})')
    else:
        fresh += 1
    if (i + 1) % 10 == 0:
        print(f'  fetched {i + 1}/{len(codes)}')
print(f'done: {fresh} new pages cached')
