"""Synthetic speech detector: NII AntiDeepfake (wav2vec 2.0 + linear head).

Model: https://huggingface.co/nii-yamagishilab (weights CC BY-NC-SA 4.0,
non-commercial). The published weights use fairseq names; we rename them to the
`transformers` Wav2Vec2 layout so fairseq is not needed.
"""
from __future__ import annotations

import json
import os
import re
import threading
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
MODEL_DIR = Path(os.environ.get("VG_MODEL_DIR") or ROOT / "models" / "mms300")
CALIBRATION_FILE = ROOT / "models" / "calibration.json"
FAKE_INDEX = 0

_PREFIX = "m_ssl.model."
_UNUSED = ("quantizer.", "final_proj.", "project_q.")
_RENAMES = [
    (r"^feature_extractor\.conv_layers\.(\d+)\.0\.", r"feature_extractor.conv_layers.\1.conv."),
    (r"^feature_extractor\.conv_layers\.(\d+)\.2\.1\.", r"feature_extractor.conv_layers.\1.layer_norm."),
    (r"^post_extract_proj\.", "feature_projection.projection."),
    (r"^layer_norm\.", "feature_projection.layer_norm."),
    (r"^mask_emb$", "masked_spec_embed"),
    (r"^encoder\.pos_conv\.0\.", "encoder.pos_conv_embed.conv."),
    (r"\.self_attn_layer_norm\.", ".layer_norm."),
    (r"\.self_attn\.", ".attention."),
    (r"\.fc1\.", ".feed_forward.intermediate_dense."),
    (r"\.fc2\.", ".feed_forward.output_dense."),
]


def convert_key(name: str) -> str | None:
    """fairseq weight name -> transformers Wav2Vec2Model name (None = not needed)."""
    if not name.startswith(_PREFIX):
        return None
    name = name[len(_PREFIX):]
    if name.startswith(_UNUSED):
        return None
    for pattern, replacement in _RENAMES:
        name = re.sub(pattern, replacement, name)
    return name


class Detector:
    def __init__(self, model_dir: Path = MODEL_DIR, device: str | None = None) -> None:
        import torch
        from safetensors.torch import load_file
        from transformers import Wav2Vec2Config, Wav2Vec2Model

        self.torch = torch
        self.device = device or ("cuda" if torch.cuda.is_available() else "cpu")
        self.version = f"nii-antideepfake-{model_dir.name}"
        self._lock = threading.Lock()

        config = Wav2Vec2Config.from_json_file(model_dir / "config.json")
        config.layerdrop = 0.0
        backbone = Wav2Vec2Model(config)
        head = torch.nn.Linear(config.hidden_size, 2)

        source = load_file(model_dir / "model.safetensors")
        expected = set(backbone.state_dict())
        state = {}
        for name, value in source.items():
            target = convert_key(name)
            if target is None:
                continue
            if target not in expected:
                # newer torch stores weight norm as parametrizations
                target = target.replace("conv.weight_g", "conv.parametrizations.weight.original0")
                target = target.replace("conv.weight_v", "conv.parametrizations.weight.original1")
            state[target] = value
        backbone.load_state_dict(state, strict=True)  # fail loudly on any mismatch
        head.load_state_dict({"weight": source["proj_fc.weight"], "bias": source["proj_fc.bias"]})

        self.backbone = backbone.eval().to(self.device)
        self.head = head.eval().to(self.device)
        self.calibration = (1.0, 0.0)
        if CALIBRATION_FILE.exists():
            saved = json.loads(CALIBRATION_FILE.read_text())
            self.calibration = (saved["a"], saved["b"])

    def margin(self, audio: np.ndarray) -> float:
        """log-odds of synthetic speech before calibration."""
        torch = self.torch
        x = torch.from_numpy(np.ascontiguousarray(audio, dtype=np.float32)).to(self.device)
        x = (x - x.mean()) / torch.sqrt(x.var(unbiased=False) + 1e-7)
        with self._lock, torch.inference_mode():
            with torch.autocast(self.device, dtype=torch.float16, enabled=self.device == "cuda"):
                hidden = self.backbone(x.unsqueeze(0)).last_hidden_state
                logits = self.head(hidden.mean(dim=1))
        logits = logits.float()[0]
        return float(logits[FAKE_INDEX] - logits[1 - FAKE_INDEX])

    def score(self, audio: np.ndarray) -> float:
        """0 = sounds human, 1 = sounds synthetic."""
        a, b = self.calibration
        return float(1.0 / (1.0 + np.exp(-np.clip(a * self.margin(audio) + b, -30, 30))))
