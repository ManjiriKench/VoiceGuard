"""Reproducible evaluation: python -m eval.run_eval

1. fits score calibration on the dev split only,
2. scores the frozen test split through the same code the product uses,
3. degrades the test audio (codec, telephone, noise, short) and scores again,
4. calibrates and tests speaker matching, and times inference,
and writes eval/metrics.json (served by GET /api/metrics) and eval/RESULTS.md.
"""
from __future__ import annotations

import csv
import json
import shutil
import subprocess
import time
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "datasets" / "manifest.csv"
OUT_JSON = ROOT / "eval" / "metrics.json"
OUT_MD = ROOT / "eval" / "RESULTS.md"
SR = 16_000
# lowest score that sends a call with no payment context to VERIFY (index 35 = 0.479 * 72)
THRESHOLD = 0.48


# Listed in the detector's training data (model card), so results on it are not a generalisation test.
SEEN_IN_TRAINING = {"fleurs"}


def unseen(rows: list[dict]) -> list[dict]:
    return [r for r in rows if r["Source"] not in SEEN_IN_TRAINING]


# ---- metrics ----------------------------------------------------------------

def equal_error_rate(labels: np.ndarray, scores: np.ndarray) -> float:
    order = np.argsort(-scores, kind="stable")
    labels, scores = labels[order], scores[order]
    positives, negatives = labels.sum(), len(labels) - labels.sum()
    # cut only between different scores so tied samples move together
    cuts = np.r_[0, np.flatnonzero(np.diff(scores)) + 1, len(scores)]
    fp = np.r_[0, np.cumsum(1 - labels)][cuts] / negatives
    fn = 1 - np.r_[0, np.cumsum(labels)][cuts] / positives
    gap = fp - fn
    i = int(np.argmax(gap >= 0))
    if i == 0:
        return float((fp[0] + fn[0]) / 2)
    weight = -gap[i - 1] / (gap[i] - gap[i - 1])
    return float(fp[i - 1] + weight * (fp[i] - fp[i - 1]))


def metrics(labels: np.ndarray, scores: np.ndarray, threshold: float) -> dict:
    """labels: 1 = synthetic. Values that need a missing class are None."""
    predicted = scores >= threshold
    tp = int(np.sum(predicted & (labels == 1)))
    fp = int(np.sum(predicted & (labels == 0)))
    fn = int(np.sum(~predicted & (labels == 1)))
    tn = int(np.sum(~predicted & (labels == 0)))
    both = (tp + fn) > 0 and (fp + tn) > 0

    def ratio(a, b):
        return round(a / b, 4) if b else None

    return {"n": len(labels), "n_fake": tp + fn, "n_real": fp + tn,
            "accuracy": ratio(tp + tn, len(labels)), "precision": ratio(tp, tp + fp) if both else None,
            "recall": ratio(tp, tp + fn), "fpr": ratio(fp, fp + tn), "fnr": ratio(fn, tp + fn),
            "eer": round(equal_error_rate(labels, scores), 4) if both else None}


def interval(labels, scores, key, rounds=500) -> list | None:
    """95 % bootstrap confidence interval."""
    rng = np.random.default_rng(0)
    values = []
    for _ in range(rounds):
        pick = rng.integers(0, len(labels), len(labels))
        value = metrics(labels[pick], scores[pick], THRESHOLD)[key]
        if value is not None:
            values.append(value)
    return [round(float(np.percentile(values, p)), 4) for p in (2.5, 97.5)] if values else None


