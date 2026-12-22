#!/usr/bin/env python3
"""実データの finishers.json から、テスト用の小さな見本(走者の名前なし)を作る。
  python tools/make_fixture.py finishers.json tests/fixtures/finishers_small.json [--matches 3000] [--seed 1]
同じ試合の2人(行が連続している)を、ペアのまま無作為に選ぶ。走者の名前とUUIDは、p0, p1, … に置き換える。"""
import json, sys, random, argparse

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('src'); ap.add_argument('dst')
    ap.add_argument('--matches', type=int, default=3000); ap.add_argument('--seed', type=int, default=1)
    a = ap.parse_args()
    d = json.load(open(a.src, encoding='utf-8')); R = d['runs']; n = len(R['finish'])
    pairs, i = [], 0
    while i < n:  # 同じ試合の2人は、行が連続していて、終了時刻・日時・スタート形態が同じ
        if i + 1 < n and R['mend'][i] == R['mend'][i + 1] and R['time'][i] == R['time'][i + 1] and R['start'][i] == R['start'][i + 1]:
            pairs.append((i, i + 1)); i += 2
        else:
            pairs.append((i,)); i += 1
    random.Random(a.seed).shuffle(pairs)
    keep = sorted(j for p in pairs[:a.matches] for j in p)
    out = {k: [v[j] for j in keep] for k, v in R.items()}
    remap = {}
    for j, r in enumerate(out['runner_idx']):
        remap.setdefault(r, len(remap)); out['runner_idx'][j] = remap[r]
    res = {'schema_version': d.get('schema_version'), 'runners': [[f'p{k}', ''] for k in range(len(remap))], 'runs': out}
    json.dump(res, open(a.dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    fin = [x for x in out['finish'] if x is not None]
    meta = {'schema_version': d.get('schema_version'), 'runs': len(out['finish']), 'finishers': len(fin),
            'record_ms': min(fin) if fin else None, 'snapshot_date': '2026-01-01'}
    json.dump(meta, open(a.dst.replace('finishers_small', 'meta_small'), 'w'))
    print(f'{len(out["finish"])} 走り(完走 {len(fin)})、走者 {len(remap)} 人 -> {a.dst}')

if __name__ == '__main__':
    main()
