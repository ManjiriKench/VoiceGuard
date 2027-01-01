# VoiceGuard evaluation results

Generated 2026-12-28 09:44 UTC with `nii-antideepfake-mms300` by `python -m eval.run_eval`.
A clip counts as flagged at synthetic score >= 0.48. Calibration was fitted on the dev split only; everything below is the speaker-disjoint test split.

## Overall (clean test audio the detector never trained on)

| Group | n (real/fake) | Accuracy | Recall | FPR | FNR | EER | Not scored |
| --- | --- | --- | --- | --- | --- | --- | --- |
| all | 294/314 | 98.0% | 97.5% | 1.4% | 2.5% | 1.6% | 23 |

## By language

| Group | n (real/fake) | Accuracy | Recall | FPR | FNR | EER | Not scored |
| --- | --- | --- | --- | --- | --- | --- | --- |
| en | 134/163 | 97.3% | 95.1% | 0.0% | 4.9% | 0.0% | 23 |
| hi | 80/72 | 99.3% | 100.0% | 1.2% | 0.0% | 0.0% | 0 |
| mr | 80/79 | 98.1% | 100.0% | 3.8% | 0.0% | 0.0% | 0 |

## By source

| Group | n (real/fake) | Accuracy | Recall | FPR | FNR | EER | Not scored |
| --- | --- | --- | --- | --- | --- | --- | --- |
| edge_tts | 0/40 | 100.0% | 100.0% | n/a | 0.0% | n/a | 0 |
| fleurs | 240/0 | 100.0% | n/a | 0.0% | n/a | n/a | 0 |
| in_the_wild | 134/143 | 97.1% | 94.4% | 0.0% | 5.6% | 0.0% | 23 |
| indicsynth | 0/131 | 100.0% | 100.0% | n/a | 0.0% | n/a | 0 |
| openslr103 | 80/0 | 98.8% | n/a | 1.2% | n/a | n/a | 0 |
| openslr64 | 80/0 | 96.2% | n/a | 3.8% | n/a | n/a | 0 |

`fleurs` is listed in the detector's training data, so its row above is **not** evidence of how it does on new speech. It is left out of every other table.

## By condition

| Group | n (real/fake) | Accuracy | Recall | FPR | FNR | EER | Not scored |
| --- | --- | --- | --- | --- | --- | --- | --- |
| clean | 294/314 | 98.0% | 97.5% | 1.4% | 2.5% | 1.6% | 23 |
| noise_10db | 295/314 | 70.4% | 43.0% | 0.3% | 57.0% | 12.3% | 22 |
| opus_16k | 293/314 | 93.9% | 99.0% | 11.6% | 1.0% | 3.8% | 24 |
| short_1.5s | 289/300 | 92.7% | 88.0% | 2.4% | 12.0% | 5.9% | 42 |
| telephone_g711 | 293/314 | 97.7% | 95.5% | 0.0% | 4.5% | 1.0% | 24 |

## Speaker match

`{"model": "wespeaker-voxceleb-resnet34-LM", "enrol_seconds": 10, "probe_seconds": 4, "threshold": 0.353, "test_eer": 0.0312, "test_speakers": 5, "test_pairs": 160, "false_match": 0.0391, "false_non_match": 0.0312}`

## Latency

`{"window_seconds": 4, "device": "cuda", "p50_ms": 39.8, "p95_ms": 45.0, "hardware": "NVIDIA GeForce RTX 5050 Laptop GPU", "cpu": {"p50_ms": 854.9, "p95_ms": 954.0}, "initial_detection_s": 2.54, "note": "measured with nothing else running"}`

## Not measured

- Over-the-air replay (speaker to microphone). Published work shows detectors get worse.
- Live voice conversion (speech-to-speech) attacks.
- Real telephone network calls (G.711 here is simulated with ffmpeg).
- Genuine Marathi from male speakers (the unseen Marathi set has female speakers only).
