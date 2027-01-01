"""Fetch every model once so the demo runs without internet: python -m ai_engine.download_models"""
from __future__ import annotations

from huggingface_hub import hf_hub_download

from .detector import MODEL_DIR
from .engine import WHISPER_MODEL
from .speaker import MODEL_FILE, MODEL_REPO

# Weights licence: CC BY-NC-SA 4.0 (non-commercial). See docs/SECURITY.md.
DETECTOR_REPO = "nii-yamagishilab/mms-300m-anti-deepfake"


def main() -> None:
    from faster_whisper.utils import download_model

    print(f"detector: {DETECTOR_REPO} (about 1.3 GB)")
    for name in ("config.json", "model.safetensors"):
        if not (MODEL_DIR / name).exists():
            hf_hub_download(DETECTOR_REPO, name, local_dir=MODEL_DIR)
    print(f"speaker match: {MODEL_REPO} (26 MB)")
    if not MODEL_FILE.exists():
        hf_hub_download(MODEL_REPO, MODEL_FILE.name, local_dir=MODEL_FILE.parent)
    print(f"speech to text: faster-whisper {WHISPER_MODEL}")
    download_model(WHISPER_MODEL)
    print("all models ready")


if __name__ == "__main__":
    main()
