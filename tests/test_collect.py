"""収集(collect.py)のテスト。Python標準の unittest だけで動く。
実行: python -m unittest discover -s tests -p "test_*.py"
"""
import contextlib, importlib, io, json, os, sys, tempfile, time, unittest, collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.old = os.getcwd(); os.chdir(self.tmp.name)
        import collect
        self.c = importlib.reload(collect)   # data/ は、実行したフォルダの下に作られる
        self.c.SLEEP = 0
        self.now = int(time.time())
        self._out = contextlib.redirect_stdout(io.StringIO()); self._out.__enter__()   # 収集の進み具合の表示は、テストの出力に出さない

    def tearDown(self):
        self._out.__exit__(None, None, None)
        os.chdir(self.old); self.tmp.cleanup()

    def match(self, i=1, forfeited=False, ow='VILLAGE', bt='HOUSING', events=None, comp=True, winner='a', end=800000, season=12, date=None):
        pl = [{'uuid': f'u{i}a', 'nickname': 'A', 'eloRate': 623}, {'uuid': f'u{i}b', 'nickname': 'B', 'eloRate': 625}]
        return {'id': i, 'date': date or self.now - 86400, 'season': season, 'players': pl,
                'completions': [{'uuid': f'u{i}a', 'time': end}] if comp and not forfeited else [],
                'timelines': events or [], 'changes': [{'uuid': f'u{i}a', 'change': 22, 'eloRate': 601}, {'uuid': f'u{i}b', 'change': -22, 'eloRate': 647}],
                'result': {'uuid': f'u{i}{winner}', 'time': end}, 'forfeited': forfeited, 'decayed': False,
                'seed': {'overworld': ow, 'nether': bt}, 'beginner': False, 'botSource': None}

    def record(self, i, **kw):
        p = kw.pop('p', 0.5)
        d = self.match(i, **kw)
        res = d['result']
        return {'v': self.c.VER, 'id': i, 'date': d['date'], 'season': d['season'], 'p': p,
                'ow': self.c.start_of(d), 'bt': self.c.bastion_of(d), 'end': res['time'], 'wu': res['uuid'],
                'ff': d['forfeited'], 'bg': 0, 'bot': 0, 'rows': self.c.rows(d)}

    def lines(self, path):
        with open(path, encoding='utf-8') as f: return f.read().splitlines()

    def write_recent(self, recs):
        with open(self.c.RECENT, 'w', encoding='utf-8') as f:
            for r in recs: f.write(json.dumps(r) + '\n')


class TestRows(Base):
    def test_elo_before_and_after(self):
        rows = self.c.rows(self.match(1))
        a = next(r for r in rows if r[1] == 'u1a'); b = next(r for r in rows if r[1] == 'u1b')
        self.assertEqual((a[3], a[4]), (601, 623))   # changes の eloRate は試合前、players の eloRate は試合後
        self.assertEqual((b[3], b[4]), (647, 625))

    def test_only_events_after_the_last_reset_count(self):
        T = self.c.EV
        ev = [{'uuid': 'u1a', 'time': 150000, 'type': T['nether']}, {'uuid': 'u1a', 'time': 300000, 'type': self.c.RESET},
              {'uuid': 'u1a', 'time': 420000, 'type': T['nether']}, {'uuid': 'u1a', 'time': 500000, 'type': T['bastion']}]
        a = next(r for r in self.c.rows(self.match(1, events=ev)) if r[1] == 'u1a')
        self.assertEqual(a[5], 1)                      # リセット回数
        self.assertEqual((a[6], a[7]), (420000, 500000))  # nether, bastion = 最後のリセット以降
        self.assertEqual(a[-1], [[300000, 0, 150000]])    # リセット前に nether まで進んでいた記録

    def test_reset_before_any_split_is_only_counted(self):
        ev = [{'uuid': 'u1a', 'time': 60000, 'type': self.c.RESET}, {'uuid': 'u1a', 'time': 400000, 'type': self.c.EV['nether']}]
        a = next(r for r in self.c.rows(self.match(1, events=ev)) if r[1] == 'u1a')
        self.assertEqual((a[5], a[-1]), (1, []))

    def test_events_may_arrive_newest_first(self):   # APIは新しい順に返す
        T = self.c.EV
        ev = [{'uuid': 'u1a', 'time': 500000, 'type': T['bastion']}, {'uuid': 'u1a', 'time': 200000, 'type': T['nether']}]
        a = next(r for r in self.c.rows(self.match(1, events=ev)) if r[1] == 'u1a')
        self.assertEqual((a[6], a[7]), (200000, 500000))

    def test_finisher_and_non_finisher(self):
        rows = self.c.rows(self.match(1, end=777000))
        self.assertEqual(next(r for r in rows if r[1] == 'u1a')[2], 777000)
        self.assertIsNone(next(r for r in rows if r[1] == 'u1b')[2])

    def test_missing_changes_means_unrated(self):
        d = self.match(1); d['changes'] = []
        a = next(r for r in self.c.rows(d) if r[1] == 'u1a')
        self.assertIsNone(a[3]); self.assertEqual(a[4], 623)


