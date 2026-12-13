#!/usr/bin/env python3
"""Research check: separation of a synthetic fixture (authorised: we generate it).

  test_separation.py SM_FIXTURE_BIN MODELS_DIR WORK_DIR

Checks the reconstruction invariant and that the stems are musically sensible on
known material: the kick-driven full fixture puts most energy in drums, the bass
stem is low-frequency, and the drum stem pulses on the quarter notes the fixture
writes its kick on. Synthetic signals test the pipeline, not separation quality
on real music (that remains unverified; see ADR-056).
"""
import json
import os
import subprocess
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import separate as S  # noqa: E402


def low_fraction(y, hz=300.0):
    p = np.abs(np.fft.rfft(y.mean(axis=1))) ** 2
    f = np.fft.rfftfreq(len(y), 1 / S.RATE)
    return float(p[f < hz].sum() / (p.sum() + 1e-30))


def main():
    fixture_bin, models, work = sys.argv[1:4]
    os.makedirs(work, exist_ok=True)
    src = os.path.join(work, "full.wav")
    subprocess.run([fixture_bin, src, "--bpm", "128", "--layout", "groove:16"], check=True,
                   stdout=subprocess.DEVNULL)
    out = os.path.join(work, "stems")
    subprocess.run([sys.executable, "-I", os.path.join(HERE, "separate.py"), "run", src, out,
                    "--authorised", "--models", models], check=True, stdout=subprocess.DEVNULL)
    man = json.load(open(os.path.join(out, "manifest.json")))
    fails = []

    def check(name, ok, detail):
        print(f"{'PASS' if ok else 'FAIL'} {name}: {detail}")
        if not ok:
            fails.append(name)

    check("reconstruction", man["reconstruction_db"] < -100, f"{man['reconstruction_db']} dB")
    share = {s: man["stems"][s]["energy_share"] for s in S.STEMS}
    check("drums dominant", max(share, key=share.get) == "drums", json.dumps({k: round(v, 3) for k, v in share.items()}))
    bass, _ = S.read_wav(os.path.join(out, "bass.wav"))
    drums, _ = S.read_wav(os.path.join(out, "drums.wav"))
    check("bass stem is low", low_fraction(bass) > 0.8, f"{low_fraction(bass):.1%} of power below 300 Hz")
    # drum stem envelope folded onto a 16-step grid (fixture starts on the downbeat)
    step = 60.0 / 128 / 4 * S.RATE
    env = np.abs(drums.mean(axis=1))
    steps = np.zeros(16)
    for k in range(int(len(env) / step) - 1):
        a = int(k * step)
        steps[k % 16] += env[a:a + int(step * 0.25)].mean()
    quarters, others = steps[0::4].mean(), np.delete(steps, [0, 4, 8, 12]).mean()
    check("drums on quarters", quarters > 1.5 * others, f"quarter/other onset energy {quarters / others:.2f}")
    print(f"processing {man['seconds_processing']} s for {man['seconds_audio']} s audio")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
