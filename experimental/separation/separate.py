#!/usr/bin/env python3
"""SUBMOTIF research-only source separation (Spleeter 4-stem, ONNX Runtime).

RESEARCH / EXPERIMENTAL. Not part of any release build: nothing here is linked
into the desktop app or host library (see ADR-056). Use only with audio you own
or are authorised to process. Provider-streamed audio must never be fed here.

  separate.py fetch [--models DIR]                 download + verify pinned models
  separate.py run IN.wav OUT_DIR --authorised [--models DIR]

The separator is Spleeter's soft ratio mask over four independently estimated
magnitude spectrograms, applied to the original complex STFT. Because the masks
sum to one, the stems reconstruct the mix; that invariant is checked on every
run and recorded in the manifest (``reconstruction_db``).
"""
import argparse
import hashlib
import json
import os
import struct
import sys
import time
import urllib.request

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SPEC = json.load(open(os.path.join(HERE, "models.json")))
STEMS = ("vocals", "drums", "bass", "other")
RATE, N_FFT, HOP, T, F = 44100, 4096, 1024, 512, 1024
BINS = N_FFT // 2 + 1
PAD = N_FFT - HOP
WINDOW = np.hanning(N_FFT + 1)[:-1]  # periodic Hann (training-time contract)
SPLITS_PER_BATCH = 4                  # bounds peak memory for long tracks


def default_models_dir():
    base = os.environ.get("XDG_CACHE_HOME") or os.path.join(os.path.expanduser("~"), ".cache")
    return os.path.join(base, "submotif", "models", SPEC["name"])


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def fetch(models):
    os.makedirs(models, exist_ok=True)
    for stem, meta in SPEC["files"].items():
        dest = os.path.join(models, meta["file"])
        if os.path.exists(dest) and sha256_file(dest) == meta["sha256"]:
            print(f"{stem}: present")
            continue
        url = f"{SPEC['repository']}/resolve/{SPEC['revision']}/{meta['file']}"
        part = dest + ".part"
        print(f"{stem}: downloading {url}")
        urllib.request.urlretrieve(url, part)
        if sha256_file(part) != meta["sha256"]:
            os.remove(part)
            sys.exit(f"{stem}: sha256 mismatch, refusing model")
        os.replace(part, dest)
    print("models verified")


def verify_models(models):
    for stem, meta in SPEC["files"].items():
        p = os.path.join(models, meta["file"])
        if not os.path.exists(p):
            sys.exit(f"missing model {p}; run: separate.py fetch")
        if os.path.getsize(p) != meta["size"] or sha256_file(p) != meta["sha256"]:
            sys.exit(f"model {p} does not match the pinned hash")


