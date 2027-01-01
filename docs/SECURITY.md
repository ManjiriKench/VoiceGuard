# VoiceGuard: threat model and limitations

VoiceGuard warns about likely synthetic speech and holds risky payments until someone verifies the caller.
It does not prove who is speaking, and a LOW result is not proof that a call is genuine.

## Threats

| Threat | What VoiceGuard does | What is left open |
| --- | --- | --- |
| Text-to-speech or cloned voice | Neural detector scores each window of speech | Some generators are missed; see `eval/RESULTS.md` |
| **Replay** of a real or cloned recording | **No dedicated replay detector.** A random challenge phrase defeats pre-recorded audio | Playing a clone through a speaker into a phone is not measured and usually makes detectors worse |
| Live voice conversion (a person speaking through a voice changer) | Detector may or may not catch it (not measured) | The challenge phrase does not help: the attacker can say it |
| Spliced audio (genuine plus cloned parts) | Uploads are scored in 5 s segments; live calls keep the worst sustained level | A very short cloned insert can be averaged away |
| Social pressure (urgency, secrecy, OTP, large amount) | Speech-to-text rules raise risk in English, Hindi and Marathi | Keyword rules; rephrasing avoids them |
| Attacker changes values in the browser | The server computes risk and enforces the payment lock; the "verification done" checkbox is ignored | |
| Editing the history | Audit entries are SHA-256 hash-chained; an edited row is shown as tampering | Removing the newest entries, or rewriting the whole chain with database access, is not detected |
| Bad or oversized uploads, flooding | Magic-byte check, 25 MB and 300 s limits, rate limits, live audio budget, generic error messages | Limits are per process and reset on restart |

**Speaker match is a weak, optional signal.** It was tested on only 5 unseen speakers (about 4% of other people
were accepted as a match). A match never lowers risk and never counts as verification; a mismatch raises it.

**The payment rule does not depend on the detector.** Payments of ₹5,00,000 or more always need independent
verification, so a perfect clone still cannot release one by sounding genuine.

## Privacy lifecycle

- Call and upload audio is processed in memory and discarded. One exception: some MP4/M4A uploads need a
  seekable file, written to a temporary folder that is deleted as soon as decoding finishes.
- Speech-to-text output is used to set flags and is then discarded. Transcripts are not stored or logged.
- The database holds metadata: scores, context fields typed by the user, events, decisions.
- Enrolled voices are stored as embeddings (biometric data) with a consent flag, **not encrypted at rest**.
  An administrator can delete them.
- Models run on the local machine. Audio is not sent to any outside service by the application.

## Access control, and what is not production-ready

- Three demo accounts with published passwords. Replace them (`.env`) or use an identity provider.
- Tokens last 8 hours and are kept in `sessionStorage`. No revocation list.
- No TLS: run on localhost, or put a TLS proxy in front before using another machine.
- **No separation of duties:** the person who received the call can record the verification and approve.
  Every signed-in user can see all incidents and payments.
- Payments are simulated. Nothing moves money.

## Licences

- Detector weights (NII AntiDeepfake `mms-300m`): **CC BY-NC-SA 4.0, non-commercial**. A commercial product
  needs a different or re-trained model.
- Evaluation audio keeps its source licence, listed per sample in `datasets/manifest.csv`
  (FLEURS CC BY 4.0; In-the-Wild and IndicSynth CC BY-NC 4.0; OpenSLR 64 CC BY-SA 4.0; OpenSLR 103 under a
  Microsoft research-data licence). Audio is not committed to the repository.
- The detector was trained on FLEURS, FLEURS-R and MLAAD among others, so scores on those are not evidence of
  how it handles new audio.
