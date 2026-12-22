// 実際のブラウザ(Chromium)での確認。実行: npx playwright test
import { test, expect } from '@playwright/test';

/** ページを開いて、表が出るまで待つ。読み込み中に出たエラーを、配列で返す */
async function open(page, path = '/site/index.html') {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(path);
  await expect(page.locator('#tb tr').first()).toBeVisible({ timeout: 90000 });
  return errors;
}

test('見本の実データを読み込み、エラーなしで表(9行)が出る', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('#tb tr')).toHaveCount(9);
  await expect(page.locator('#info')).toContainText('bastion runs');
  expect(errors).toEqual([]);
});

test('言語の切り替え: 日本語にすると、見出しが日本語になる', async ({ page }) => {
  await open(page);
  await page.click('#sw button[data-l="ja"]');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await expect(page.locator('#info')).toContainText('走り');
});

test('設定ページ: リンクで開き、同じリンクをもう一度押すと戻る', async ({ page }) => {
  await open(page);
  await page.click('#setLink');
  await expect(page.locator('#settingsv')).toBeVisible();
  await expect(page.locator('#mainv')).toBeHidden();
  await page.click('#setLink');
  await expect(page.locator('#mainv')).toBeVisible();
});

test('スイッチ: 偏りの補正をオフにすると、「偏り補正あり」の表示が消える', async ({ page }) => {
  await open(page);
  await expect(page.locator('#info')).toContainText('bias-corrected');
  await page.click('#setLink');
  const sw = page.locator('button.sw[data-for="tCorr"]');
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await page.click('#setLink');
  await expect(page.locator('#info')).not.toContainText('bias-corrected');
});

test('絞り込み: スタート形態を変えると、件数が変わる', async ({ page }) => {
  await open(page);
  const before = await page.locator('#info').innerText();
  await page.selectOption('#ow', '2');
  await expect(page.locator('#info')).not.toHaveText(before);
  await page.selectOption('#at', 'all');          // 以前、走り方の選択欄が再計算につながっていなかった
  await expect(page.locator('#info')).not.toContainText('first-view');
});

test('「50%の目標にする」ボタン: 目標タイムが、時刻の形で入る', async ({ page }) => {
  await open(page);
  await page.click('#autoT');
  await expect(page.locator('#tt')).toHaveValue(/^\d+:\d\d$/);
  await expect(page.locator('#info')).toContainText('chance of hitting it');
});

test('スマートフォンの幅(390px)でも、横にはみ出さない', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(1);
});

test('大きなデータ(約40万走り): 読み込み・メモリ・絞り込みの再計算が、上限の中に収まる', async ({ page }) => {
  test.setTimeout(240000);
  const t0 = Date.now();
  const errors = await open(page, '/large/index.html');
  const loadMs = Date.now() - t0;
  const heapMB = await page.evaluate(() => (performance.memory ? performance.memory.usedJSHeapSize / 1e6 : 0));
  const before = await page.locator('#info').innerText();
  const t1 = Date.now();
  await page.selectOption('#ow', '2');
  await expect(page.locator('#info')).not.toHaveText(before);
  const redrawMs = Date.now() - t1;
  test.info().annotations.push({ type: 'perf', description: `読み込み ${loadMs} ms / メモリ ${Math.round(heapMB)} MB / 絞り込みの再計算 ${redrawMs} ms` });
  console.log(`[perf] 読み込み ${loadMs} ms / メモリ ${Math.round(heapMB)} MB / 絞り込みの再計算 ${redrawMs} ms`);
  expect(errors).toEqual([]);
  expect(loadMs).toBeLessThan(90000);
  if (heapMB) expect(heapMB).toBeLessThan(1500);
  expect(redrawMs).toBeLessThan(10000);
});