def fit_calibration(margins: np.ndarray, labels: np.ndarray, ridge: float = 0.01) -> tuple[float, float]:
    """Platt scaling p = sigmoid(a*margin + b), class-balanced, held near a=1, b=0."""
    x = np.stack([margins, np.ones_like(margins)], axis=1)
    prior = np.array([1.0, 0.0])
    weight = np.where(labels == 1, 0.5 / max(labels.sum(), 1), 0.5 / max((1 - labels).sum(), 1))

    def loss(params):
        z = x @ params
        return float(np.sum(weight * (np.logaddexp(0, z) - labels * z)) + ridge * np.sum((params - prior) ** 2))

    params = prior.copy()
    for _ in range(100):
        z = np.clip(x @ params, -30, 30)
        p = 1 / (1 + np.exp(-z))
        gradient = x.T @ (weight * (p - labels)) + 2 * ridge * (params - prior)
        hessian = (x * (weight * p * (1 - p))[:, None]).T @ x + 2 * ridge * np.eye(2)
        step = np.linalg.solve(hessian, gradient)
        scale = 1.0
        while loss(params - scale * step) > loss(params) and scale > 1e-6:
            scale /= 2
        params = params - scale * step
        if np.abs(scale * step).max() < 1e-7:
            break
    return float(params[0]), float(params[1])


# ---- degradations -------------------------------------------------------------

def _pipe(audio: np.ndarray, encode: list[str], container: str) -> np.ndarray:
    ffmpeg = shutil.which("ffmpeg")
    raw = ["-f", "f32le", "-ar", str(SR), "-ac", "1"]
    packed = subprocess.run([ffmpeg, "-v", "error", *raw, "-i", "pipe:0", *encode, "-f", container, "pipe:1"],
                            input=audio.tobytes(), capture_output=True, check=True).stdout
    back = subprocess.run([ffmpeg, "-v", "error", "-i", "pipe:0", *raw, "pipe:1"],
                          input=packed, capture_output=True, check=True).stdout
    return np.frombuffer(back, dtype=np.float32).copy()


