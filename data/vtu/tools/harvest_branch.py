#!/usr/bin/env python3
"""harvest_branch.py — Fetch & parse every subject page of one VTU Adda branch.

Usage: python3 harvest_branch.py <branch> [--refetch]
Writes /home/z/my-project/data/vtu/vtuadda/<branch>.json incrementally and
caches raw HTML under /home/z/my-project/data/vtu/raw/subjects/<CODE>.html.
"""
import json
import os
import re
import subprocess
import sys
import threading
import time
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from parse_subject import extract_subjects, extract_subjects_fallback, extract_display_name

BASE = 'https://vtuadda.com'
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36'
RAW = '/home/z/my-project/data/vtu/raw'
SUBJ_RAW = os.path.join(RAW, 'subjects')
OUT = '/home/z/my-project/data/vtu/vtuadda'
CACHE = '/home/z/my-project/data/vtu/tools/link_status_cache.json'
SOURCE_NAME = 'VTU Adda – Independent Academic Resource'

os.makedirs(SUBJ_RAW, exist_ok=True)
os.makedirs(OUT, exist_ok=True)


def curl(url, outpath=None, max_time=30):
    cmd = ['curl', '-s', '-A', UA, '--max-time', str(max_time), '-L']
    if outpath:
        cmd += ['-o', outpath]
    cmd.append(url)
    return subprocess.run(cmd, capture_output=True, text=True).stdout


def fetch_page(url, outpath, refetch=False):
    """Reuse a cached raw copy if present & sizeable, else fetch."""
    if not refetch and os.path.exists(outpath) and os.path.getsize(outpath) > 20000:
        with open(outpath, encoding='utf-8', errors='replace') as f:
            return f.read(), True
    curl(url, outpath=outpath)
    time.sleep(0.3)
    if os.path.exists(outpath):
        with open(outpath, encoding='utf-8', errors='replace') as f:
            return f.read(), False
    return '', False


def link_kind(url):
    if '/folderview' in url or '/folders/' in url:
        return 'FOLDER'
    if '/file/d/' in url:
        return 'FILE'
    return 'OTHER'


def pick_subject(code, shtml, bsub):
    """Authoritative subject dict: subject-page flight data, else branch-page."""
    if shtml:
        subs = extract_subjects(shtml) or extract_subjects_fallback(shtml)
        for s in subs:
            if (s.get('code') or '').upper() == code.upper():
                return s
        if len(subs) == 1 and not bsub:
            return subs[0]
    return bsub


def collect_links(subject):
    """All resource links in a subject dict as (key, label, url) tuples."""
    links = []
    for p in subject.get('pyqs') or []:
        u = (p or {}).get('url') or ''
        if u:
            links.append(('pyqs', (p.get('name') or '').strip(), u))
    for m in subject.get('modules') or []:
        for n in (m or {}).get('notes') or []:
            u = (n or {}).get('url') or ''
            if u:
                links.append(('moduleNotes', (n.get('name') or '').strip(), u))
    for key in ('modelQuestionPapers', 'labs', 'textbooks'):
        for it in subject.get(key) or []:
            u = (it or {}).get('url') or ''
            if u:
                links.append((key, (it.get('name') or '').strip(), u))
    return links


def _load_cache():
    if os.path.exists(CACHE):
        try:
            return json.load(open(CACHE, encoding='utf-8'))
        except Exception:
            return {}
    return {}


def _save_cache(cache):
    with open(CACHE, 'w', encoding='utf-8') as f:
        json.dump(cache, f, indent=0)


def _check_one(u):
    code = subprocess.run(
        ['curl', '-s', '-o', '/dev/null', '-w', '%{http_code}', '-A', UA,
         '-L', '--max-time', '20', u],
        capture_output=True, text=True).stdout.strip()
    return int(code) if code.isdigit() else 0


