#!/usr/bin/env python3
"""parse_subject.py — Extract subject objects from VTU Adda Next.js pages.

Two strategies, in order:
  1. Decode the RSC flight stream (all `self.__next_f.push([1,"..."])` chunks),
     split into rows `ID:payload`, resolve `$ID` references, and pick out the
     subject dict(s) (keys: code/name/semester/scheme/pyqs/modules).
  2. Fallback: regex walk over escaped JSON fragments in the raw HTML
     (e.g. `\"pyqs\":[...]`) and balanced-brace extract the enclosing object.

CLI:
  python3 parse_subject.py FILE.html            -> pretty-printed JSON of subject data
  python3 parse_subject.py --dump FILE.html     -> full resolved row table (debug)

Importable:
  from parse_subject import parse_rsc, extract_subjects, extract_display_name
"""
import json
import re
import sys

CHUNK_RE = re.compile(r'self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)')
ROW_RE = re.compile(r'^([0-9a-fA-F]+):(.*)$', re.S)


def decode_flight(html: str) -> str:
    """Concatenate and JSON-unescape every RSC flight chunk in the HTML."""
    chunks = CHUNK_RE.findall(html)
    out = []
    for c in chunks:
        try:
            out.append(json.loads('"' + c + '"'))
        except Exception:
            # tolerate odd escapes: try unicode_escape as a last resort
            try:
                out.append(c.encode().decode('unicode_escape'))
            except Exception:
                out.append(c)
    return ''.join(out)


def parse_rsc(full: str) -> dict:
    """Parse the RSC row stream `ID:payload` and resolve $ID references."""
    rows, order = {}, []
    for line in full.split('\n'):
        m = ROW_RE.match(line)
        if not m:
            continue
        rid, payload = m.group(1), m.group(2)
        order.append(rid)
        try:
            rows[rid] = json.loads(payload)
        except Exception:
            rows[rid] = payload

    def resolve(v, depth=0):
        if depth > 50:
            return v
        if isinstance(v, str) and v.startswith('$'):
            rid = v[1:].lstrip('LAT')  # $L1c / $@1 style prefixes
            if rid in rows:
                return resolve(rows[rid], depth + 1)
            return v
        if isinstance(v, list):
            return [resolve(x, depth + 1) for x in v]
        if isinstance(v, dict):
            return {k: resolve(x, depth + 1) for k, x in v.items()}
        return v

    return {k: resolve(rows[k]) for k in order}


def _walk(v):
    if isinstance(v, dict):
        yield v
        for x in v.values():
            yield from _walk(x)
    elif isinstance(v, list):
        for x in v:
            yield from _walk(x)


SUBJECT_KEYS = {'code', 'name', 'semester'}


def extract_subjects(html: str) -> list:
    """Return all subject-like dicts found in a page's flight data."""
    full = decode_flight(html)
    table = parse_rsc(full)
    subs = []
    for v in table.values():
        for d in _walk(v):
            if isinstance(d, dict) and SUBJECT_KEYS <= set(d.keys()) and (
                'modules' in d or 'pyqs' in d or 'scheme' in d
            ):
                subs.append(d)
    # de-duplicate by code, keep the copy with the most data
    best = {}
    for s in subs:
        c = s.get('code')
        score = (len(s.get('modules') or []), len(s.get('pyqs') or []),
                 bool(s.get('scheme')))
        if c not in best or score > best[c][0]:
            best[c] = (score, s)
    return [v[1] for v in best.values()]


def _unbalance_find(full: str, anchor: str) -> str:
    """Walk back from an escaped-JSON anchor to the enclosing object."""
    i = full.find(anchor)
    if i < 0:
        return ''
    start = full.rfind('{', 0, i)
    if start < 0:
        return ''
    depth, j, in_str, esc = 0, start, False, False
    while j < len(full):
        ch = full[j]
        if esc:
            esc = False
        elif ch == '\\':
            esc = True
        elif ch == '"':
            in_str = not in_str
        elif not in_str:
            if ch == '{':
                depth += 1
            elif ch == '}':
                depth -= 1
                if depth == 0:
                    return full[start:j + 1]
        j += 1
    return full[start:]


def extract_subjects_fallback(html: str) -> list:
    """Strategy 2: raw escaped-JSON object walk (no RSC row parsing)."""
    full = decode_flight(html)
    if 'pyqs' not in full:
        return []
    objs = []
    for m in re.finditer(r'pyqs', full):
        start = full.rfind('{', 0, m.start())
        frag = _unbalance_find(full, 'pyqs')
        if not frag:
            continue
        try:
            d = json.loads(frag)
            if isinstance(d, dict) and 'pyqs' in d:
                objs.append(d)
        except Exception:
            pass
        break  # first enclosing object only in fallback mode
    return objs


def extract_display_name(html: str, code: str = '') -> str:
    """The subject display name: h1 first (VTU Adda renders it as h1),
    then any h3 containing the code, then empty string."""
    for tag in ('h1', 'h2', 'h3'):
        for m in re.finditer(
                r'<%s[^>]*>(.*?)</%s>' % (tag, tag), html, re.S):
            t = re.sub(r'<[^>]+>', '', m.group(1))
            t = t.replace('<!-- -->', '').strip()
            t = re.sub(r'\s+', ' ', t)
            if t and (not code or code.lower() in t.lower() or len(t) > 6):
                return t
    return ''


def parse_subject_file(path: str) -> dict:
    html = open(path, encoding='utf-8', errors='replace').read()
    subs = extract_subjects(html)
    if not subs:
        subs = extract_subjects_fallback(html)
    return {'subjects': subs, 'displayName': ''}


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    dump = '--dump' in sys.argv
    if not args:
        print(__doc__)
        sys.exit(1)
    html = open(args[0], encoding='utf-8', errors='replace').read()
    full = decode_flight(html)
    table = parse_rsc(full)
    if dump:
        json.dump(table, sys.stdout, indent=1, ensure_ascii=False)
        sys.exit(0)
    subs = extract_subjects(html) or extract_subjects_fallback(html)
    code = ''
    m = re.search(r'/subject/([A-Za-z0-9\-_.]+)', html)
    if m:
        code = m.group(1)
    print(json.dumps({
        'code': code,
        'displayName': extract_display_name(html, code),
        'subjects': subs,
    }, indent=1, ensure_ascii=False))
