# Experimental / research-only features

Everything under `experimental/` is **excluded from release builds**. Nothing in `host/`, `engine/` or
`apps/desktop/` may reference it; `tools/sbom.py` enforces this (release-exclusion guard).
Use only with audio you own or are authorised to process. See ADR-056.

## separation/ — Spleeter 4-stem source separation (ONNX Runtime)
    python3 -m venv .venv && .venv/bin/pip install -r separation/requirements.txt
    .venv/bin/python -I separation/separate.py fetch                  # pinned, SHA-256 verified
    .venv/bin/python -I separation/separate.py run track.wav out/ --authorised
    .venv/bin/python -I separation/test_separation.py ../engine/build/sm_fixture ~/.cache/submotif/models/spleeter-4stems-onnx /tmp/sep
Input: 44.1 kHz WAV (PCM 16/24/32 or float). Output: vocals/drums/bass/other float WAVs + manifest.json.
