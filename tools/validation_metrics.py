#!/usr/bin/env python3
"""Metrics for the Set Maker listening / learning validation (see VALIDATION/SET_MAKER_PROTOCOL.md).

Input CSV columns: participant,item_id,condition,control,answer,correct
  condition: free text (e.g. "hinted", "unhinted", "transfer")
  control:   1 for negative-control items (no real difference between takes), else 0
  answer:    chosen option or "unsure"
  correct:   1/0 for items with a known answer; empty for controls
Outputs accuracy with a Wilson 95% interval per condition, the share of "unsure", and the control false-positive rate.
This script only computes numbers from data it is given. It has NOT been run on human data."""
import csv, math, sys
from collections import defaultdict

def wilson(k, n, z=1.96):
    if n == 0:
        return (float("nan"), float("nan"))
    p = k / n
    d = 1 + z * z / n
    c = p + z * z / (2 * n)
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return ((c - h) / d, (c + h) / d)

def summarise(rows):
    by = defaultdict(lambda: {"n": 0, "k": 0, "unsure": 0})
    ctl = {"n": 0, "claimed_difference": 0}
    for r in rows:
        if r["control"] == "1":
            ctl["n"] += 1
            ctl["claimed_difference"] += r["answer"] not in ("unsure", "neither")
            continue
        s = by[r["condition"]]
        s["n"] += 1
        s["unsure"] += r["answer"] == "unsure"
        s["k"] += r["correct"] == "1"
    out = {}
    for cond, s in by.items():
        lo, hi = wilson(s["k"], s["n"])
        out[cond] = {"n": s["n"], "accuracy": s["k"] / s["n"] if s["n"] else None, "ci95": (lo, hi), "unsure_share": s["unsure"] / s["n"] if s["n"] else None}
    out["_controls"] = {"n": ctl["n"], "false_positive_rate": ctl["claimed_difference"] / ctl["n"] if ctl["n"] else None}
    return out

def load(path):
    with open(path, newline="") as f:
        return list(csv.DictReader(f))

if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: validation_metrics.py results.csv")
    for k, v in summarise(load(sys.argv[1])).items():
        print(k, v)
