# Demo script (about 3 minutes)

## Before going on stage

- [ ] `start.ps1` running; `/health` shows `model_loaded: true`
- [ ] Two files ready: one consented genuine recording and one clone of the same person (15 to 30 s each)
- [ ] Start from an empty database: stop the server, set `VG_DATA_DIR` to a new folder, start again
- [ ] Sign in once, run one warm-up upload, then sign out
- [ ] Screen recording of a full run saved locally as the fallback
- [ ] Room speaker volume tested; internet not required

## Flow

| Time | Do | Say |
| --- | --- | --- |
| 0:00 | Landing page | "A call in your CFO's voice asks for fifteen lakh. Do you pay?" |
| 0:20 | Sign in, Live Check, open "Call & Payment Details": amount 0, untick urgency and confidentiality. "Play a Recording", genuine file, Start | "Real audio is streaming to the model now." Point at LOW, then Stop. |
| 0:50 | Same, cloned file, amount ₹15,00,000, urgency and confidentiality ticked | Point at the rising index, the urgency and secrecy events, HIGH. |
| 1:30 | "New phrase", ask the "caller" to say it, "Check answer" | "A recording cannot repeat a phrase chosen a second ago." |
| 1:45 | Stop, open Transfers, try to approve | "The server refuses. This is not a greyed-out button." |
| 2:10 | Record independent verification, approve | "Only a second channel opens it, even if the voice had sounded genuine." |
| 2:30 | Incidents, then Benchmarks and audit trail (analyst login) | Quote the measured numbers and name one miss. |

## Questions to expect

- **"Can it be fooled?"** Yes. Show the per-source table. That is why the payment rule does not depend on it.
- **"Replay or voice changer?"** No replay detector; the challenge helps against recordings, not live changers.
- **"Do you store the call?"** No. Show the audit trail: metadata only.
- **"Is the model yours?"** No: NII AntiDeepfake, non-commercial licence. Ours is the gating, calibration,
  risk policy, payment lock, challenge, evaluation and application.