def verify_links(urls, prior=None):
    """Persistent-cache link verification; 2 lanes + jitter.
    - URLs cached as 200 (or definitive 4xx) are reused.
    - Transient statuses (429/0/5xx) are always re-checked, with backoff.
    Returns {url: httpStatus}."""
    prior = prior or {}
    cache = _load_cache()
    todo = []
    for u in dict.fromkeys(urls):
        cached = cache.get(u, {}).get('status')
        if cached in (200, 404):
            continue
        todo.append(u)
    result = {u: prior.get(u, 0) for u in urls}
    lock, cache_lock = threading.Lock(), threading.Lock()

    def worker(lane):
        for u in lane:
            st = _check_one(u)
            if st in (429, 0) or st >= 500:
                time.sleep(8.0 + (hash(u) % 30) / 10.0)
                st = _check_one(u)
            if st == 429:  # Google Drive rate-limit window: back off hard
                time.sleep(45.0 + (hash(u) % 150) / 10.0)
                st = _check_one(u)
            with lock:
                result[u] = st
            with cache_lock:
                if st in (200, 404):
                    cache[u] = {'status': st,
                                'checkedAt': datetime.now(timezone.utc).isoformat(timespec='seconds')}
            time.sleep(3.0 + (hash(u) % 15) / 10.0)  # polite jitter (Drive-safe pacing)

    lanes = [[] for _ in range(2)]
    for idx, u in enumerate(todo):
        lanes[idx % 2].append(u)
    threads = [threading.Thread(target=worker, args=(lane,)) for lane in lanes if lane]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    _save_cache(cache)
    return result


def load_prior_statuses(branch, codes):
    """Seed from cache + any verified-200 statuses in an earlier branch JSON."""
    prior = {u: v['status'] for u, v in _load_cache().items()}
    path = os.path.join(OUT, f'{branch}.json')
    if not os.path.exists(path):
        return {}
    try:
        d = json.load(open(path, encoding='utf-8'))
    except Exception:
        return {}
    prior = {}
    for s in d.get('subjects', []):
        if s.get('code') not in codes:
            continue
        for p in s.get('pyqs', []):
            if p.get('httpStatus') == 200:
                prior[p['url']] = 200
        for m in s.get('moduleNotes', []):
            for n in m.get('notes', []):
                if n.get('httpStatus') == 200:
                    prior[n['url']] = 200
        for p in s.get('modelPapers', []):
            if p.get('httpStatus') == 200:
                prior[p['url']] = 200
        for g in s.get('otherResources', []):
            for it in g.get('items', []):
                if it.get('httpStatus') == 200:
                    prior[it['url']] = 200
    return prior


