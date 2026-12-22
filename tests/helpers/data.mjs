// テスト用のデータを作る道具
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './load_page.mjs';

export const loadFixture = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'finishers_small.json'), 'utf-8'));
export const loadGolden = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'golden.json'), 'utf-8'));
export const loadMeta = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'meta_small.json'), 'utf-8'));

export const SPLITS = ['nether', 'bastion', 'fortress', 'rod', 'blind', 'stronghold', 'end', 'dragon'];
const COLS = ['runner_idx', 'season', 'time', 'start', 'bastion_type', 'finish', 'mend', 'elo', 'elo_pl', 'rs', 'full', 'ff', 'win', 'bg', 'bot', 'w', 'rl', ...SPLITS];
const DEFAULTS = { season: 12, time: 1.79e9, start: 2, bastion_type: 0, finish: null, mend: null, elo: 1000, elo_pl: 1000, rs: 0, full: 1, ff: 0, win: 0, bg: 0, bot: 0, w: 1, rl: null };

/** 行(オブジェクトの配列)から、finishers.json と同じ形のデータを作る。書かなかった列は、初期値(区間は空)になる。 */
export function makeData(rows) {
  const runs = Object.fromEntries(COLS.map(c => [c, []]));
  rows.forEach((r, i) => {
    for (const c of COLS) {
      const v = c === 'runner_idx' ? (r.runner_idx ?? i) : (c in r ? r[c] : (c in DEFAULTS ? DEFAULTS[c] : null));
      runs[c].push(v);
    }
  });
  return { schema_version: 7, runners: rows.map((_, i) => [`p${i}`, '']), runs };
}

/** 決まった乱数(同じ結果になる) */
export function lcg(seed = 1) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

/** 動作確認用の大きなデータ(約n走り) */
export function makeBig(n, seed = 7) {
  const r = lcg(seed), runs = Object.fromEntries(COLS.map(c => [c, new Array(n)]));
  for (let i = 0; i < n; i += 2) {
    const start = Math.floor(r() * 5), bt = Math.floor(r() * 4), tm = 1.79e9 + Math.floor(r() * 3e6), elo = 300 + Math.floor(r() * 1900);
    const ffm = r() < 0.5, E = 400000 + r() * 900000;
    for (let q = 0; q < 2; q++) {
      const j = i + q, t = [], x = 100000 + r() * 150000;
      let c = x; for (const s of SPLITS) { t.push(Math.round(c)); c += 40000 + r() * 130000; }
      const win = !ffm && q === 0;
      const row = { runner_idx: j % 5000, season: 12, time: tm, start, bastion_type: bt, finish: win ? Math.round(E) : null, mend: Math.round(E), elo: elo + (q ? 25 : -25), elo_pl: elo,
        rs: r() < 0.2 ? 1 : 0, full: 1, ff: ffm ? 1 : 0, win: ffm ? q : (win ? 1 : 0), bg: 0, bot: 0, w: 1 + Math.floor(r() * 20), rl: null };
      SPLITS.forEach((s, k) => { row[s] = t[k] <= E ? t[k] : null; });
      for (const cn of COLS) runs[cn][j] = row[cn] ?? null;
    }
  }
  return { schema_version: 7, runners: [], runs };
}
