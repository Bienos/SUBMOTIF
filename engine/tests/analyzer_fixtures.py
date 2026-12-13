#!/usr/bin/env python3
"""Synthetic-fixture regression for submotif-analyze (stdlib only).
Synthetic signals verify extraction logic; they are NOT evidence of accuracy on real music.
Usage: python3 -I engine/tests/analyzer_fixtures.py <build_dir>"""
import json, os, subprocess, sys, tempfile

build = sys.argv[1] if len(sys.argv) > 1 else "engine/build"
exe = ".exe" if os.name == "nt" else ""
if not os.path.exists(os.path.join(build, "sm_fixture" + exe)) and os.path.exists(os.path.join(build, "Release", "sm_fixture" + exe)):
    build = os.path.join(build, "Release")  # multi-config generators (Visual Studio, Xcode)
fx, an = os.path.join(build, "sm_fixture" + exe), os.path.join(build, "submotif-analyze" + exe)
cases = [
    ("--bpm 128 --offset-ms 250", "A"), ("--bpm 124 --rate 48000 --root 2 --minor 1", "D"),
    ("--bpm 140 --offset-ms 1200 --root 7 --minor 0 --layout intro:8,groove:48,breakdown:8,groove:32,outro:8", "G"),
    ("--bpm 132.5 --offset-ms 90 --root 0 --minor 1", "C"), ("--bpm 145 --offset-ms 600 --root 5 --minor 1 --seed 3", "F"),
]
label = {"intro": "intro", "groove": "core", "breakdown": "breakdown", "outro": "outro"}
fails = 0
with tempfile.TemporaryDirectory() as d:
    for args, root in cases:
        wav = os.path.join(d, "t.wav")
        subprocess.run([fx, wav] + args.split(), check=True)
        a = json.loads(subprocess.run([an, wav], check=True, capture_output=True).stdout)
        t = json.load(open(wav + ".truth.json"))
        g = a["grid"]
        downs = [b for b, i in zip(g["beats"], g["beat_in_bar"]) if i == 0]
        err_ms = min(abs(x - t["first_downbeat_frame"]) for x in downs) / t["sample_rate"] * 1000
        segs = [(s["label"], s["start_bar"]) for s in a["structure"]["segments"]]
        want = [(label[s["kind"]], s["start_bar"]) for s in t["sections"]]
        checks = {
            "bpm": abs(g["bpm"] - t["bpm"]) < 0.01,
            "downbeat<5ms": err_ms < 5.0,
            "structure": segs == want,
            "key_root": a["key"]["name"].rstrip("m") == root,
            "confidence>0.6": g["confidence"] > 0.6,
            # groove: fixtures are four-on-the-floor kicks with off-beat hats, quantised
            "groove_kick_quarters": min(a["groove"]["low_pattern"][i] for i in (0, 4, 8, 12)) > 2 * max(a["groove"]["low_pattern"][i] for i in (2, 6, 10, 14)),
            "groove_offbeat_hats": min(a["groove"]["high_pattern"][i] for i in (2, 6, 10, 14)) > 1.3 * max(a["groove"]["high_pattern"][i] for i in (1, 3, 5, 7, 9, 11, 13, 15)),
            "groove_recurrence_1bar>0.7": a["groove"]["recurrence"][0] > 0.7,
            "microtiming<6ms": abs(a["groove"]["microtiming_mean_ms"]) < 6.0,
            "bark_24": len(a["bars"]["bark_db"][0]) == 24,
        }
        ok = all(checks.values())
        fails += not ok
        print(("PASS" if ok else "FAIL"), args, f"bpm={g['bpm']} err={err_ms:.2f}ms key={a['key']['name']}",
              {k: v for k, v in checks.items() if not v})
print(f"{len(cases) - fails} passed, {fails} failed")
sys.exit(fails)
