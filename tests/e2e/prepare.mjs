// ブラウザのテスト用に、公開サイトと同じ形のフォルダを作る(.e2e/site = 見本データ、.e2e/large = 大きなデータ)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../helpers/load_page.mjs';
import { loadFixture, loadMeta, makeBig } from '../helpers/data.mjs';

const out = path.join(ROOT, '.e2e');
fs.rmSync(out, { recursive: true, force: true });
function site(name, data, meta) {
  const dir = path.join(out, name, 'data');
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(out, name, 'index.html'));
  fs.writeFileSync(path.join(dir, 'finishers.json'), JSON.stringify(data));
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta));
}
site('site', loadFixture(), loadMeta());
const big = makeBig(400000);
const fin = big.runs.finish.filter(v => v != null);
site('large', big, { runs: big.runs.finish.length, finishers: fin.length, record_ms: Math.min(...fin.slice(0, 50000)), snapshot_date: '2026-01-01' });
console.log('テスト用のサイトを .e2e/ に作りました');