def degrade(audio: np.ndarray, condition: str, seed: int) -> np.ndarray:
    if condition == "opus_16k":
        return _pipe(audio, ["-c:a", "libopus", "-b:a", "16k"], "ogg")
    if condition == "telephone_g711":
        return _pipe(audio, ["-ar", "8000", "-c:a", "pcm_mulaw"], "wav")
    if condition == "noise_10db":
        noise = np.random.default_rng(seed).normal(0, 1, len(audio)).astype(np.float32)
        noise *= np.sqrt(np.mean(audio**2) / 10 ** (10 / 10))
        return np.clip(audio + noise, -1, 1).astype(np.float32)
    if condition == "short_1.5s":
        start = max(0, (len(audio) - int(1.5 * SR)) // 2)
        return audio[start : start + int(1.5 * SR)]
    return audio


CONDITIONS = ["clean", "opus_16k", "telephone_g711", "noise_10db", "short_1.5s"]


# ---- run --------------------------------------------------------------------

def calibrate(engine, rows) -> tuple[float, float]:
    from ai_engine.audio import decode_audio
    from ai_engine.detector import CALIBRATION_FILE

    margins, labels = [], []
    for row in rows:
        audio = decode_audio((ROOT / row["path"]).read_bytes())[: 5 * SR]
        if engine.quality(audio).quality in ("silent", "insufficient_evidence"):
            continue
        margins.append(engine.detector.margin(audio))
        labels.append(row["Label"] == "fake")
    a, b = fit_calibration(np.array(margins), np.array(labels, dtype=float))
    CALIBRATION_FILE.write_text(json.dumps({"a": a, "b": b, "dev_samples": len(labels)}))
    engine.detector.calibration = (a, b)
    return a, b


def score_test(engine, rows) -> list[dict]:
    from ai_engine.audio import decode_audio
    from backend.app.analysis import score_clip

    out = []
    for index, row in enumerate(rows):
        audio = decode_audio((ROOT / row["path"]).read_bytes())[: 15 * SR]
        for condition in CONDITIONS:
            _, _, score = score_clip(engine, degrade(audio, condition, index))
            out.append({**row, "Condition": condition, "score": score})
        if index % 100 == 0:
            print(f"  scored {index}/{len(rows)}", flush=True)
    return out


def summarise(results: list[dict]) -> dict:
    scored = [r for r in results if r["score"] is not None]
    if not scored:
        return {"n": 0, "not_scored": len(results)}
    labels = np.array([r["Label"] == "fake" for r in scored], dtype=int)
    scores = np.array([r["score"] for r in scored])
    return {**metrics(labels, scores, THRESHOLD), "not_scored": len(results) - len(scored)}


ENROL_SECONDS, PROBE_SECONDS = 10, 4


def _joined(clips: list, seconds: float) -> list:
    """Glue consecutive clips of one speaker into pieces at least `seconds` long."""
    pieces, buffer = [], []
    for clip in clips:
        buffer.append(clip)
        if sum(map(len, buffer)) >= seconds * SR:
            pieces.append(np.concatenate(buffer))
            buffer = []
    return pieces


def speaker_eval(engine, rows) -> dict | None:
    """Same shape as the product: enrol about 10 s, compare 4 s or more.

    Threshold chosen on dev speakers, error reported on unseen test speakers.
    """
    from ai_engine.audio import decode_audio
    from ai_engine.speaker import CALIBRATION_FILE, MODEL_NAME

    def trials(split):
        by_speaker: dict[str, list] = {}
        for row in rows:
            if row["Source"] == "in_the_wild" and row["Label"] == "real" and row["Split"] == split:
                by_speaker.setdefault(row["Speaker ID"], []).append(decode_audio((ROOT / row["path"]).read_bytes()))
        references, probes = {}, []
        for name, clips in by_speaker.items():
            used = 0
            while used < len(clips) and sum(map(len, clips[:used])) < ENROL_SECONDS * SR:
                used += 1
            pieces = _joined(clips[used:], PROBE_SECONDS)[:8]
            if pieces:
                references[name] = engine.embed(np.concatenate(clips[:used]))
                probes += [(name, engine.embed(piece)) for piece in pieces]
        scores = np.array([float(vector @ reference) for _, vector in probes for reference in references.values()])
        same = np.array([int(name == other) for name, _ in probes for other in references])
        return scores, same, len(references)

    dev_scores, dev_same, _ = trials("dev")
    grid = np.linspace(dev_scores.min(), dev_scores.max(), 400)
    gaps = [abs(np.mean(dev_scores[dev_same == 0] >= t) - np.mean(dev_scores[dev_same == 1] < t)) for t in grid]
    threshold = float(grid[int(np.argmin(gaps))])
    CALIBRATION_FILE.write_text(json.dumps({"threshold": threshold, "model": MODEL_NAME}))
    engine.speaker_threshold = threshold
    scores, same, speakers = trials("test")
    return {"model": MODEL_NAME, "enrol_seconds": ENROL_SECONDS, "probe_seconds": PROBE_SECONDS,
            "threshold": round(threshold, 3), "test_eer": round(equal_error_rate(same, scores), 4),
            "test_speakers": speakers, "test_pairs": len(same),
            "false_match": round(float(np.mean(scores[same == 0] >= threshold)), 4),
            "false_non_match": round(float(np.mean(scores[same == 1] < threshold)), 4)}


def latency(engine) -> dict:
    from ai_engine.detector import Detector
    from backend.app.analysis import MIN_SPEECH

    window = np.random.default_rng(0).normal(0, 0.1, 4 * SR).astype(np.float32)

    def timed(detector, rounds):
        times = []
        detector.score(window)
        for _ in range(rounds):
            start = time.perf_counter()
            detector.score(window)
            times.append((time.perf_counter() - start) * 1000)
        return {"p50_ms": round(float(np.percentile(times, 50)), 1),
                "p95_ms": round(float(np.percentile(times, 95)), 1)}

    import torch

    out = {"window_seconds": 4, "device": engine.detector.device, **timed(engine.detector, 100)}
    out["hardware"] = torch.cuda.get_device_name(0) if engine.detector.device == "cuda" else "CPU"
    out["cpu"] = timed(Detector(device="cpu"), 8)
    out["initial_detection_s"] = round(MIN_SPEECH + out["p50_ms"] / 1000, 2)
    return out


def markdown(report: dict) -> str:
    def pct(value):
        return "n/a" if value is None else f"{value * 100:.1f}%"

    def table(title, groups):
        lines = [f"## {title}", "", "| Group | n (real/fake) | Accuracy | Recall | FPR | FNR | EER | Not scored |",
                 "| --- | --- | --- | --- | --- | --- | --- | --- |"]
        for name, m in groups.items():
            lines.append(f"| {name} | {m.get('n_real', 0)}/{m.get('n_fake', 0)} | {pct(m.get('accuracy'))} | "
                         f"{pct(m.get('recall'))} | {pct(m.get('fpr'))} | {pct(m.get('fnr'))} | "
                         f"{pct(m.get('eer'))} | {m.get('not_scored', 0)} |")
        return lines + [""]

    lines = ["# VoiceGuard evaluation results", "",
             f"Generated {report['generated_at']} with `{report['model_version']}` by `python -m eval.run_eval`.",
             f"A clip counts as flagged at synthetic score >= {report['threshold']}. Calibration was fitted on the "
             "dev split only; everything below is the speaker-disjoint test split.", ""]
    lines += table("Overall (clean test audio the detector never trained on)", {"all": report["overall"]})
    lines += table("By language", report["by_language"])
    lines += table("By source", report["by_source"])
    lines += [f"`fleurs` is listed in the detector's training data, so its row above is **not** evidence of how "
              f"it does on new speech. It is left out of every other table.", ""]
    lines += table("By condition", report["by_condition"])
    lines += ["## Speaker match", "", f"`{json.dumps(report['speaker'])}`", "",
              "## Latency", "", f"`{json.dumps(report['latency'])}`", "", "## Not measured", ""]
    lines += [f"- {item}" for item in report["not_measured"]]
    return "\n".join(lines) + "\n"


def main() -> None:
    from ai_engine.engine import Engine

    rows = list(csv.DictReader(MANIFEST.open(encoding="utf-8")))
    dev = unseen([r for r in rows if r["Split"] == "dev"])
    test = [r for r in rows if r["Split"] == "test"]
    engine = Engine()
    print(f"calibrating on {len(dev)} dev samples", flush=True)
    a, b = calibrate(engine, dev)
    print(f"  a={a:.3f} b={b:.3f}; scoring {len(test)} test samples x {len(CONDITIONS)} conditions", flush=True)
    results = score_test(engine, test)
    clean = [r for r in results if r["Condition"] == "clean"]

    def group(key, items):
        return {name: summarise([r for r in items if r[key] == name]) for name in sorted({r[key] for r in items})}

    held_out = unseen(clean)
    scored = [r for r in held_out if r["score"] is not None]
    labels = np.array([r["Label"] == "fake" for r in scored], dtype=int)
    scores = np.array([r["score"] for r in scored])
    report = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "model_version": engine.version,
        "threshold": THRESHOLD,
        "calibration": {"a": round(a, 4), "b": round(b, 4), "dev_samples": len(dev)},
        "overall": summarise(held_out),
        "seen_in_training": summarise([r for r in clean if r["Source"] in SEEN_IN_TRAINING]),
        "confidence_95": {"accuracy": interval(labels, scores, "accuracy"),
                          "eer": interval(labels, scores, "eer", 200)},
        "by_language": group("Language", held_out),
        "by_source": group("Source", clean),
        "by_condition": group("Condition", unseen(results)),
        "speaker": speaker_eval(engine, rows),
        "latency": latency(engine),
        "not_measured": [
            "Over-the-air replay (speaker to microphone). Published work shows detectors get worse.",
            "Live voice conversion (speech-to-speech) attacks.",
            "Real telephone network calls (G.711 here is simulated with ffmpeg).",
            "Genuine Marathi from male speakers (the unseen Marathi set has female speakers only).",
        ],
    }
    OUT_JSON.write_text(json.dumps(report, indent=2), encoding="utf-8")
    OUT_MD.write_text(markdown(report), encoding="utf-8")
    with (ROOT / "datasets" / "raw" / "scores.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, ["Sample ID", "Source", "Label", "Language", "Condition", "score"],
                                extrasaction="ignore")
        writer.writeheader()
        writer.writerows(results)
    print(markdown(report))


if __name__ == "__main__":
    main()