# ---- WAV I/O (PCM 16/24/32 and IEEE float32/64, validated) -------------------
def read_wav(path):
    with open(path, "rb") as f:
        data = f.read()
    if len(data) < 12 or data[:4] != b"RIFF" or data[8:12] != b"WAVE":
        sys.exit("not a RIFF/WAVE file")
    pos, fmt, pcm = 12, None, None
    while pos + 8 <= len(data):
        cid, size = data[pos:pos + 4], struct.unpack("<I", data[pos + 4:pos + 8])[0]
        body = data[pos + 8:pos + 8 + size]
        if cid == b"fmt ":
            if len(body) < 16:
                sys.exit("bad fmt chunk")
            tag, ch, rate, _, _, bits = struct.unpack("<HHIIHH", body[:16])
            if tag == 0xFFFE and len(body) >= 26:
                tag = struct.unpack("<H", body[24:26])[0]
            fmt = (tag, ch, rate, bits)
        elif cid == b"data":
            pcm = body
        pos += 8 + size + (size & 1)
    if fmt is None or pcm is None:
        sys.exit("missing fmt or data chunk")
    tag, ch, rate, bits = fmt
    if ch not in (1, 2):
        sys.exit(f"unsupported channel count {ch}")
    if tag == 1 and bits == 16:
        x = np.frombuffer(pcm[: len(pcm) // 2 * 2], "<i2").astype(np.float64) / 32768.0
    elif tag == 1 and bits == 24:
        b = np.frombuffer(pcm[: len(pcm) // 3 * 3], np.uint8).reshape(-1, 3).astype(np.int32)
        v = b[:, 0] | (b[:, 1] << 8) | (b[:, 2] << 16)
        x = np.where(v >= 1 << 23, v - (1 << 24), v).astype(np.float64) / float(1 << 23)
    elif tag == 1 and bits == 32:
        x = np.frombuffer(pcm[: len(pcm) // 4 * 4], "<i4").astype(np.float64) / float(1 << 31)
    elif tag == 3 and bits in (32, 64):
        x = np.frombuffer(pcm[: len(pcm) // (bits // 8) * (bits // 8)], "<f4" if bits == 32 else "<f8").astype(np.float64)
    else:
        sys.exit(f"unsupported WAV encoding tag={tag} bits={bits}")
    x = x[: len(x) // ch * ch].reshape(-1, ch)
    if ch == 1:
        x = np.repeat(x, 2, axis=1)
    if not np.all(np.isfinite(x)):
        sys.exit("non-finite samples")
    return x, rate


def write_wav_f32(path, x):
    pcm = np.ascontiguousarray(x, dtype="<f4").tobytes()
    head = b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVE"
    head += b"fmt " + struct.pack("<IHHIIHH", 16, 3, 2, RATE, RATE * 8, 8, 32)
    head += b"data" + struct.pack("<I", len(pcm))
    with open(path + ".part", "wb") as f:
        f.write(head + pcm)
    os.replace(path + ".part", path)


# ---- STFT contract -----------------------------------------------------------
def stft(x):
    n = int(np.ceil((PAD + len(x)) / HOP))
    p = np.zeros((n - 1) * HOP + N_FFT)
    p[PAD:PAD + len(x)] = x
    idx = np.arange(N_FFT)[None, :] + HOP * np.arange(n)[:, None]
    return np.fft.rfft(p[idx] * WINDOW, axis=-1)


def istft(spec, length):
    frames = np.fft.irfft(spec, n=N_FFT, axis=-1) * WINDOW
    total = (len(spec) - 1) * HOP + N_FFT
    out, wsum = np.zeros(total), np.zeros(total)
    w2 = WINDOW ** 2
    for i in range(len(spec)):
        at = i * HOP
        out[at:at + N_FFT] += frames[i]
        wsum[at:at + N_FFT] += w2
    out = np.divide(out, wsum, out=np.zeros_like(out), where=wsum > 1e-8)
    return out[PAD:PAD + length]


def run(src, out_dir, models):
    import onnxruntime as ort  # research dependency, imported only here

    verify_models(models)
    wave, rate = read_wav(src)
    if rate != RATE:
        sys.exit(f"sample rate {rate} unsupported: the model contract is 44.1 kHz (resample first)")
    n = len(wave)
    if n < RATE:
        sys.exit("input shorter than one second")
    t0 = time.time()
    spec = np.stack([stft(wave[:, c]) for c in range(2)])  # [2, frames, BINS]
    frames = spec.shape[1]
    splits = int(np.ceil(frames / T))
    mag = np.zeros((2, splits * T, F), dtype=np.float32)
    mag[:, :frames] = np.abs(spec[:, :, :F])
    net_in = mag.reshape(2, splits, T, F)

    opts = ort.SessionOptions()
    opts.log_severity_level = 3
    est = {}
    for s in STEMS:
        sess = ort.InferenceSession(os.path.join(models, SPEC["files"][s]["file"]), opts,
                                    providers=["CPUExecutionProvider"])
        name_in, name_out = sess.get_inputs()[0].name, sess.get_outputs()[0].name
        parts = [sess.run([name_out], {name_in: net_in[:, a:a + SPLITS_PER_BATCH]})[0]
                 for a in range(0, splits, SPLITS_PER_BATCH)]
        est[s] = np.concatenate(parts, axis=1).reshape(2, -1, F)[:, :frames].astype(np.float64)
        if not np.all(np.isfinite(est[s])):
            sys.exit(f"{s}: model produced non-finite output; refusing to write stems")
    infer_s = time.time() - t0

    denom = sum(e ** 2 for e in est.values()) + 1e-10
    stems, total = {}, np.zeros_like(wave)
    for s, e in est.items():
        mask = (e ** 2 + 1e-10 / len(est)) / denom
        tail = np.repeat(mask.mean(axis=-1, keepdims=True), BINS - F, axis=-1)  # "average" band extension
        full = np.concatenate([mask, tail], axis=-1)
        y = np.stack([istft(spec[c] * full[c], n) for c in range(2)], axis=-1)
        stems[s] = y
        total += y

    mix_energy = float(np.mean(wave ** 2)) + 1e-30
    recon_db = 10 * np.log10(float(np.mean((total - wave) ** 2)) / mix_energy + 1e-30)
    os.makedirs(out_dir, exist_ok=True)
    report = {}
    sec = RATE
    for s, y in stems.items():
        write_wav_f32(os.path.join(out_dir, f"{s}.wav"), y)
        rms = [float(np.sqrt(np.mean(y[i:i + sec] ** 2))) for i in range(0, n - sec + 1, sec)]
        report[s] = {"file": f"{s}.wav", "energy_share": float(np.mean(y ** 2)) / mix_energy,
                     "rms_per_second": [round(v, 6) for v in rms]}
    manifest = {
        "research_only": True,
        "authorised_audio_acknowledged": True,
        "source": {"path": os.path.basename(src), "sha256": sha256_file(src), "frames": n, "rate": RATE},
        "model": {"name": SPEC["name"], "revision": SPEC["revision"],
                  "sha256": {s: SPEC["files"][s]["sha256"] for s in STEMS}},
        "reconstruction_db": round(recon_db, 2),
        "seconds_audio": round(n / RATE, 3),
        "seconds_processing": round(time.time() - t0, 3),
        "seconds_inference_stft": round(infer_s, 3),
        "stems": report,
    }
    with open(os.path.join(out_dir, "manifest.json"), "w") as f:
        json.dump(manifest, f, indent=1)
    print(json.dumps({k: v for k, v in manifest.items() if k != "stems"}, indent=1))
    print(json.dumps({s: round(r["energy_share"], 4) for s, r in report.items()}))
    if not np.isfinite(recon_db) or recon_db > -60:
        sys.exit(f"reconstruction invariant failed: {recon_db:.1f} dB")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch")
    f.add_argument("--models", default=default_models_dir())
    r = sub.add_parser("run")
    r.add_argument("input")
    r.add_argument("out_dir")
    r.add_argument("--models", default=default_models_dir())
    r.add_argument("--authorised", action="store_true",
                   help="confirm you own or are authorised to process this audio")
    a = ap.parse_args()
    if a.cmd == "fetch":
        fetch(a.models)
    else:
        if not a.authorised:
            sys.exit("refusing: pass --authorised to confirm you own or may process this audio")
        run(a.input, a.out_dir, a.models)


if __name__ == "__main__":
    main()
