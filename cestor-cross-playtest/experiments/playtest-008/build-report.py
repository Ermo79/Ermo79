#!/usr/bin/env python3
"""Builds REPORT.txt from report-template.txt. A marker {{T:<prefix>:<k>}} is replaced by k consecutive
blank-line-separated blocks of analysis.txt, starting at the first line that begins with <prefix>."""
import re, pathlib
here = pathlib.Path(__file__).parent
A = (here / 'analysis.txt').read_text().split('\n')
def take(prefix, k):
    i = next(n for n, l in enumerate(A) if l.startswith(prefix))
    out, blocks = [], 0
    while i < len(A) and blocks < k:
        if A[i].strip() == '':
            blocks += 1
            if blocks < k: out.append('')
        else: out.append(A[i])
        i += 1
    return '\n'.join(out).rstrip()
T = (here / 'report-template.txt').read_text()
R = re.sub(r'\{\{T:(.+?):(\d+)\}\}', lambda m: take(m.group(1), int(m.group(2))), T)
(here / 'REPORT.txt').write_text(R)
print(len(R.split('\n')), 'lines written to REPORT.txt')
