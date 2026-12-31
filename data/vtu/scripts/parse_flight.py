import re, json, sys

def find_balanced(text, start):
    """start = index right after the opening '[' of the array. Handles \\-escapes."""
    depth = 1; i = start; in_str = False
    while i < len(text):
        c = text[i]
        if c == '\\':
            i += 2; continue
        if in_str:
            if c == '"': in_str = False
        else:
            if c == '"': in_str = True
            elif c == '[': depth += 1
            elif c == ']':
                depth -= 1
                if depth == 0: return i
        i += 1
    return -1

def js_unescape(s):
    """Decode a JS-string-escaped chunk back to plain text (JSON)."""
    try:
        return json.loads('"' + s.replace('\n', '\\n').replace('\r', '\\r').replace('\t', '\\t') + '"')
    except Exception as e:
        raise

def extract_papers(html):
    out = []
    for m in re.finditer(r'\\"papers\\":\[', html):
        start = m.end()  # right after '['
        end = find_balanced(html, start)
        if end == -1:
            print('WARN: unbalanced papers array at', m.start(), file=sys.stderr); continue
        raw = html[start-1:end+1]  # include surrounding [ ]
        plain = js_unescape(raw)
        try:
            arr = json.loads(plain)
        except Exception as e:
            print('WARN: json.loads failed at', m.start(), e, file=sys.stderr); continue
        out.append(arr)
    return out

if __name__ == '__main__':
    for f in ['/home/z/my-project/data/vtu/raw/mp2022.html', '/home/z/my-project/data/vtu/raw/mp2025.html']:
        html = open(f, encoding='utf-8', errors='replace').read()
        arrs = extract_papers(html)
        total = sum(len(a) for a in arrs)
        print(f, '-> arrays:', len(arrs), 'entries:', total)
        json.dump(arrs, open('/tmp/vtuwork/' + f.split('/')[-1].replace('.html', '_papers.json'), 'w'), indent=1)
