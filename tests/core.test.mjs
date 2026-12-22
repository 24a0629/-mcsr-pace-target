// ページの計算・設定・画面の切り替えのテスト(Node.js標準のテスト機能。ブラウザは不要)
// 実行: node --test tests/core.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage } from './helpers/load_page.mjs';
import { loadFixture, loadGolden, loadMeta, makeData, makeBig, lcg, SPLITS } from './helpers/data.mjs';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} と ${b} の差が ${eps} より大きい`);
const fixture = loadFixture(), golden = loadGolden(), meta = loadMeta();
const pageWith = (data, opts) => { const p = loadPage(opts); p.init(data, { meta }); return p; };

// ---------- 初期値と設定 ----------
test('初期値: 箱の幅30秒・最小サンプル20・順序の補正オン・偏りの補正オン・棄権は中立', () => {
  const p = loadPage();
  assert.equal(p.ev('SET.minN'), 20); assert.equal(p.ev('SET.binW'), 30);
  assert.equal(p.ev('R5'), 20); assert.equal(p.ev('B'), 30000);
  assert.equal(p.ev('SET.tidyMono'), true); assert.equal(p.ev('SET.corr'), true);
  assert.equal(p.ev('SET.ffFail'), false); assert.equal(p.ev('SET.mode'), 'ranked');
});

test('設定の検証: 不正な値は初期値に戻る', () => {
  const p = loadPage();
  const s = p.json("normSet({minN:0,binW:7,lv:[.5,.8,.2],custom:[1,2],mode:'x',corr:false})");
  assert.equal(s.minN, 20); assert.equal(s.binW, 30); assert.deepEqual(s.lv, [0.8, 0.5, 0.2]);
  assert.equal(s.custom.length, 8); assert.equal(s.mode, 'ranked'); assert.equal(s.corr, false);
  const ok = p.json("normSet({minN:30,binW:10,lv:[.9,.6,.3],mode:'rsg'})");
  assert.equal(ok.minN, 30); assert.equal(ok.binW, 10); assert.deepEqual(ok.lv, [0.9, 0.6, 0.3]); assert.equal(ok.mode, 'rsg');
});

test('スイッチ: タップで切り替わり、ブラウザに保存される', () => {
  const p = loadPage();
  assert.equal(p.sw('tMono').attrs['aria-checked'], 'true');
  p.sw('tMono').onclick();
  assert.equal(p.ev('SET.tidyMono'), false);
  assert.equal(p.sw('tMono').attrs['aria-checked'], 'false');
  assert.equal(JSON.parse(p.localStorage.getItem('settings')).tidyMono, false);
  // 偏りの補正をオフにすると、「棄権を失敗とする」は押せなくなる
  p.sw('tCorr').onclick();
  assert.equal(p.ev('SET.corr'), false); assert.equal(p.el('tFF').disabled, true);
});

test('設定ページ: 同じリンクをもう一度押すと戻れる', () => {
  const p = loadPage();
  p.location.hash = '#settings'; p.ev('view()');
  assert.equal(p.el('settingsv').hidden, false); assert.equal(p.el('mainv').hidden, true);
  assert.equal(p.el('setLink').attrs.href, '#main');
  p.location.hash = '#main'; p.ev('view()');
  assert.equal(p.el('settingsv').hidden, true); assert.equal(p.el('mainv').hidden, false);
  assert.equal(p.el('setLink').attrs.href, '#settings');
  p.location.hash = '#thanks'; p.ev('view()');
  assert.equal(p.el('thanksv').hidden, false);
});

test('言語とゲームモード: 最後の列の名前が切り替わる', () => {
  const p = loadPage();
  assert.equal(p.ev('RTM()'), 'Out of reach');
  p.ev("setLang('ja')"); assert.equal(p.ev('document.documentElement.lang'), 'ja'); assert.equal(p.ev('RTM()'), '目標に届かない');
  p.ev("SET.mode='rsg';applySet()"); assert.equal(p.ev('RTM()'), 'リセット');
  p.ev("setLang('en')"); assert.equal(p.ev('RTM()'), 'Reset');
});

// ---------- 計算の答え合わせ(答えが分かる小さなデータ) ----------
test('カプラン・マイヤー法: 重みと打ち切りの答え合わせ', () => {
  // 同じ箱の4走り: A 600秒で完走(重み3)、B 900秒で完走(1)、C 500秒で打ち切り(2)、D 1000秒で打ち切り(3)。目標700秒。
  const data = makeData([
    { finish: 600000, mend: 600000, nether: 100000, w: 3 }, { finish: 900000, mend: 900000, nether: 100000, w: 1 },
    { finish: null, mend: 500000, nether: 100000, w: 2 }, { finish: null, mend: 1000000, nether: 100000, w: 3 },
  ]);
  const p = pageWith(data);
  p.ev('POP=new Uint8Array(N).fill(1);CORR=true');
  const bs = p.json("binsKM('nether',700000,720000)");
  assert.equal(bs.length, 1);
  near(bs[0].p, 3 / 7);            // C(重み2)が打ち切られて、残り7。A(重み3)の完走で 1−3/7 が生存 → 達成 3/7
  near(bs[0].n, 81 / 23);          // 有効サンプル数 (Σw)²/Σw² = 9²/(9+1+4+9)
});

test('完走者だけの計算: 重みつきの割合と、有効サンプル数', () => {
  const data = makeData([
    { finish: 600000, mend: 600000, nether: 125000, w: 1 }, { finish: 900000, mend: 900000, nether: 125000, w: 3 },
    { finish: 610000, mend: 610000, nether: 155000, w: 2 },
  ]);
  const p = pageWith(data);
  const bs = p.json("binsF([0,1,2],'nether',700000,720000)");
  const b = bs.find(x => x.lo === 120000); near(b.p, 0.25); near(b.n, 16 / 10);
  near(bs.find(x => x.lo === 150000).p, 1);
});

test('ならし方と線の読み取り: ピークの後は小さくならない・「+」は末尾に達した線', () => {
  const p = loadPage();
  p.ctx.__bs = [0.9, 0.8, 0.6, 0.55, 0.3, 0.1].map((v, i) => ({ lo: i * 30000, n: 50, p: v }));
  const t = p.json('thr(__bs,0.25)');
  assert.equal(t.c.ms, 30000); assert.equal(t.s.ms, 90000); assert.equal(t.t.ms, 120000);
  assert.equal(t.r.ms, 150000); assert.equal(t.c.sat, false);
  // 途中で、確率が一度上がっても、前の最小値で押さえられる
  p.ctx.__bs2 = [0.5, 0.6, 0.4, 0.55].map((v, i) => ({ lo: i * 30000, n: 50, p: v }));
  const t2 = p.json('thr(__bs2,0.01)'); assert.equal(t2.s.ms, 30000);
  // 確率が最後まで下がらない線は「+」(末尾に達した)
  p.ctx.__bs3 = [0.95, 0.9, 0.85].map((v, i) => ({ lo: i * 30000, n: 50, p: v }));
  const t3 = p.json('thr(__bs3,0.05)'); assert.equal(t3.c.ms, 60000); assert.equal(t3.c.sat, true);
  // サンプルが最小値に届かない箱は、ほかに根拠がないときだけ使い、括弧つき(lo=true)
  p.ctx.__bs4 = [{ lo: 0, n: 3, p: 0.9 }, { lo: 30000, n: 3, p: 0.1 }];
  const t4 = p.json('thr(__bs4,0.05)'); assert.equal(t4.c.lo, true);
});

test('損益分岐: リセット後の確率と続けた確率が等しくなる時刻(答え 240秒)', () => {
  const T = 720000, r = lcg(3), rows = [];
  for (let i = 0; i < 4000; i++) {  // 続けた走り: bastion の時刻 s で、達成確率 1−(s−120)/240
    const s = 120000 + r() * 280000, pr = Math.min(1, Math.max(0, 1 - (s - 120000) / 240000));
    const f = r() < pr ? T - 10000 : T + 60000; rows.push({ bastion: Math.round(s), finish: f, mend: f });
  }
  for (let i = 0; i < 800; i++) {    // リセットした走り: リセット時刻に関係なく、達成確率 0.5
    const rt = 100000 + r() * 320000, f = r() < 0.5 ? T - 10000 : T + 60000;
    rows.push({ finish: f, mend: f, rl: [[Math.round(rt), 0, Math.round(rt - 30000)]] });
  }
  const p = pageWith(makeData(rows));
  p.ev('R5=5;B=10000;POP=new Uint8Array(N).fill(1);POPR=null;CORR=true');
  const t = p.json(`thr(binsKM('bastion',${T},900000),resetMap(${T}))`);
  assert.ok(t.r && Math.abs(t.r.ms - 240000) <= 30000, `線は ${t.r && t.r.ms} ミリ秒`);
});

test('棄権の扱い: 「失敗とする」をオンにすると、棄権した人だけ、いつまでも完走しない扱いになる', () => {
  const data = makeData([
    { finish: null, mend: 500000, ff: 1, win: 0, nether: 100000 },   // 棄権した人
    { finish: null, mend: 500000, ff: 1, win: 1, nether: 100000 },   // 相手の棄権で勝った人(打ち切り)
  ]);
  const p = pageWith(data);
  assert.equal(p.ev('String(OT[0])'), '500000');
  p.ev('SET.ffFail=true;prep()');
  assert.equal(p.ev('String(OT[0])'), 'Infinity'); assert.equal(p.ev('String(OT[1])'), '500000');
});

test('最短の残り時間(上限の時刻の元): 完走者の「完走タイム − 区間」の下位0.2%点', () => {
  const p = pageWith(fixture);
  const R = fixture.runs;
  for (const k of ['nether', 'blind']) {
    const a = []; R.finish.forEach((f, i) => { const v = R[k][i]; if (f != null && v != null && f >= v) a.push(f - v); });
    a.sort((x, y) => x - y);
    assert.equal(p.ev(`MGD.${k}`), a[Math.floor(a.length * 0.002)]);
  }
});

// ---------- 見本の実データでの確認 ----------
function configure(p, setting, [st, at, rt, band, tg]) {
  const s = setting === 'default' ? { bin: 30, minN: 20 } : { bin: 10, minN: 5 };
  p.ev(`SET.binW=${s.bin};SET.minN=${s.minN};SET.tidyMono=false;SET.tidyCap=false;SET.corr=true;SET.ffFail=false;R5=SET.minN;B=SET.binW*1000`);
  p.el('rt').value = rt; p.el('ow').value = String(st); p.el('at').value = at; p.el('sk').value = band === 'Emerald' ? '3' : 'all';
  p.setTarget(tg);
}
const rowsOf = p => p.json("ROWS.map((t,i)=>({k:K[i],c:t.c?[t.c.ms,!!t.c.lo,!!t.c.sat]:null,s:t.s?[t.s.ms,!!t.s.lo,!!t.s.sat]:null,t:t.t?[t.t.ms,!!t.t.lo,!!t.t.sat]:null}))");

for (const setting of ['default', 'original']) {
  test(`見本の実データ: ページの表が、参照実装の正解と一致する(${setting}の設定)`, () => {
    const p = pageWith(fixture);
    for (const [key, exp] of Object.entries(golden[setting])) {
      const [st, at, rt, band, tg] = key.split('|');
      configure(p, setting, [st === 'all' ? 'all' : Number(st), at, rt, band === 'None' ? null : band, Number(tg)]);
      const got = rowsOf(p);
      assert.equal(got.length, exp.rows.length, key);
      got.forEach((g, i) => { for (const q of ['c', 's', 't']) assert.deepEqual(g[q], exp.rows[i][q], `${key} / ${g.k} / ${q}`); });
      near(p.ev(`overallP(${tg})`), exp.p, 1e-8);
      assert.equal(p.runCount(), exp.runs, `${key} の走り数`);
    }
  });
}

test('順序の補正(初期値オン): 各列が、上から下へ、小さくならない', () => {
  const p = pageWith(fixture);
  for (const key of Object.keys(golden.default)) {
    const [st, at, rt, band, tg] = key.split('|');
    configure(p, 'default', [st === 'all' ? 'all' : Number(st), at, rt, band === 'None' ? null : band, Number(tg)]);
    p.ev('SET.tidyMono=true;draw()');
    const rows = rowsOf(p);
    for (const q of ['c', 's', 't']) {
      let prev = -1;
      for (const r of rows) { if (r[q]) { assert.ok(r[q][0] >= prev, `${key} ${r.k} ${q}`); prev = r[q][0]; } }
    }
  }
});

test('絞り込み: 初見とリセット後を足すと、すべてになる。実力帯は、ゴールデンと一致', () => {
  const p = pageWith(fixture);
  p.el('rt').value = 'all'; const n = {};
  for (const at of ['first', 'reset', 'all']) { p.el('at').value = at; p.ev('draw()'); n[at] = p.runCount(); }
  assert.equal(n.first + n.reset, n.all); assert.ok(n.first > 0 && n.reset > 0);
  configure(p, 'default', ['all', 'first', 'bastion', 'Emerald', 780000]);
  assert.equal(p.runCount(), golden.default['all|first|bastion|Emerald|780000'].runs);
});

test('絞り込みを覚えておく: 次に開いたときに戻る', () => {
  const p = pageWith(fixture);
  p.sw('tRem').onclick();
  p.select('ow', '3'); p.select('sk', '3'); p.select('at', 'all');
  const q = loadPage({ settings: p.localStorage.getItem('settings') });
  q.init(fixture, { meta });
  assert.equal(q.el('ow').value, '3'); assert.equal(q.el('sk').value, '3'); assert.equal(q.el('at').value, 'all');
});

test('「50%の目標にする」ボタン: 達成確率がちょうど50%を超える最初の時刻になる', () => {
  const p = pageWith(fixture);
  p.el('autoT').onclick();
  const t = Number(p.el('sl').value), hi = p.ev('HI');
  assert.ok(t === hi || (p.ev(`overallP(${t})`) >= 0.5 && p.ev(`overallP(${t - 10000})`) < 0.5), `目標 ${t}`);
});

test('注意書き: 達成確率が5%未満の目標・スタート形態がallのとき', () => {
  const p = pageWith(fixture);
  p.setTarget(420000);
  assert.match(p.el('pNote').textContent, /very hard/);
  p.setTarget(780000); p.el('ow').value = 'all'; p.ev('draw()');
  assert.match(p.el('seedNote').textContent, /Ruined Portal/);
});

test('リセット後の損益分岐: リセットの記録がないデータでは、選べない', () => {
  const noRl = JSON.parse(JSON.stringify(fixture)); delete noRl.runs.rl;
  const p = pageWith(noRl);
  assert.equal(p.el('ps').options.find(o => o.value === 'be').disabled, true);
  const q = pageWith(fixture);
  assert.equal(q.el('ps').options.find(o => o.value === 'be').disabled, false);
});

// ---------- 大きなデータでも止まらない(以前の不具合: 12万走りを超えると「データの概要」が止まった) ----------
test('大きなデータ(約24万走り): 読み込み・計算・データの概要が止まらず、遅すぎない', () => {
  const t0 = Date.now();
  const p = loadPage(); p.init(makeBig(240000));
  p.el('ow').value = '2'; p.ev('draw()');
  const s = p.ev('summary()');
  assert.ok(s.length > 200 && s.includes('runs 240000'));
  assert.ok(Date.now() - t0 < 30000, `${Date.now() - t0} ms かかった`);
});

test('見せかけのデータ(デモ): すべての列の長さがそろい、最後まで計算できる', () => {
  const p = loadPage();
  const ok = p.json("(()=>{const d=demoData();const n=d.runs.finish.length;return Object.values(d.runs).every(a=>a.length===n)&&n>1000})()");
  assert.equal(ok, true);
  p.ev('init(demoData(),true,null)');
  assert.ok(p.runCount() > 100);
});
