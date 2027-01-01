"""Audio decoding (in memory) and the speech/quality gate."""
from __future__ import annotations

import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path

import numpy as np

SR = 16_000
MAX_SECONDS = 300
# below -54 dBFS peak there is nothing to work with
SILENT_PEAK, MAX_GAIN = 0.002, 100.0


class AudioError(ValueError):
    """The upload is not audio we can decode. The message is safe to show."""


def sniff(data: bytes) -> str | None:
    """Identify the container from its magic bytes, never from the file name."""
    if data[:4] == b"RIFF" and data[8:12] == b"WAVE":
        return "wav"
    if data[:4] == b"OggS":
        return "ogg"
    if data[:4] == b"\x1aE\xdf\xa3":
        return "webm"
    if data[4:8] == b"ftyp":
        return "mp4"
    if data[:4] == b"fLaC":
        return "flac"
    if data[:3] == b"ID3" or (len(data) > 1 and data[0] == 0xFF and data[1] & 0xE0 == 0xE0):
        return "mp3"
    return None


def _ffmpeg(source: str, data: bytes | None) -> subprocess.CompletedProcess:
    binary = shutil.which("ffmpeg")
    if not binary:
        raise RuntimeError("ffmpeg is not installed or not on PATH")
    command = [binary, "-v", "error", "-nostdin" if data is None else "-hide_banner", "-i", source,
               "-t", str(MAX_SECONDS), "-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "pipe:1"]
    return subprocess.run(command, input=data, capture_output=True, timeout=120)


def decode_audio(data: bytes) -> np.ndarray:
    """Return mono float32 at 16 kHz. Audio stays in memory where ffmpeg allows it."""
    kind = sniff(data)
    if kind is None:
        raise AudioError("Unsupported or unrecognised audio format")

    done = _ffmpeg("pipe:0", data)
    if kind == "mp4" and (done.returncode != 0 or not done.stdout):
        # MP4 can keep its index at the end, which needs a seekable file.
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "upload.m4a"
            path.write_bytes(data)
            done = _ffmpeg(str(path), None)

    if done.returncode != 0 or len(done.stdout) < 4:
        raise AudioError("The file could not be decoded as audio")
    return np.frombuffer(done.stdout[: len(done.stdout) // 4 * 4], dtype=np.float32).copy()


@dataclass
class Quality:
    quality: str  # usable | low_speech | noisy | silent | insufficient_evidence
    speech_seconds: float
    note: str


def assess_quality(audio: np.ndarray) -> Quality:
    """Decide whether there is enough real speech to score at all."""
    from faster_whisper.vad import VadOptions, get_speech_timestamps

    peak = float(np.max(np.abs(audio))) if len(audio) else 0.0
    if peak < SILENT_PEAK:
        return Quality("silent", 0.0, "No audible signal")

    # low-gain microphones are common, so judge speech at a normal level
    levelled = audio * min(MAX_GAIN, 0.5 / peak) if peak < 0.5 else audio
    spans = get_speech_timestamps(levelled, VadOptions(min_silence_duration_ms=200, speech_pad_ms=60))
    speech = sum(s["end"] - s["start"] for s in spans) / SR
    if speech < 1.0:
        return Quality("insufficient_evidence", speech, "Too little speech to judge")
    if float(np.mean(np.abs(audio) > 0.99)) > 0.01:
        return Quality("noisy", speech, "Signal is clipping")

    mask = np.zeros(len(audio), dtype=bool)
    for span in spans:
        mask[span["start"] : span["end"]] = True
    silence = audio[~mask]
    if len(silence) > 0.4 * SR:
        noise = float(np.mean(silence**2)) + 1e-10
        snr = 10 * np.log10(float(np.mean(audio[mask] ** 2)) / noise)
        if snr < 10:
            return Quality("noisy", speech, f"Low signal to noise ratio ({snr:.0f} dB)")

    if speech < 2.0:
        return Quality("low_speech", speech, "Limited speech activity")
    return Quality("usable", speech, "Clear speech")