class TestStrata(Base):
    def test_band_boundaries(self):
        f = self.c.band_of
        self.assertEqual([f(x) for x in (0, 599, 600, 899, 900, 1199, 1200, 1499, 1500, 1999, 2000, 2800)], [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5])
        self.assertEqual(f(None), 6)

    def test_stratum_uses_the_lower_pre_match_elo(self):
        m = {'season': 12, 'changes': [{'eloRate': 1250}, {'eloRate': 1190}], 'players': [], 'seedType': 'VILLAGE', 'bastionType': 'BRIDGE', 'forfeited': False}
        self.assertEqual(self.c.stratum(m), (12, 2, 'VILLAGE', 'BRIDGE', False))

    def test_hash_is_deterministic_and_uniform(self):
        h = self.c.h01
        self.assertEqual(h(12345), h(12345))
        vals = [h(i) for i in range(100000)]
        self.assertTrue(all(0 <= v < 1 for v in vals)); self.assertAlmostEqual(sum(vals) / len(vals), 0.5, delta=0.01)

    def test_short_matches_are_excluded(self):
        self.assertTrue(self.c.skip_match({'result': {'time': 300000}})); self.assertFalse(self.c.skip_match({'result': {'time': 700000}}))
        self.assertTrue(self.c.skip_match({'result': {'time': 700000}, 'decayed': True}))


class TestSampling(Base):
    def test_inverse_probability_weights_recover_the_true_counts(self):
        import random
        random.seed(5); M = {}
        for i in range(1, 6001):
            e = random.choice([300, 750, 1050, 1350, 1700]) + random.randint(-80, 80)
            ow = random.choices(['VILLAGE', 'SHIPWRECK', 'DESERT_TEMPLE', 'RUINED_PORTAL', 'BURIED_TREASURE'], [.5, .15, .25, .07, .03])[0]
            M[i] = {'id': i, 'type': 2, 'season': 12, 'date': self.now - (6001 - i) * 8, 'forfeited': random.random() < .5, 'decayed': False,
                    'result': {'uuid': f'w{i}', 'time': random.randint(400000, 1500000)},
                    'players': [{'uuid': f'a{i}', 'nickname': 'A', 'eloRate': e}, {'uuid': f'b{i}', 'nickname': 'B', 'eloRate': e + 20}],
                    'changes': [{'uuid': f'a{i}', 'change': 5, 'eloRate': e}, {'uuid': f'b{i}', 'change': -5, 'eloRate': e + 25}],
                    'seedType': ow, 'bastionType': random.choice(['BRIDGE', 'HOUSING']), 'seed': {'overworld': ow, 'nether': 'BRIDGE'}}

        def fake(path):
            if path.startswith('/matches/'):
                d = dict(M[int(path.split('/')[2])]); d['completions'] = []; d['timelines'] = []; return d
            q = dict(x.split('=') for x in path.split('?')[1].split('&'))
            ids = sorted(M, reverse=True)
            if 'before' in q: ids = [i for i in ids if i < int(q['before'])]
            if 'season' in q: ids = [i for i in ids if M[i]['season'] == int(q['season'])]
            return [M[i] for i in ids[:int(q['count'])]]
        self.c.get = fake
        self.c.fetch(1)
        recs = [json.loads(l) for l in self.lines(self.c.RECENT)]
        true = collections.Counter(self.c.stratum(m) for m in M.values() if not self.c.skip_match(m))
        est = collections.Counter()
        for r in recs: est[self.c.stratum(M[r['id']])] += 1 / r['p']
        total_true, total_est = sum(true.values()), sum(est.values())
        self.assertAlmostEqual(total_est / total_true, 1.0, delta=0.05)
        for k, v in true.items():   # 小さな層は、全部取る(確率1)
            if v <= 3: self.assertEqual(sum(1 for r in recs if self.c.stratum(M[r['id']]) == k), v)
        self.assertLess(len(recs), total_true)      # 間引いている

    def test_second_run_adds_only_new_matches(self):
        M = {i: {'id': i, 'season': 12, 'date': self.now - (20 - i), 'forfeited': False, 'decayed': False, 'result': {'time': 700000},
                 'players': [], 'changes': [], 'seedType': 'VILLAGE', 'bastionType': 'BRIDGE'} for i in range(1, 21)}
        calls = []

        def fake(path):
            calls.append(path)
            if path.startswith('/matches/'):
                d = dict(M[int(path.split('/')[2])]); d['players'] = []; d['completions'] = []; d['timelines'] = []; return d
            q = dict(x.split('=') for x in path.split('?')[1].split('&'))
            ids = sorted(M, reverse=True)
            if 'before' in q: ids = [i for i in ids if i < int(q['before'])]
            return [M[i] for i in ids[:int(q['count'])]]
        self.c.get = fake
        self.c.C_NEW = self.c.C_BACK = 10 ** 6      # 全部取る(確率1)
        self.c.fetch(1); n1 = len(self.lines(self.c.RECENT)); self.assertEqual(n1, 20)
        self.c.fetch(1); n2 = len(self.lines(self.c.RECENT))
        ids = [json.loads(l)['id'] for l in self.lines(self.c.RECENT)]
        self.assertEqual(len(ids), len(set(ids))); self.assertEqual(n1, n2)   # 同じ試合を二重に保存しない