def build_subject_entry(code, bsub, shtml, page_error, statuses):
    entry = {'code': code, 'pageUrl': f'{BASE}/subject/{code}'}
    sub = None if page_error else pick_subject(code, shtml, bsub)
    if sub is None:
        entry['error'] = page_error or 'NO_SUBJECT_DATA_IN_FLIGHT'
        return entry

    dn = extract_display_name(shtml, code) if shtml else ''
    entry.update({
        'name': (sub.get('name') or '').strip() or dn,
        'semester': sub.get('semester'),
        'scheme': sub.get('scheme') or '',
        'type': sub.get('type') if sub.get('type') is not None else '',
        'credits': sub.get('credits'),
        'branches': sub.get('branch') or [],
    })

    entry['pyqs'] = []
    for p in sub.get('pyqs') or []:
        u = (p or {}).get('url') or ''
        if not u:
            continue
        entry['pyqs'].append({
            'label': (p.get('name') or '').strip(),
            'url': u,
            'httpStatus': statuses.get(u),
            'kind': link_kind(u),
        })

    entry['moduleNotes'] = []
    for m in sub.get('modules') or []:
        if not m:
            continue
        mn = {'moduleNumber': m.get('moduleNumber'),
              'moduleName': (m.get('name') or '').strip(),
              'moduleDescription': (m.get('description') or '').strip(),
              'notes': []}
        for n in m.get('notes') or []:
            u = (n or {}).get('url') or ''
            if not u:
                continue
            mn['notes'].append({'label': (n.get('name') or '').strip(),
                                'url': u, 'httpStatus': statuses.get(u)})
        entry['moduleNotes'].append(mn)

    entry['modelPapers'] = []
    for it in sub.get('modelQuestionPapers') or []:
        u = (it or {}).get('url') or ''
        if not u:
            continue
        entry['modelPapers'].append({'label': (it.get('name') or '').strip(),
                                     'url': u, 'httpStatus': statuses.get(u)})

    entry['otherResources'] = []
    for key in ('labs', 'textbooks'):
        cleaned = []
        for it in sub.get(key) or []:
            u = (it or {}).get('url') or ''
            if not u:
                continue
            cleaned.append({'label': (it.get('name') or '').strip(),
                            'url': u, 'httpStatus': statuses.get(u)})
        if cleaned:
            entry['otherResources'].append({'key': key, 'items': cleaned})
    entry['resourceKeys'] = {k: len(sub.get(k) or []) for k in sorted(sub.keys())
                             if isinstance(sub.get(k), list)}

    verified = ([p['httpStatus'] for p in entry['pyqs']] +
                [n['httpStatus'] for m in entry['moduleNotes'] for n in m['notes']] +
                [p['httpStatus'] for p in entry['modelPapers']] +
                [it['httpStatus'] for g in entry['otherResources'] for it in g['items']])
    verified = [s for s in verified if s is not None]
    if page_error:
        entry['verificationStatus'] = 'FETCH_FAILED'
    elif not verified:
        entry['verificationStatus'] = 'NO_LINKS'
    elif all(s == 200 for s in verified):
        entry['verificationStatus'] = 'VERIFIED_REACHABLE'
    else:
        entry['verificationStatus'] = 'PARTIALLY_VERIFIED'
    return entry


def main():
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

    retrieved = datetime.now(timezone.utc).isoformat(timespec='seconds')
    out_path = os.path.join(OUT, f'{branch}.json')
    doc = {'branch': branch, 'sourceName': SOURCE_NAME, 'sourceSiteUrl': BASE,
           'retrievedAt': retrieved, 'subjects': []}

    pending = []
    for i, code in enumerate(codes):
        safe = re.sub(r'[^A-Za-z0-9\-]', '_', code)
        spath = os.path.join(SUBJ_RAW, f'{safe}.html')
        shtml, err = '', ''
        if os.path.exists(spath) and os.path.getsize(spath) > 20000 and not refetch:
            with open(spath, encoding='utf-8', errors='replace') as f:
                shtml = f.read()
        else:
            try:
                shtml, _ = fetch_page(f'{BASE}/subject/{code}', spath, refetch)
                if len(shtml) < 20000:
                    err = f'PAGE_TOO_SMALL({len(shtml)})'
            except Exception as e:
                err = f'FETCH_ERROR:{e}'
        if not shtml and not err:
            err = 'EMPTY_PAGE'
        pending.append((code, bsubs.get(code), shtml, err))
        if (i + 1) % 10 == 0:
            print(f'  fetched {i + 1}/{len(codes)}')

    all_urls = set()
    for code, bsub, shtml, err in pending:
        sub = pick_subject(code, shtml, bsub)
        if sub:
            for _, _, u in collect_links(sub):
                all_urls.add(u)
    prior = load_prior_statuses(branch, set(codes))
    print(f'verifying {len(all_urls)} unique links '
          f'({len(prior)} cached-200, {len(all_urls - set(prior))} to check)...')
    statuses = verify_links(all_urls, prior=prior)
    ok = sum(1 for v in statuses.values() if v == 200)
    print(f'  verified OK: {ok}/{len(statuses)}')

    for code, bsub, shtml, err in pending:
        doc['subjects'].append(build_subject_entry(code, bsub, shtml, err, statuses))
        with open(out_path, 'w', encoding='utf-8') as f:  # checkpoint per subject
            json.dump(doc, f, indent=1, ensure_ascii=False)
    print(f'wrote {out_path} with {len(doc["subjects"])} subjects')


if __name__ == '__main__':
    main()
