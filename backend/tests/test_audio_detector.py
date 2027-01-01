"""Audio decoding, speech gate, weight conversion and the real detector."""
import io
import wave
from pathlib import Path

import numpy as np
import pytest

from ai_engine.audio import SR, AudioError, assess_quality, decode_audio
from ai_engine.detector import MODEL_DIR, convert_key

SAMPLES = Path(__file__).resolve().parents[2] / "datasets" / "raw" / "smoke"


def wav_bytes(signal: np.ndarray, rate: int = SR) -> bytes:
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(rate)
        out.writeframes((np.clip(signal, -1, 1) * 32767).astype(np.int16).tobytes())
    return buffer.getvalue()


def test_decode_resamples_to_16k():
    tone = 0.3 * np.sin(2 * np.pi * 440 * np.arange(8000) / 8000)
    audio = decode_audio(wav_bytes(tone, rate=8000))
    assert audio.dtype == np.float32
    assert abs(len(audio) - SR) < 200


def test_decode_rejects_a_text_file_renamed_to_wav():
    with pytest.raises(AudioError):
        decode_audio(b"this is not audio at all" * 100)


def test_silence_is_gated_out():
    assert assess_quality(np.zeros(SR * 4, dtype=np.float32)).quality == "silent"


def test_non_speech_noise_is_insufficient():
    noise = np.random.default_rng(0).normal(0, 0.05, SR * 4).astype(np.float32)
    assert assess_quality(noise).quality == "insufficient_evidence"


@pytest.mark.parametrize(
    "fairseq, expected",
    [
        ("m_ssl.model.feature_extractor.conv_layers.3.0.weight", "feature_extractor.conv_layers.3.conv.weight"),
        ("m_ssl.model.feature_extractor.conv_layers.3.2.1.bias", "feature_extractor.conv_layers.3.layer_norm.bias"),
        ("m_ssl.model.encoder.layers.5.self_attn.k_proj.weight", "encoder.layers.5.attention.k_proj.weight"),
        ("m_ssl.model.encoder.layers.5.self_attn_layer_norm.bias", "encoder.layers.5.layer_norm.bias"),
        ("m_ssl.model.encoder.layers.5.fc1.weight", "encoder.layers.5.feed_forward.intermediate_dense.weight"),
        ("m_ssl.model.post_extract_proj.weight", "feature_projection.projection.weight"),
        ("m_ssl.model.mask_emb", "masked_spec_embed"),
        ("m_ssl.model.quantizer.vars", None),
    ],
)
def test_convert_key(fairseq, expected):
    assert convert_key(fairseq) == expected


needs_model = pytest.mark.skipif(
    not (MODEL_DIR / "model.safetensors").exists() or not SAMPLES.exists(),
    reason="model weights or smoke samples not downloaded",
)


@pytest.fixture(scope="module")
def detector():
    from ai_engine.detector import Detector

    return Detector()


def _scores(detector, pattern):
    files = sorted(SAMPLES.glob(pattern))
    assert files, f"no samples match {pattern}"
    return [detector.score(decode_audio(f.read_bytes())) for f in files]


@needs_model
@pytest.mark.model
def test_detector_separates_human_from_tts(detector):
    """Guards the weight conversion: a mis-mapped model scores near chance."""
    real = _scores(detector, "real_*")
    fake = _scores(detector, "fake_*")
    assert np.median(real) < 0.3, real
    assert np.median(fake) > 0.7, fake


@pytest.mark.skipif(not SAMPLES.exists(), reason="smoke samples not downloaded")
def test_quiet_recording_of_speech_is_still_assessed():
    """A low-gain microphone is not silence: real recordings peak as low as 0.006."""
    speech = decode_audio(sorted(SAMPLES.glob("real_*"))[0].read_bytes())[: SR * 6]
    quiet = speech * (0.006 / np.abs(speech).max())
    assert assess_quality(quiet).quality not in ("silent", "insufficient_evidence")


def test_amplifying_a_faint_noise_floor_does_not_turn_it_into_speech():
    noise = np.random.default_rng(0).normal(0, 0.0008, SR * 4).astype(np.float32)
    assert assess_quality(noise).quality in ("silent", "insufficient_evidence")
