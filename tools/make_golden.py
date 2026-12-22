#!/usr/bin/env python3
"""参照実装(pace_reference.py)で、見本データの「正解の表」を作る(tests/fixtures/golden.json)。
ページの計算(Node.jsのテスト)と、参照実装(Pythonのテスト)の両方が、この正解と一致することを確かめる。
  python tools/make_golden.py tests/fixtures/finishers_small.json tests/fixtures/golden.json
"""
import sys, json, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import pace_reference as pr

SETTINGS = {'default': dict(bin=30, minN=20), 'original': dict(bin=10, minN=5)}
BANDS = {'Emerald': (1200, 1500)}
COMBOS = []   # (start, attempt, route, band, target_ms)
for st in ('all', 2, 3):
    for at in ('first', 'all'):
        for tg in (11, 13, 20):
            COMBOS.append((st, at, 'bastion', None, tg * 60000))
for tg in (13, 16):
    COMBOS.append(('all', 'first', 'bastion', 'Emerald', tg * 60000))
COMBOS.append((2, 'first', 'fortress', None, 13 * 60000))

def key(c): return '|'.join(str(x) for x in c)

def compute(A, OT, OE, setting, c):
    pr.B = setting['bin'] * 1000
    st, at, rt, band, tg = c
    mask = (A['full'] == 1) & pr.route(A, rt)
    if st != 'all': mask &= (A['start'] == st)
    if at == 'first': mask &= (A['rs'] == 0)
    if band:
        lo, hi = BANDS[band]; mask &= (~np.isnan(A['elo'])) & (A['elo'] >= lo) & (A['elo'] < hi)
    rows = pr.table(A, mask, tg, OT, OE, 'km', setting['minN'])
    out = []
    for k, t, bs in rows:
        out.append({'k': k, **{q: ([int(t[q][0]), bool(t[q][1]), bool(t[q][3])] if t.get(q) else None) for q in 'cst'}})
    return {'runs': int(mask.sum()), 'p': round(float(pr.overall_p(A, mask, tg, OT, OE)), 10), 'rows': out}

def build(path):
    A = pr.load(path); fin = A['finish']; A['_minrem'] = {}
    for k in pr.K:   # ページと同じ: 完走者の「完走タイム − 区間」の下位0.2%点(50件以下なら使わない)
        m = ~np.isnan(fin) & ~np.isnan(A[k]) & (fin >= A[k]); v = np.sort(fin[m] - A[k][m])
        A['_minrem'][k] = v[int(len(v) * .002)] if len(v) > 50 else 0
    OT, OE = pr.prep(A)
    return {name: {key(c): compute(A, OT, OE, s, c) for c in COMBOS} for name, s in SETTINGS.items()}

if __name__ == '__main__':
    g = build(sys.argv[1])
    json.dump(g, open(sys.argv[2], 'w'), indent=0, separators=(',', ':'))
    print('golden:', {n: len(v) for n, v in g.items()}, 'tables ->', sys.argv[2])
