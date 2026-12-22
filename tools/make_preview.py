#!/usr/bin/env python3
"""index.html から、見本ページ(preview2.html)を作る。データがなくても、見せかけのデータで動く版。
Claudeの画面で見るための公開ページ(artifact)にだけ使う。index.html を直したら、これで作り直す(2つを別々に直さない)。
  python tools/make_preview.py [index.html] [preview2.html]"""
import sys

src = sys.argv[1] if len(sys.argv) > 1 else 'index.html'
dst = sys.argv[2] if len(sys.argv) > 2 else 'preview2.html'
h = open(src, encoding='utf-8').read()
old = ".catch(()=>{$('ld').hidden=false});"
assert h.count(old) == 1, 'index.html の読み込み失敗時の処理が見つかりません'
open(dst, 'w', encoding='utf-8').write(h.replace(old, ".catch(()=>init(demoData(),true,null));"))
print('作成:', dst)
