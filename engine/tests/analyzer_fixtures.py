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
PCS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
def chroma_shares(a, t, root, minor):
    """(tonic triad share, diatonic share) of the groove sections' pitch-class mass. The fixtures play the tonic triad as a pad
    and a bass line over the scale, so chance level is 3/12 and 7/12; measured 0.58-0.87 and 0.74-0.92 on the five cases."""
    rows = [a["bars"]["chroma"][b] for sec in t["sections"] if sec["kind"] == "groove" for b in range(sec["start_bar"], sec["start_bar"] + sec["bars"]) if b < len(a["bars"]["chroma"])]
    mass = [sum(r[k] for r in rows) for k in range(12)]
    r0 = PCS.index(root)
    triad = (r0, (r0 + (3 if minor else 4)) % 12, (r0 + 7) % 12)
    scale = [(r0 + x) % 12 for x in ([0, 2, 3, 5, 7, 8, 10] if minor else [0, 2, 4, 5, 7, 9, 11])]
    tot = max(sum(mass), 1e-9)
    return sum(mass[k] for k in triad) / tot, sum(mass[k] for k in scale) / tot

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
            # per-bar chroma (analyser 0.3): one 12-class row and one tonal share per bar; where a bar has pitched material its row
            # sums to ~1, and over the groove sections the tonic triad and the scale hold clearly more pitch-class mass than chance
            "chroma_rows": len(a["bars"]["chroma"]) == len(a["bars"]["start_frame"]) == len(a["bars"]["tonal_share"]) and all(len(r) == 12 for r in a["bars"]["chroma"]),
            "chroma_sum": all(abs(sum(r) - 1.0) < 0.05 for r, w in zip(a["bars"]["chroma"], a["bars"]["tonal_share"]) if w > 0.5),
            "chroma_tonic_triad>0.5": chroma_shares(a, t, root, "--minor 0" not in args)[0] > 0.5,
            "chroma_diatonic>0.7": chroma_shares(a, t, root, "--minor 0" not in args)[1] > 0.7,
            # lead/vocal-like activity (analyser 0.4): one 16-bit mask per bar; these fixtures have bass, pads and drums only,
            # so no slot may be set (a false 'vocal' would veto a transition for nothing)
            "lead_mask_len": len(a["bars"]["lead_mask"]) == len(a["bars"]["start_frame"]),
            "lead_none": not any(a["bars"]["lead_mask"]),
        }
        ok = all(checks.values())
        fails += not ok
        print(("PASS" if ok else "FAIL"), args, f"bpm={g['bpm']} err={err_ms:.2f}ms key={a['key']['name']}",
              {k: v for k, v in checks.items() if not v})
# melodic lines (sm_fixture --lead): each voiced/lead bar has notes for 2.5 of its 4 beats = 10 of 16 slots. Measured here over twelve
# roots: voice recall 0.82-1.01, synth 0.86-1.01, no slot set outside the lines (also in perc, breakdown, 48 kHz fixtures); the
# chord pad (three sustained saw notes) is the negative control: a polyphonic pad must not read as a lead
lead_cases = [("voice", True), ("synth", True), ("chords", False)]
with tempfile.TemporaryDirectory() as d:
    for kind, expect in lead_cases:
        wav = os.path.join(d, "l.wav")
        subprocess.run([fx, wav, "--bpm", "126", "--root", "9", "--minor", "1", "--seed", "3", "--layout", "intro:16,groove:48,outro:16", "--lead", f"{kind}:24-32,48-56"], check=True)
        a = json.loads(subprocess.run([an, wav], check=True, capture_output=True).stdout)
        m = [bin(x).count("1") for x in a["bars"]["lead_mask"]]
        inside = [m[b] for lo, hi in ((24, 32), (48, 56)) for b in range(lo, hi)]
        outside = [x for b, x in enumerate(m) if not (24 <= b < 32 or 48 <= b < 56)]
        recall = sum(inside) / (10.0 * len(inside))
        checks = {"recall>0.7": recall > 0.7, "silent_outside": max(outside) == 0} if expect else {"chords_not_a_lead": max(m) == 0}
        ok = all(checks.values())
        fails += not ok
        cases.append(kind)
        print(("PASS" if ok else "FAIL"), f"lead:{kind}", f"recall={recall:.2f} max_slots_outside={max(outside)}", {k: v for k, v in checks.items() if not v})
print(f"{len(cases) - fails} passed, {fails} failed")
sys.exit(fails)
