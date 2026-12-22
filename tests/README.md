# テスト

計算が正しいまま動いているかを、自動で確かめます。コードを直したあとに実行すると、「ネジが取れた」箇所をすぐ見つけられます。

| 種類 | ファイル | 内容 | 実行 |
|---|---|---|---|
| ページの計算・設定・画面の切り替え | `core.test.mjs` | 答えが分かる小さなデータ、見本の実データと「正解の表」との一致、設定、スイッチ、ページ切り替え、大きなデータで止まらないこと | `node --test tests/core.test.mjs` |
| 収集 | `test_collect.py` | Eloの前後、リセット、棄権、抽出確率と重み、ファイルの分割、走者の番号 | `python -m unittest discover -s tests -p "test_*.py"` |
| 参照実装 | `test_reference.py` | 別に書いたPythonの計算が、「正解の表」を再現できること | (上と同じ) |
| 実際のブラウザ | `e2e/pace.spec.mjs` | 表示、言語、設定、スイッチ、絞り込み、スマートフォンの幅、約40万走りの読み込み・メモリ・再計算 | `npm install` → `npx playwright install chromium` → `npx playwright test` |

## 見本データと「正解の表」
- `fixtures/finishers_small.json`: 実データから、無作為に選んだ6,000走り(走者の名前は除いてある)。`tools/make_fixture.py` で作った。
- `fixtures/golden.json`: 参照実装(`tools/pace_reference.py`)が、見本データから出した正解の表。`tools/make_golden.py` で作る。
  - ページの計算(Node.jsのテスト)と、参照実装(Pythonのテスト)の両方が、これと一致する必要がある。
  - 計算の仕様を、意図して変えたときだけ、`python tools/make_golden.py tests/fixtures/finishers_small.json tests/fixtures/golden.json` で作り直す(変えた理由を NOTES.md に書く)。

## GitHub Actions
- `test.yml`: `index.html`、`collect.py`、`tools/`、`tests/` を変えたときに、ブラウザなしのテストを自動で実行する。
- `e2e.yml`: 実際のブラウザでのテスト。`index.html` などを変えたときに実行する。
- どちらも、サイトの自動更新(`update.yml`)とは別のワークフローなので、失敗しても、サイトの更新は止まらない。
