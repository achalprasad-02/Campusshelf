#!/usr/bin/env python3
"""recheck_links.py — Polite final verification pass.

Loads link_status_cache.json, re-checks every URL found in vtuadda/*.json that
is not cached as 200/404, updates the cache and the JSON files in place.
Designed to be re-run after Google Drive throttle windows cool down.

Usage: python3 recheck_links.py [--max N]
"""
import glob
import json
import os
import re
import subprocess
import sys
import threading
import time
from datetime import datetime, timezone

BASE = '/home/z/my-project/data/vtu'
CACHE = os.path.join(BASE, 'tools', 'link_status_cache.json')
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36'
DOC_URL_RE = re.compile(r'/document/d/|/presentation/d/|/spreadsheets/d/')


def kind(url):
    if '/folderview' in url or '/folders/' in url:
        return 'FOLDER'
    if '/file/d/' in url:
        return 'FILE'
    return 'OTHER'


def check(u):
    code = subprocess.run(
        ['curl', '-s', '-o', '/dev/null', '-w', '%{http_code}', '-A', UA,
         '-L', '--max-time', '20', u],
        capture_output=True, text=True).stdout.strip()
    return int(code) if code.isdigit() else 0


def main():
    max_n = int(sys.argv[sys.argv.index('--max') + 1]) if '--max' in sys.argv else 10 ** 9
    cache = json.load(open(CACHE, encoding='utf-8')) if os.path.exists(CACHE) else {}

    docs = {}
    for path in sorted(glob.glob(os.path.join(BASE, 'vtuadda', '*.json'))):
        docs[path] = json.load(open(path, encoding='utf-8'))

    # collect every link with its location in the docs
    refs = []  # (url, container, labelkey)
    for path, d in docs.items():
        for s in d.get('subjects', []):
            for p in s.get('pyqs', []):
                refs.append((p, 'url', path))
            for m in s.get('moduleNotes', []):
                for n in m.get('notes', []):
                    refs.append((n, 'url', path))
            for p in s.get('modelPapers', []):
                refs.append((p, 'url', path))
            for g in s.get('otherResources', []):
                for it in g.get('items', []):
                    refs.append((it, 'url', path))

    todo = []
    seen = set()
    for obj, key, path in refs:
        u = obj.get(key)
        if not u or u in seen:
            continue
        seen.add(u)
        cached = cache.get(u, {}).get('status')
        if cached not in (200, 404):
            todo.append(u)
    todo = todo[:max_n]
    print(f'{len(seen)} unique links, {len(todo)} to re-check (throttle/dead)')

    result, lock, clock = {}, threading.Lock(), threading.Lock()

    def worker(lane):
        for u in lane:
            st = check(u)
            if st in (429, 0) or st >= 500:
                time.sleep(8.0)
                st = check(u)
            with lock:
                result[u] = st
            with clock:
                if st in (200, 404):
                    cache[u] = {'status': st,
                                'checkedAt': datetime.now(timezone.utc).isoformat(timespec='seconds')}
            time.sleep(0.6 + (hash(u) % 25) / 50.0)

    lanes = [[], []]
    for i, u in enumerate(todo):
        lanes[i % 2].append(u)
    ts = [threading.Thread(target=worker, args=(l,)) for l in lanes if l]
    for t in ts:
        t.start()
    for t in ts:
        t.join()

    with open(CACHE, 'w', encoding='utf-8') as f:
        json.dump(cache, f, indent=0)

    # apply statuses back into the JSON docs
    changed = 0
    for obj, key, path in refs:
        u = obj.get(key)
        st = result.get(u)
        if st is not None and st != obj.get('httpStatus'):
            obj['httpStatus'] = st
            changed += 1
    # recompute verificationStatus per subject
    for path, d in docs.items():
        for s in d.get('subjects', []):
            if 'error' in s:
                continue
            sts = ([p.get('httpStatus') for p in s.get('pyqs', [])] +
                   [n.get('httpStatus') for m in s.get('moduleNotes', []) for n in m.get('notes', [])] +
                   [p.get('httpStatus') for p in s.get('modelPapers', [])] +
                   [it.get('httpStatus') for g in s.get('otherResources', []) for it in g.get('items', [])])
            sts = [x for x in sts if x is not None]
            if not sts:
                s['verificationStatus'] = 'NO_LINKS'
            elif all(x == 200 for x in sts):
                s['verificationStatus'] = 'VERIFIED_REACHABLE'
            else:
                s['verificationStatus'] = 'PARTIALLY_VERIFIED'
        json.dump(d, open(path, 'w', encoding='utf-8'), indent=1, ensure_ascii=False)
    ok = sum(1 for v in result.values() if v == 200)
    print(f'rechecked {len(result)}, now-200: {ok}, statuses updated on {changed} link entries')


if __name__ == '__main__':
    main()
