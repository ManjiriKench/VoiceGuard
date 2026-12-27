# VoiceGuard Frontend

React + Vite + TypeScript + Tailwind CSS v4 frontend for **VoiceGuard** (*AI-Powered Real-Time Detection and Prevention of Voice Cloning Impersonation Attacks*).

## Run locally

```bash
cd frontend
npm install
npm run dev
```

Copy `.env.example` to `.env` if connecting to a custom FastAPI backend URL:

```env
VITE_API_BASE_URL=http://localhost:8000
VITE_WS_BASE_URL=ws://localhost:8000
```

## Build & Typecheck

```bash
npm run typecheck
npm run build
```

## Included Pages

| Route | Page | Description |
| --- | --- | --- |
| `/` | Landing | Product story, 5 core questions, and CFO ₹15L impersonation preview |
| `/login` | Login | Demo persona sign-in for protected Security Center |
| `/dashboard` | Security Center | Live KPIs, daily activity bar chart, risk distribution donut, recent sessions |
| `/monitoring` | Live Monitoring | Web Audio API mic capture, simulated streams, waveform, risk gauge, live timeline, event log |
| `/analyze` | Audio Analysis | Drag-and-drop upload (WAV/MP3/M4A/OGG/WebM), playback, segment timeline, JSON report export |
| `/transactions` | Transaction Protection | ₹15,00,000 hold workflow, independent verification recording, policy-locked approve control |
| `/incidents` | Incidents | Filterable accountability log, risk-state history, resolution notes, JSON report export |
| `/speakers` | Speaker Profiles | Conditional consent-based enrollment registry & Authenticity × Identity matrix |
| `/analytics` | Analytics | Local session charts + honest `Pending` placeholders for validated evaluation benchmarks |
| `/settings` | Settings | Backend `/health` checker, privacy & retention defaults, risk threshold preview |

## Live Backend vs. Simulation Mode

The frontend automatically probes `GET /health` on startup (and via **Settings**). When the FastAPI backend is offline, it runs in clearly badged **Simulation Mode** so every workflow can be previewed and tested without fabricating AI benchmark accuracy claims. Once the backend is online, it uses the exact REST/WebSocket contracts in `src/services/api.ts`.
