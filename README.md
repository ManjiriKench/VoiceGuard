# VoiceGuard

Real-time warning for AI-cloned voices on calls, with a payment lock that only independent verification opens.

A caller who sounds like your CFO asks for ₹15 lakh, urgently. VoiceGuard scores the call audio as it plays,
listens for urgency and secrecy, holds the payment on the server, and lets it through only after someone
confirms the request through a second channel.

## Run it

Needs Windows with Python 3.10+, Node 18+, and [ffmpeg](https://ffmpeg.org/) on PATH. An NVIDIA GPU is optional.

```powershell
powershell -ExecutionPolicy Bypass -File .\start.ps1
```

The first run installs packages, downloads about 2 GB of models and builds the web app. Then open
<http://localhost:8000>. After that it runs without internet. Use `-Rebuild` after changing the frontend.

| Demo account | Password | Sees |
| --- | --- | --- |
| user@voiceguard.demo | user123 | Live check, upload, own transfers, history |
| analyst@voiceguard.demo | analyst123 | Plus benchmarks and audit trail |
| admin@voiceguard.demo | admin123 | Plus voice enrolment and risk thresholds |

The microphone and tab capture only work on `localhost` or over HTTPS.

### By hand (any OS)

```bash
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements.txt                       # GPU: see the note inside the file
python -m ai_engine.download_models
npm --prefix frontend install && npm --prefix frontend run build
uvicorn --factory backend.app.main:create_app --port 8000
```

For frontend development run `npm --prefix frontend run dev` beside the server. With the server off, the web
app shows clearly labelled **simulated** data.

## How it works

```mermaid
flowchart LR
  A[Mic, call tab or file] -->|16 kHz PCM over WebSocket| B[FastAPI]
  B --> C[Speech and quality gate]
  C -->|enough speech| D[Synthetic speech detector]
  B --> E[Speaker match, optional]
  B --> F[Speech to text: urgency, secrecy, OTP, amount]
  D --> G[Risk policy]
  E --> G
  F --> G
  G --> H[(SQLite: sessions, incidents, payments, audit)]
  G --> I[Payment lock and challenge phrase]
```

| Folder | Contents |
| --- | --- |
| `ai_engine/` | Audio decoding and gating, detector, speaker match, speech-to-text, intent rules |
| `backend/` | API, WebSocket, risk policy, payment state machine, auth, audit; tests |
| `eval/` | Dataset download, evaluation, end-to-end QA |
| `frontend/` | React web app |

Three separate signals feed the risk index and are shown separately: does the voice sound synthetic, does it
match the enrolled person, and how sensitive is the request. The index is an operational score, not a fraud
probability.

## Models

| Task | Model | Licence |
| --- | --- | --- |
| Synthetic speech | NII AntiDeepfake `mms-300m` | CC BY-NC-SA 4.0 (non-commercial) |
| Speaker match | WeSpeaker `voxceleb-resnet34-LM` (ONNX, CPU) | CC BY 4.0 |
| Speech to text and speech detection | faster-whisper `small`, Silero VAD | MIT |

## Results

Measured numbers, with counts and what was not measured: [`eval/RESULTS.md`](eval/RESULTS.md). The Benchmarks
page in the app reads the same run. Headline figures use only audio that is not in the detector's training
data (FLEURS is, so it is reported separately). To reproduce:

```bash
pip install -r requirements-dev.txt
python -m eval.fetch_data      # samples, not whole datasets, into datasets/raw/
python -m eval.run_eval
```

Add consented recordings of your own as `datasets/team/real/<lang>_<name>_*.wav` (or `fake/`) before
fetching and they are included.

## Tests and QA

```bash
python -m pytest               # includes a real-model check when samples are present
python -m eval.qa_check http://127.0.0.1:8000     # end to end, see docs/QA_RESULTS.md
```

Run QA against a server started with a throwaway `VG_DATA_DIR`, and pass that folder as a second argument.

## Limits

No dedicated replay detector, live voice conversion not measured, demo accounts, no TLS. Read
[`docs/SECURITY.md`](docs/SECURITY.md) before relying on any of it.
