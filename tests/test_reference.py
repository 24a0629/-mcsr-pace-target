"""参照実装(tools/pace_reference.py)のテスト。見本データから作った「正解の表」(tests/fixtures/golden.json)が、今も再現できるか。
(ページの側の確認は、tests/core.test.mjs が、同じ golden.json と照らし合わせる)"""
import json, os, sys, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'tools'))


class TestReference(unittest.TestCase):
    def test_reference_reproduces_the_golden_tables(self):
        import make_golden
        got = make_golden.build(os.path.join(ROOT, 'tests', 'fixtures', 'finishers_small.json'))
        with open(os.path.join(ROOT, 'tests', 'fixtures', 'golden.json')) as f: want = json.load(f)
        self.assertEqual(json.loads(json.dumps(got)), want)

    def test_ties_at_probability_one_do_not_depend_on_rounding_noise(self):
        import pace_reference as pr
        a = [{'lo': i * 30000, 'n': 50, 'p': p} for i, p in enumerate([1.0, 0.9, 1.0 - 1e-15, 0.4, 0.1])]
        b = [dict(x) for x in a]; b[2]['p'] = 1.0
        self.assertEqual(pr.thr(a, 20)['c'][0], pr.thr(b, 20)['c'][0])


if __name__ == '__main__':
    unittest.main()
