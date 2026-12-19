import unittest
from validation_metrics import summarise, wilson

class T(unittest.TestCase):
    def test_wilson_bounds(self):
        lo, hi = wilson(8, 10)
        self.assertTrue(0.4 < lo < 0.8 < hi < 1.0)
        self.assertTrue(all(x != x for x in wilson(0, 0)))

    def test_controls_and_conditions_are_separate(self):
        rows = [dict(participant="p", item_id=str(i), condition="unhinted", control="0", answer="earlier_low_exit" if i < 3 else "unsure", correct="1" if i < 3 else "0") for i in range(4)]
        rows += [dict(participant="p", item_id=f"c{i}", condition="unhinted", control="1", answer="earlier_low_exit" if i == 0 else "neither", correct="") for i in range(4)]
        s = summarise(rows)
        self.assertEqual(s["unhinted"]["n"], 4)
        self.assertAlmostEqual(s["unhinted"]["accuracy"], 0.75)
        self.assertAlmostEqual(s["unhinted"]["unsure_share"], 0.25)
        self.assertAlmostEqual(s["_controls"]["false_positive_rate"], 0.25)

if __name__ == "__main__":
    unittest.main()
