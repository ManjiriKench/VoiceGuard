# VoiceGuard — Final Handoff & Completion Guide for Anish

Manjiri has completed the **entire VoiceGuard frontend** (`frontend/`). Since time is tight, this document consolidates **everything remaining to finish the complete working prototype** — including the backend, AI inference pipeline, plus the **Security/Privacy** items (originally Mayank's scope) and **Dataset/Evaluation/QA** items (originally Priyanka's scope) so you can quickly confirm if either has already finished anything, and complete whatever is still missing.

---

## 1. What is ALREADY Done (`frontend/`)

All 10 UI pages, interactive workflows, typed API/WebSocket client, Web Audio API capture, risk gauge, live waveform, charts, and local persistence are built and pass `npm run typecheck && npm run build`:

- `/` — Landing page (product story, 5 core questions, ₹15L CFO scenario preview)
- `/login` — Demo persona login screen (wire to `POST /api/auth/login`)
- `/dashboard` — Security Center (KPIs, daily bar chart, risk distribution donut, ₹15L pause alert, recent sessions)
- `/monitoring` — Live Monitoring (Web Audio API mic capture + consent notice, simulated streams, live waveform canvas, sliding-window risk timeline, dynamic Risk Gauge, separate Authenticity / Identity / Context cards, event log, auto-saves sessions/incidents/holds)
- `/analyze` — Audio Analysis (drag-and-drop WAV/MP3/M4A/OGG/WebM ≤ 25 MB validation, audio player, segment findings timeline, save to history, JSON report export)
- `/transactions` — Transaction Protection (₹15,00,000 CFO vendor transfer hold, independent verification form, locked Approve control, Escalate/Reject actions)
- `/incidents` — Incidents & Audit History (search/filter, risk-state history, resolution notes, status workflow, metadata-only JSON export)
- `/speakers` — Speaker Profiles (optional consent-based enrollment registry, delete reference, Authenticity × Identity matrix)
- `/analytics` — Local session charts + `Pending` benchmark slots for validated AI evaluation metrics
- `/settings` — REST/WebSocket endpoint config with live `/health` checker, privacy/retention toggles, risk threshold sliders, demo data reset

Run locally:
```bash
cd frontend
npm install
npm run dev
```

Copy `frontend/.env.example` → `frontend/.env` if your backend runs on a different host/port:
```env
VITE_API_BASE_URL=http://localhost:8000
VITE_WS_BASE_URL=ws://localhost:8000
```

> The frontend runs in clearly badged **Simulation Mode** until `GET /health` responds on your backend. Once connected, it calls your live endpoints directly.

---

## 2. Exact API Contract the Frontend Expects

Build a FastAPI backend (`backend/`) exposing CORS for the frontend origin and implementing:

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Returns `{ status, model_loaded, model_version }` (switches frontend out of Simulation Mode) |
| `POST` | `/api/auth/login` | Authenticate user and return token/session |
| `POST` | `/api/audio/analyze` | Multipart upload (`file`, optional `language`, optional JSON `context`) → returns inference JSON + optional `segments[]` |
| `POST` | `/api/sessions` | Create monitoring session → returns `{ id, ... }` |
| `WS` | `/ws/sessions/{id}` | Receive streamed audio chunks, emit `InferenceResult` JSON every hop window |
| `POST` | `/api/sessions/{id}/end` | Close session and discard transient audio buffer |
| `GET` | `/api/sessions` / `/api/sessions/{id}` | Session history & details |
| `GET` | `/api/incidents` / `PATCH /api/incidents/{id}` | Retrieve & update/resolve incident records |
| `POST` | `/api/transactions` | Create simulated transaction |
| `POST` | `/api/transactions/{id}/verify` | Record simulated out-of-band verification (`{ method, notes }`) |
| `POST` | `/api/transactions/{id}/approve` | **Server-side policy enforcement**: reject with `403`/`409` if risk requires verification and `status != VERIFIED` |
| `GET` | `/api/analytics` | Summary stats from DB |

### Minimum `InferenceResult` JSON Shape

```json
{
  "session_id": "VG-001",
  "sequence": 12,
  "model_version": "your-model-v1",
  "audio_quality": "usable",
  "synthetic_score": 0.84,
  "speaker_similarity": null,
  "risk_index": 82,
  "risk_level": "HIGH",
  "evidence": ["Potential synthetic speech indicators"],
  "recommended_action": "PAUSE_AND_ESCALATE",
  "analysis_latency_ms": 480,
  "timestamp": "2026-12-27T12:00:00Z",
  "window_start_sec": 4.0,
  "window_end_sec": 8.0
}
```

Valid enums:
- `audio_quality`: `"usable" | "low_speech" | "noisy" | "silent" | "insufficient_evidence"`
- `risk_level`: `"LOW" | "VERIFY" | "HIGH" | "INSUFFICIENT_EVIDENCE"`
- `recommended_action`: `"NORMAL_APPROVAL_POLICY" | "INDEPENDENT_VERIFICATION" | "PAUSE_AND_ESCALATE" | "RECHECK_AUDIO_OR_VERIFY"`
- `risk_index`: `0..100 | null` (operational risk index — **not** statistical fraud probability)