class TestBuild(Base):
    def setUp(self):
        super().setUp(); self.c.record = lambda: 420000

    def names(self):
        with open(self.c.RUNNERS, encoding='utf-8') as f: return json.load(f)

    def runs(self):
        with open(os.path.join('data', 'finishers.json')) as f: return json.load(f)['runs']

    def test_win_and_forfeit_columns(self):
        ev = [{'uuid': 'u1a', 'time': 100000, 'type': self.c.EV['nether']}]
        decided = self.record(1, events=ev); forf = self.record(2, forfeited=True, winner='b')
        legacy = self.record(3, forfeited=True); legacy.pop('wu')   # 勝者が分からない古い棄権の記録
        self.write_recent([decided, forf, legacy]); self.c.build(7)
        R = self.runs()
        self.assertEqual(R['win'][:2], [1, 0]); self.assertEqual(R['ff'][:2], [0, 0])
        self.assertEqual(R['win'][2:4], [0, 1])                # 棄権の試合: 勝者でない側(a)=0、勝者(b)=1
        self.assertEqual(R['ff'][2:4], [1, 1]); self.assertEqual(R['win'][4:6], [None, None])
        self.assertEqual(R['finish'][0], 800000); self.assertIsNone(R['finish'][2])
        self.assertTrue(all(len(v) == len(R['finish']) for v in R.values()))

    def test_weight_is_the_inverse_of_the_sampling_probability(self):
        self.write_recent([self.record(1, p=0.25)]); self.c.build(7)
        self.assertEqual(self.runs()['w'], [4.0, 4.0])

    def test_old_format_is_dropped_and_not_counted_as_seen(self):
        old = {'v': 2, 'id': 9, 'date': self.now - 86400, 'season': 12, 'ow': 1, 'bt': 1, 'end': 1, 'ff': False, 'rows': [['X', 'ux', 1, 1, 1] + [None] * 8]}
        self.write_recent([old, self.record(1)])
        self.assertEqual(self.c.load_seen(), {1})
        self.c.build(7); self.assertEqual(len(self.runs()['finish']), 2)

    def test_old_matches_move_to_the_archive_without_names_and_rebuild_is_stable(self):
        rec = self.record(1, date=self.now - 30 * 86400)
        self.write_recent([rec]); self.c.build(7)
        self.assertEqual(self.lines(self.c.RECENT), [])                    # recent から出た
        arch = [json.loads(l) for l in self.lines(os.path.join('data', 'archive', 's12.jsonl'))]
        self.assertNotIn('nick', json.dumps(arch)); self.assertEqual(len(arch[0]['runs']['finish']), 2)
        before = self.runs(); self.c.build(7)
        self.assertEqual(before, self.runs()); self.assertEqual(self.c.load_seen(), {1})

    def test_archive_files_rotate_before_the_size_limit(self):
        self.c.ARCH_MAX = 1500
        for i in range(1, 6):
            self.write_recent([self.record(i, date=self.now - 30 * 86400)]); self.c.build(7)
        files = sorted(os.listdir(os.path.join('data', 'archive')))
        self.assertGreater(len(files), 1); self.assertEqual(files[0], 's12.jsonl')
        self.assertEqual(len(self.runs()['finish']), 10); self.assertEqual(self.c.load_seen(), {1, 2, 3, 4, 5})

    def test_runner_index_is_stable_and_names_stay_in_runners_json(self):
        self.write_recent([self.record(1)]); self.c.build(7)
        names = self.names(); self.assertEqual([n[1] for n in names], ['u1a', 'u1b'])
        self.write_recent([self.record(1), self.record(2)]); self.c.build(7)
        self.assertEqual([n[1] for n in self.names()][:2], ['u1a', 'u1b'])   # 番号は変わらない


if __name__ == '__main__':
    unittest.main()
