// 実際のブラウザ(Chromium)での確認の設定。GitHub Actions の e2e.yml から実行される。
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '*.spec.mjs',
  timeout: 60000,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: 'http://localhost:4173', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  // 見本データと、大きなデータ(約40万走り)を .e2e/ に作って、静的に配信する
  webServer: {
    command: 'node tests/e2e/prepare.mjs && node tests/e2e/serve.mjs .e2e 4173',
    url: 'http://localhost:4173/site/index.html',
    reuseExistingServer: !process.env.CI,
    timeout: 180000,
  },
});
