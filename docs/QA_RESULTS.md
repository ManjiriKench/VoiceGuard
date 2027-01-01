# QA results

`python -m eval.qa_check` against a running server, 2026-12-28 10:01 UTC, model `nii-antideepfake-mms300`. **17/17 passed.**

| Check | Result | Evidence |
| --- | --- | --- |
| Backend and model are up | PASS | {"status": "ok", "model_loaded": true, "model_version": "nii-antideepfake-mms300"} |
| Unauthorised and malformed requests rejected | PASS | {"no token": 401, "bad token": 401, "wrong password": 401, "text named .wav": 415, "26 MB file": 413, "user resolves incident": 403, "analyst deletes voice": 403} |
| Upload WAV, English: clone scores above genuine | PASS | genuine 0.004 (LOW), clone 0.992 (HIGH) |
| Upload WAV, Hindi: clone scores above genuine | PASS | genuine 0.001 (LOW), clone 0.997 (HIGH) |
| Upload WAV, Marathi: clone scores above genuine | PASS | genuine 0.24 (LOW), clone 0.995 (HIGH) |
| Upload MP3 is decoded and scored | PASS | score 0.973, level HIGH, 3706 ms, 3 segments |
| Silent and too-short audio say Insufficient Evidence | PASS | silent INSUFFICIENT_EVIDENCE, 0.6 s INSUFFICIENT_EVIDENCE |
| Flagged call creates an incident and a paused ₹15L payment | PASS | INC-2026-ACDF86DC, TXN-EAB9AD95 PAUSED |
| Unverified approve is refused; verification unlocks it | PASS | approve 409 'Approval blocked by policy: independent verification is required first.', verify 200, approve 200 APPROVED_SIMULATED |
| Live stream of a cloned voice raises the risk | PASS | 8 windows, INSUFFICIENT_EVIDENCE -> HIGH, first score after 2.3 s of audio, per-window p50 58 ms / max 128 ms |
| Live stream of a genuine voice stays low | PASS | LOW, scores [0.0, 0.001, 0.002, 0.023, 0.023, 0.014, 0.002] |
| Challenge: saying the phrase passes | PASS | phrase 'mango orange river 87', passed=True |
| Challenge: a wrong reply forces verification | PASS | passed=False, verdict VERIFY |
| Speaker match tells the enrolled voice from another | PASS | enrolled Barack Obama: same 0.864, different 0.427 |
| Dashboard numbers match stored records | PASS | 5 calls, 3 flagged, {'HIGH': 2, 'VERIFY': 1, 'LOW': 2, 'INSUFFICIENT_EVIDENCE': 0} |
| Audit hash chain intact | PASS | 34 entries |
| No audio left on disk | PASS | new audio files in data dir and temp: 0; data dir holds ['secret.key', 'voiceguard.db'] |

## Still to be done by hand

- [ ] Live microphone on the demo laptop, with consented speakers
- [ ] Call-tab capture from a real browser call
- [ ] Full demo on a second laptop
- [ ] Over-the-air replay (play a clone through a speaker into the microphone)
