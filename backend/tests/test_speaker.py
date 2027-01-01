"""The speaker model: tells people apart, and never reuses another model's threshold."""
import csv
import json
from pathlib import Path

import numpy as np
import pytest

from ai_engine.audio import SR, decode_audio

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = ROOT / "datasets" / "manifest.csv"


def test_a_threshold_saved_for_another_model_is_ignored(tmp_path):
    from ai_engine.speaker import DEFAULT_THRESHOLD, MODEL_NAME, load_threshold

    saved = tmp_path / "speaker_calibration.json"
    saved.write_text(json.dumps({"threshold": 0.876}))
    assert load_threshold(saved) == DEFAULT_THRESHOLD
    saved.write_text(json.dumps({"threshold": 0.41, "model": MODEL_NAME}))
    assert load_threshold(saved) == 0.41


def _voice(speaker: str) -> np.ndarray:
    rows = [r for r in csv.DictReader(MANIFEST.open(encoding="utf-8"))
            if r["Source"] == "in_the_wild" and r["Label"] == "real" and r["Speaker ID"] == speaker]
    audio = np.concatenate([decode_audio((ROOT / r["path"]).read_bytes()) for r in rows])
    assert len(audio) > 16 * SR
    return audio


@pytest.mark.model
def test_speaker_model_tells_two_people_apart():
    from ai_engine.speaker import MODEL_FILE, SpeakerModel

    if not MODEL_FILE.exists() or not (ROOT / "datasets" / "raw" / "in_the_wild").exists():
        pytest.skip("speaker model or samples not downloaded")
    model = SpeakerModel()
    obama = _voice("Barack Obama")
    reference = model.embed(obama[: 10 * SR])
    same = float(reference @ model.embed(obama[10 * SR : 16 * SR]))
    other = float(reference @ model.embed(_voice("Bill Clinton")[: 6 * SR]))
    assert same - other > 0.3, (same, other)
