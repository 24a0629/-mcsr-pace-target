// index.html の <script> を、画面(DOM)の代わりの「見せかけの部品」と一緒に、Node.js上で動かす道具。
// ブラウザなしで、ページの計算・設定・画面の切り替えを、プログラムから操作して確かめられる。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..', '..');
export const readIndexHtml = () => fs.readFileSync(path.join(ROOT, 'index.html'), 'utf-8');

function parseSelects(html) {
  const out = {};
  for (const m of html.matchAll(/<select id="(\w+)"[^>]*>([\s\S]*?)<\/select>/g)) {
    out[m[1]] = [...m[2].matchAll(/<option value="([^"]*)"([^>]*)>/g)].map(o => ({
      value: o[1], textContent: '', disabled: /\bdisabled\b/.test(o[2]), selected: /\bselected\b/.test(o[2]) }));
  }
  return out;
}

function makeEl(id) {
  const el = {
    id, value: '', textContent: '', innerHTML: '', hidden: false, className: '', checked: false, disabled: false,
    dataset: {}, attrs: {}, style: {}, options: [], onclick: null, onchange: null, onkeydown: null,
    classList: {
      _s: new Set(),
      toggle(c, on) { if (on === undefined) { this._s.has(c) ? this._s.delete(c) : this._s.add(c); } else { on ? this._s.add(c) : this._s.delete(c); } },
      add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); },
    },
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'href') this.href = String(v); },
    getAttribute(k) { return this.attrs[k]; },
    closest() { return null; }, focus() {}, remove() {}, querySelectorAll() { return []; },
    querySelector() { return this._child || (this._child = makeEl(id + ':child')); },
  };
  return el;
}

export function loadPage({ settings = null, lang = null } = {}) {
  const html = readIndexHtml();
  const script = html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'));
  const selects = parseSelects(html);
  const els = {};
  const getEl = id => {
    if (!els[id]) {
      const e = makeEl(id);
      if (selects[id]) {
        e.options = selects[id].map(o => ({ ...o }));
        const sel = e.options.find(o => o.selected) || e.options[0];
        e.value = sel ? sel.value : '';
      }
      els[id] = e;
    }
    return els[id];
  };
  // 設定スイッチ(丸が動くボタン)・言語ボタン・プリセットのコピーボタン
  const switches = [...html.matchAll(/<button class="sw"[^>]*data-for="(\w+)"/g)].map(m => {
    const e = makeEl('sw:' + m[1]); e.dataset.for = m[1]; return e;
  });
  const langButtons = ['ja', 'en'].map(l => { const e = makeEl('lang:' + l); e.dataset.l = l; return e; });
  const copyButtons = ['aggressive', 'balanced', 'persistent'].map(c => { const e = makeEl('copy:' + c); e.dataset.c = c; return e; });
  const documentStub = {
    documentElement: { lang: lang || 'en', dataset: {} },
    title: '',
    getElementById: getEl,
    querySelectorAll(sel) {
      if (sel === '.sw') return switches;
      if (sel === '#sw button') return langButtons;
      if (sel === '[data-c]') return copyButtons;
      if (sel === 'option[value=all]') return Object.keys(selects).flatMap(id => getEl(id).options.filter(o => o.value === 'all'));
      return [];
    },
  };
  const store = {};
  if (settings) store.settings = typeof settings === 'string' ? settings : JSON.stringify(settings);
  const localStorage = {
    getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; }, _store: store,
  };
  const location = { hash: '' };
  const ctx = vm.createContext({
    document: documentStub, localStorage, location, console,
    addEventListener() {}, scrollTo() {}, fetch: () => Promise.reject(new Error('no network in tests')),
  });
  vm.runInContext(script, ctx, { filename: 'index.html<script>' });
  const ev = code => vm.runInContext(code, ctx);
  const page = {
    ctx, ev, el: getEl, switches, langButtons, localStorage, location,
    /** ページの中で式を計算し、結果を普通のJSON値として返す(オブジェクトの比較用) */
    json: code => JSON.parse(vm.runInContext(`JSON.stringify(${code})`, ctx)),
    sw: name => switches.find(s => s.dataset.for === name),
    /** 選択欄の値を変えて、変更の処理を呼ぶ */
    select(id, value) { const e = getEl(id); e.value = value; if (e.onchange) e.onchange({ target: e }); },
    /** データを読み込んで、最初の計算まで行う */
    init(data, { meta = null, demo = false } = {}) { ctx.__data = data; ctx.__meta = meta; ev(`init(__data,${demo},__meta)`); },
    /** 目標タイムを(ミリ秒で)変えて、再計算する */
    setTarget(ms) { ev(`setT(${ms})`); },
    flush: () => new Promise(r => setImmediate(r)),
    /** 「N 走り」の表示から、件数を取り出す */
    runCount() { const m = /<strong>([\d,]+)<\/strong>/.exec(getEl('info').innerHTML); return m ? Number(m[1].replace(/,/g, '')) : null; },
  };
  return page;
}
