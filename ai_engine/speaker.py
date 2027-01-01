"""Speaker match: WeSpeaker ResNet34-LM (VoxCeleb, CC BY 4.0) running on the CPU."""
from __future__ import annotations

import json
import os
from pathlib import Path

import numpy as np

from .audio import SR
from .detector import ROOT

MODEL_NAME = "wespeaker-voxceleb-resnet34-LM"
MODEL_REPO = "Wespeaker/wespeaker-voxceleb-resnet34-LM"
MODEL_FILE = Path(os.environ.get("VG_SPEAKER_MODEL")
                  or ROOT / "models" / "wespeaker" / "voxceleb_resnet34_LM.onnx")
CALIBRATION_FILE = ROOT / "models" / "speaker_calibration.json"
# cosine at the equal-error point on the dev speakers; eval.run_eval measures it again
DEFAULT_THRESHOLD = 0.35


def load_threshold(path: Path = CALIBRATION_FILE) -> float:
    """A threshold only means something for the model it was measured on."""
    if path.exists():
        saved = json.loads(path.read_text())
        if saved.get("model") == MODEL_NAME:
            return saved["threshold"]
    return DEFAULT_THRESHOLD


class SpeakerModel:
    def __init__(self, path: Path = MODEL_FILE) -> None:
        import onnxruntime

        self.session = onnxruntime.InferenceSession(str(path), providers=["CPUExecutionProvider"])

    def embed(self, audio: np.ndarray) -> np.ndarray:
        """Unit-length voice vector from up to 20 s of 16 kHz audio."""
        import kaldi_native_fbank as knf

        options = knf.FbankOptions()
        options.frame_opts.samp_freq = SR
        options.frame_opts.dither = 0.0
        options.frame_opts.window_type = "hamming"
        options.mel_opts.num_bins = 80
        fbank = knf.OnlineFbank(options)
        fbank.accept_waveform(SR, (audio[: SR * 20] * 32768.0).tolist())
        fbank.input_finished()
        features = np.stack([fbank.get_frame(i) for i in range(fbank.num_frames_ready)]).astype(np.float32)
        features -= features.mean(axis=0)
        vector = self.session.run(["embs"], {"feats": features[None]})[0][0]
        return vector / (np.linalg.norm(vector) + 1e-9)