For `POST /api/audio/analyze`, optionally include:
```json
"segments": [
  { "start_sec": 0, "end_sec": 5, "synthetic_score": 0.81, "risk_level": "HIGH", "note": "Elevated synthetic score" }
]
```

---

## 3. Core AI & Backend Work to Finish (Anish)

- [ ] **Synthetic speech detector (`ai_engine/`)**: select & document baseline model, preprocess audio (decode WAV/MP3, mono, target sample rate, silence/quality gating), return real `synthetic_score`, `audio_quality`, `model_version`, and `analysis_latency_ms`.
- [ ] **Near-real-time sliding-window inference**: buffer incoming audio over WebSocket, run inference every ~1–2s after sufficient speech is received (avoid claiming analysis before enough speech arrives).
- [ ] **FastAPI + SQLite/PostgreSQL backend (`backend/`)**: implement the endpoints above, persist sessions/incidents/transactions/audit logs (metadata only — discard temporary audio after inference).
- [ ] **Risk engine & server-side transaction guard**: mirror the separate Authenticity / Identity / Context logic and **enforce transaction approval lock on the backend** (`POST /api/transactions/{id}/approve`).
- [ ] **Optional (only if time permits)**: speaker identity verification against enrolled reference embeddings.
- [ ] **Latency measurements**: record actual initial detection latency and p50/p95 inference latency on the demo machine/server.
- [ ] **Local &/or hosted run setup**: verify frontend connects cleanly to backend without CORS/WS errors (`frontend/src/services/api.ts` already handles live mode once `/health` returns `200`).

---

## 4. Add-ons to Check & Close Out (Mayank's Scope — Security & Privacy)

> First check what Mayank has already delivered. Complete anything still missing:

- [ ] **Auth & access control**: wire `POST /api/auth/login` (JWT or session token) and protect incident/transaction endpoints.
- [ ] **Upload & API hardening**: validate audio MIME type/magic bytes, enforce file size (≤ 25 MB) and duration limits, add basic rate limiting and safe error responses (no stack traces).
- [ ] **Environment & secrets**: `.env.example` for backend, strict CORS allowlist (no wildcard in prod), no secrets/private audio committed to Git.
- [ ] **Privacy enforcement**: verify raw audio files and mic buffers are deleted/discarded immediately after inference; keep logs metadata-only (no audio or confidential transcripts).
- [ ] **Server-side policy test**: verify an unverified HIGH/VERIFY transaction **cannot** be approved by calling `POST /api/transactions/{id}/approve` directly (e.g., via curl/Postman).
- [ ] **Threat model & honest limitations**: 1-page summary covering spoofing, cloned voice, **replay attacks** (note if not dedicatedly detected), model uncertainty, and privacy lifecycle.

---

## 5. Add-ons to Check & Close Out (Priyanka's Scope — Dataset, Evaluation & QA)

> First check what Priyanka has already delivered. Complete anything still missing:

- [ ] **Test sample collection & manifest**: organize consented genuine + synthetic/cloned samples (English + Hindi/Marathi pilot samples if available, plus noisy/compressed/telephone variants and a short/silent sample) with columns: `Sample ID, Label, Language, Speaker ID, Source, Format, Condition, License/Consent, Split`.
- [ ] **Reproducible evaluation run**: compute real metrics (no placeholders!) and replace the `Pending` cards on `/analytics` + put in the PPT:
  - Accuracy, Precision, Recall, FPR, FNR, EER
  - Inference latency (initial, p50, p95)
  - Language-wise results (EN / HI / MR tested subsets)
  - Noise/compression robustness & unseen-generator notes
- [ ] **End-to-end QA checklist**:
  - [ ] Upload WAV/MP3 & verify real model score updates UI
  - [ ] Live mic & simulated stream capture work cleanly
  - [ ] Short/silent audio shows `Insufficient Evidence` (no forced Fake/Real)
  - [ ] Flagged call creates Incident + paused ₹15L Transaction
  - [ ] Unverified Approve fails on backend; recording verification unlocks simulated approval
  - [ ] Dashboard KPIs & charts match DB records after refresh
  - [ ] Unauthorized request & malformed file upload rejected cleanly
  - [ ] Temporary audio confirmed not retained on disk
  - [ ] Full demo tested on a second laptop (with local fallback ready)

---

## 6. Final Concluding Wrap-up Before Submission

1. Merge backend + `ai_engine/` into this repo alongside `frontend/` and verify `npm run build` + backend startup from a clean clone.
2. Freeze features early and rehearse the **2–3 min end-to-end demo**:
   - Landing → Dashboard → Genuine voice check → CFO cloned voice stream (live waveform + rising risk index) → ₹15L transaction paused (try Approve → blocked) → Record independent verification (simulation) → Incident audit report → Real evaluation metrics & latency slide.
3. Capture verified screenshots from the live connected app (not Simulation Mode) and drop the real metrics + architecture diagram + limitations into the final PPT.
4. Confirm README has exact local setup commands as backup in case hosted demo/mic has issues during judging.
