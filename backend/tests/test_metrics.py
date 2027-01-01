import numpy as np
import pytest

from eval.run_eval import equal_error_rate, fit_calibration, metrics


def test_perfect_separation():
    labels = np.array([0, 0, 0, 1, 1, 1])
    scores = np.array([0.1, 0.2, 0.3, 0.7, 0.8, 0.9])
    out = metrics(labels, scores, threshold=0.5)
    assert out["accuracy"] == 1.0 and out["eer"] == 0.0 and out["fpr"] == 0.0 and out["fnr"] == 0.0


def test_one_miss_and_one_false_alarm():
    labels = np.array([0, 0, 0, 0, 1, 1, 1, 1])
    scores = np.array([0.1, 0.1, 0.1, 0.9, 0.1, 0.9, 0.9, 0.9])
    out = metrics(labels, scores, threshold=0.5)
    assert out["fpr"] == 0.25 and out["fnr"] == 0.25
    assert out["precision"] == 0.75 and out["recall"] == 0.75
    assert out["eer"] == pytest.approx(0.25)


def test_coin_flip_scores_have_eer_near_half():
    rng = np.random.default_rng(1)
    assert equal_error_rate(rng.integers(0, 2, 4000), rng.random(4000)) == pytest.approx(0.5, abs=0.03)


def test_single_class_reports_no_eer_instead_of_inventing_one():
    out = metrics(np.array([1, 1]), np.array([0.9, 0.2]), threshold=0.5)
    assert out["eer"] is None and out["fpr"] is None and out["recall"] == 0.5


def test_calibration_shifts_a_biased_detector():
    margins = np.concatenate([np.linspace(2, 4, 50), np.linspace(6, 8, 50)])  # everything looks fake
    labels = np.concatenate([np.zeros(50), np.ones(50)])
    a, b = fit_calibration(margins, labels)
    probability = 1 / (1 + np.exp(-(a * margins + b)))
    assert probability[:50].max() < 0.5 < probability[50:].min()


def test_audio_the_detector_trained_on_is_kept_out_of_the_headline():
    from eval.run_eval import unseen

    rows = [{"Source": "fleurs"}, {"Source": "openslr64"}, {"Source": "in_the_wild"}]
    assert [r["Source"] for r in unseen(rows)] == ["openslr64", "in_the_wild"]
