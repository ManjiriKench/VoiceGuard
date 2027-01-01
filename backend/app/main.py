"""VoiceGuard API. Also serves the built frontend, so one process runs the demo."""
from __future__ import annotations

import asyncio
import json
import logging
import time
from collections import OrderedDict
from contextlib import asynccontextmanager
from typing import Literal

import numpy as np
from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field, ValidationError
from starlette.concurrency import run_in_threadpool
from starlette.formparsers import MultiPartParser

from ai_engine.audio import SR, AudioError, decode_audio
from ai_engine.intent import new_phrase

from . import records, security
from .analysis import LiveSession, analyze_clip
from .db import Database, now
from .risk import DEFAULT_THRESHOLDS
from .settings import ROOT, Settings

log = logging.getLogger("voiceguard")
METRICS_FILE = ROOT / "eval" / "metrics.json"
EVERYONE = ("User", "Security Analyst", "Administrator")
REVIEWERS = ("Security Analyst", "Administrator")


class Login(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)


class Context(BaseModel):
    claimed_caller: str = Field("Unknown caller", max_length=120)
    claimed_role: str = Field("Unknown", max_length=120)
    transaction_amount: float = Field(0, ge=0, le=1e12)
    transaction_purpose: str = Field("", max_length=300)
    caller_known: bool = True
    urgency_claimed: bool = False
    confidentiality_requested: bool = False
    independent_verification_completed: bool = False

    def trusted(self) -> dict:
        # only a recorded verification on the payment counts, not a checkbox
        return {**self.model_dump(), "independent_verification_completed": False}


class NewSession(BaseModel):
    source_label: str = Field("Live microphone", max_length=120)
    language: Literal["en", "hi", "mr", "unknown"] = "en"
    context: Context | None = None
    speaker_check: bool = True


class EndSession(BaseModel):
    save: bool = True


class SaveAnalysis(BaseModel):
    source_label: str = Field("Uploaded audio", max_length=200)


class NewTransaction(BaseModel):
    claimed_caller: str = Field(max_length=120)
    claimed_role: str = Field(max_length=120)
    beneficiary: str = Field(max_length=160)
    purpose: str = Field(max_length=300)
    amount: float = Field(gt=0, le=1e12)
    risk_level: Literal["LOW", "VERIFY", "HIGH", "INSUFFICIENT_EVIDENCE"] = "HIGH"


class Verification(BaseModel):
    method: str = Field(min_length=1, max_length=160)
    notes: str = Field(min_length=1, max_length=1000, pattern=r"\S")


class IncidentPatch(BaseModel):
    status: Literal["OPEN", "PENDING_VERIFICATION", "ESCALATED", "RESOLVED"] | None = None
    resolution_notes: str | None = Field(None, max_length=4000)
    assigned_to: str | None = Field(None, max_length=120)


class Thresholds(BaseModel):
    low_max: int = Field(34, ge=1, le=98)
    verify_max: int = Field(64, ge=2, le=99)
    high_min: int = Field(65, ge=3, le=100)


class SettingsUpdate(BaseModel):
    thresholds: Thresholds


def create_app(settings: Settings | None = None, engine=None) -> FastAPI:
    settings = settings or Settings.from_env()
    # keep uploads in memory rather than spooling them to a temp file
    MultiPartParser.spool_max_size = settings.max_upload_bytes + 1024 * 1024

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if app.state.engine is None:
            from ai_engine.engine import Engine

            app.state.engine = Engine()
            app.state.engine.warm_up()
        yield
        app.state.db.close()

    app = FastAPI(title="VoiceGuard API", version="1.0.0", lifespan=lifespan)
    state = app.state
    state.settings, state.engine = settings, engine
    state.db = Database(settings.data_dir / "voiceguard.db")
    state.users = security.build_users()
    state.limiter = security.RateLimiter()
    state.live: dict[str, LiveSession] = {}
    state.pending: OrderedDict[str, dict] = OrderedDict()
    db = state.db

    app.add_middleware(CORSMiddleware, allow_origins=list(settings.cors_origins),
                       allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
                       allow_headers=["Authorization", "Content-Type"])

    @app.middleware("http")
    async def limit_body(request: Request, call_next):
        length = request.headers.get("content-length", "0")
        if length.isdigit() and int(length) > settings.max_upload_bytes + 64 * 1024:
            return JSONResponse({"detail": "File exceeds the 25 MB limit"}, status_code=413)
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.exception_handler(Exception)
    async def hide_internals(request: Request, error: Exception):
        log.exception("unhandled error on %s", request.url.path)
        return JSONResponse({"detail": "Internal error"}, status_code=500)

    anyone = security.require(*EVERYONE)
    reviewer = security.require(*REVIEWERS)
    admin = security.require("Administrator")

    def thresholds() -> dict:
        saved = db.get("settings", "thresholds")
        return saved["values"] if saved else DEFAULT_THRESHOLDS

    def reference_for(context: dict | None):
        if not context:
            return None
        wanted = context["claimed_caller"].strip().casefold()
        for speaker in db.all("speaker"):
            if speaker["name"].strip().casefold() == wanted:
                stored = db.get("embedding", speaker["id"])
                return np.array(stored["vector"], dtype=np.float32) if stored else None
        return None

    def read_audio(upload: UploadFile) -> np.ndarray:
        data = upload.file.read(settings.max_upload_bytes + 1)
        upload.file.close()
        if len(data) > settings.max_upload_bytes:
            raise HTTPException(413, "File exceeds the 25 MB limit")
        try:
            return decode_audio(data)
        except AudioError as error:
            raise HTTPException(415, str(error)) from None

    # ---- health and login --------------------------------------------------

    @app.get("/health")
    def health():
        loaded = bool(state.engine and state.engine.loaded)
        return {"status": "ok", "model_loaded": loaded,
                "model_version": state.engine.version if loaded else "not loaded"}

    @app.post("/api/auth/login")
    def login(body: Login, request: Request):
        state.limiter.check(request, "login", 10)
        user = security.check_password(state.users, body.email, body.password)
        if not user:
            db.audit("anonymous", "login.failed", body.email[:80])
            raise HTTPException(401, "Wrong email or password")
        db.audit(user["email"], "login", user["id"])
        return {"token": security.issue_token(settings.secret, user, settings.token_hours), "user": user}

    # ---- uploaded audio ----------------------------------------------------

    @app.post("/api/audio/analyze")
    def analyze(request: Request, file: UploadFile = File(...), language: str = Form("en"),
                context: str | None = Form(None), user: dict = Depends(anyone)):
        state.limiter.check(request, "analyze", 30)
        try:
            typed = Context.model_validate(json.loads(context)).trusted() if context else None
        except (json.JSONDecodeError, ValidationError):
            raise HTTPException(422, "context must be a valid JSON transaction context") from None
        language = language if language in ("en", "hi", "mr") else "unknown"
        audio = read_audio(file)
        session_id = records.new_id("VG")
        result, segments, merged = analyze_clip(state.engine, session_id, audio, language, typed,
                                                thresholds(), reference_for(typed))
        state.pending[session_id] = {"owner": user["email"], "result": result, "segments": segments,
                                     "context": merged, "language": language,
                                     "duration": round(len(audio) / SR), "at": now()}
        while len(state.pending) > 200:
            state.pending.popitem(last=False)
        db.audit(user["email"], "audio.analyzed", session_id, result["risk_level"])
        return {**result, "segments": segments}

    @app.post("/api/sessions/{session_id}/save")
    def save_analysis(session_id: str, body: SaveAnalysis | None = None, user: dict = Depends(anyone)):
        body = body or SaveAnalysis()
        item = state.pending.get(session_id)
        if not item or item["owner"] != user["email"]:
            raise HTTPException(404, "Analysis not found or already saved")
        del state.pending[session_id]
        event = {"id": f"EV-{session_id}", "timestamp": item["at"], "category": "AUDIO",
                 "severity": "critical" if item["result"]["risk_level"] == "HIGH" else "info",
                 "message": "Uploaded audio analysed and discarded."}
        return records.record_session(
            db, user["email"], session_id=session_id, mode="audio_analysis",
            title=f"Audio upload — {body.source_label}", source_label=body.source_label,
            language=item["language"], context=item["context"], result=item["result"],
            timeline=[item["result"]], events=[event], segments=item["segments"],
            duration=item["duration"], started_at=item["at"])

    # ---- live sessions -----------------------------------------------------

    def live_session(session_id: str, user: dict) -> LiveSession:
        session = state.live.get(session_id)
        if not session or (session.owner != user["email"] and user["role"] != "Administrator"):
            raise HTTPException(404, "Live session not found")
        return session

    @app.post("/api/sessions")
    def create_session(body: NewSession, user: dict = Depends(anyone)):
        context = body.context.trusted() if body.context else None
        session_id = records.new_id("VG")
        state.live[session_id] = LiveSession(
            state.engine, session_id, user["email"], body.source_label, body.language, context,
            thresholds(), reference_for(context) if body.speaker_check else None)
        while len(state.live) > 50:
            state.live.pop(next(iter(state.live))).close()
        db.audit(user["email"], "session.started", session_id)
        return {"id": session_id, "started_at": state.live[session_id].started_at}

    @app.websocket("/ws/sessions/{session_id}")
    async def stream(socket: WebSocket, session_id: str):
        """First message: {"type":"auth","token":...}. Then 16 kHz mono PCM16 frames.

        The token travels in a message, not the URL, so it is not written to access logs.
        """
        await socket.accept()
        try:
            hello = json.loads(await asyncio.wait_for(socket.receive_text(), 5))
            user = security.user_from_token(app, str(hello.get("token", "")))
        except (asyncio.TimeoutError, ValueError, KeyError, WebSocketDisconnect):
            user = None
        session = state.live.get(session_id)
        if not user or not session or session.owner != user["email"]:
            await socket.close(code=4401)
            return

        listening: asyncio.Task | None = None
        budget, last = SR * 10.0, time.monotonic()
        try:
            while True:
                message = await socket.receive()
                if message["type"] == "websocket.disconnect":
                    break
                if (data := message.get("bytes")) is not None:
                    # allow real-time audio with headroom, not an unbounded flood
                    moment = time.monotonic()
                    budget = min(SR * 60.0, budget + (moment - last) * SR * 3) - len(data) / 2
                    last = moment
                    if len(data) > SR * 4 or len(data) % 2 or budget < -SR * 60:
                        await socket.close(code=1009)
                        break
                    audio = np.frombuffer(data, dtype=np.int16).astype(np.float32) / 32768.0
                    for result in await run_in_threadpool(session.feed, audio):
                        await socket.send_json(result)
                    if (listening is None or listening.done()) and (clip := session.take_intent_audio()) is not None:
                        listening = asyncio.create_task(run_in_threadpool(session.listen, clip))
                    continue
                try:
                    kind = json.loads(message.get("text") or "{}").get("type")
                except (ValueError, AttributeError):
                    continue
                if kind == "flush":
                    if listening:
                        await listening
                    await socket.send_json({"type": "flushed"})
                elif kind == "check_challenge":
                    passed = await run_in_threadpool(session.check_challenge)
                    db.audit(user["email"], "challenge", session_id, "passed" if passed else "failed")
                    await socket.send_json({"type": "challenge", "passed": passed})
        except WebSocketDisconnect:
            pass
        finally:
            if listening and not listening.done():
                listening.cancel()

    @app.post("/api/sessions/{session_id}/challenge")
    def challenge(session_id: str, user: dict = Depends(anyone)):
        session = live_session(session_id, user)
        phrase = new_phrase(session.language)
        session.start_challenge(phrase)
        return {"phrase": phrase, "seconds": 15}

    @app.post("/api/sessions/{session_id}/end")
    def end_session(session_id: str, body: EndSession, user: dict = Depends(anyone)):
        session = live_session(session_id, user)
        state.live.pop(session_id, None)
        session.close()
        if not body.save:
            return {"session": None, "incident": None, "transaction": None}
        verdict = session.risk.verdict()
        timeline = list(session.timeline)
        # report the window that carried the worst risk, not merely the last one
        worst = next((w for w in timeline if w["risk_index"] == verdict["risk_index"]
                      and w["synthetic_score"] is not None), None)
        result = {"model_version": state.engine.version, "audio_quality": "insufficient_evidence",
                  "synthetic_score": None, "speaker_similarity": None, "analysis_latency_ms": 0,
                  **(worst or {}), **{k: verdict[k] for k in
                                      ("risk_index", "risk_level", "recommended_action", "evidence")}}
        role = session.context["claimed_role"] if session.context else session.source_label
        return records.record_session(
            db, user["email"], session_id=session_id, mode="live_monitoring",
            title=f"Live check — {role}", source_label=session.source_label, language=session.language,
            context=session.context, result=result, timeline=timeline, events=session.events,
            segments=[], duration=round(session.samples / SR), started_at=session.started_at)

    @app.get("/api/sessions")
    def sessions(user: dict = Depends(anyone)):
        return db.all("session", 200)

    @app.get("/api/sessions/{session_id}")
    def session_detail(session_id: str, user: dict = Depends(anyone)):
        found = db.get("session", session_id)
        if not found:
            raise HTTPException(404, "Session not found")
        return found

    # ---- incidents and payments --------------------------------------------

    @app.get("/api/incidents")
    def incidents(user: dict = Depends(anyone)):
        return db.all("incident")

    @app.patch("/api/incidents/{incident_id}")
    def update_incident(incident_id: str, body: IncidentPatch, user: dict = Depends(reviewer)):
        with db.lock:
            incident = db.get("incident", incident_id)
            if not incident:
                raise HTTPException(404, "Incident not found")
            changes = body.model_dump(exclude_none=True)
            incident.update(changes, updated_at=now())
            db.put("incident", incident)
        db.audit(user["email"], "incident.updated", incident_id, ",".join(sorted(changes)))
        return incident

    @app.get("/api/transactions")
    def transactions(user: dict = Depends(anyone)):
        return db.all("transaction")

    @app.post("/api/transactions")
    def create_transaction(body: NewTransaction, user: dict = Depends(anyone)):
        high = body.risk_level == "HIGH"
        result = {"risk_level": body.risk_level, "risk_index": 82 if high else None,
                  "synthetic_score": None, "speaker_similarity": None}
        tx = records.transaction_doc(
            session_id=None, caller=body.claimed_caller, role=body.claimed_role,
            beneficiary=body.beneficiary, purpose=body.purpose, amount=body.amount, result=result,
            context=None)
        tx["is_simulated"] = True
        db.put("transaction", tx)
        db.audit(user["email"], "transaction.created", tx["id"], tx["status"])
        return tx

    @app.post("/api/transactions/{tx_id}/verify")
    def verify(tx_id: str, body: Verification, user: dict = Depends(anyone)):
        return records.change_transaction(db, user["email"], tx_id, "verify",
                                          method=body.method, notes=body.notes.strip())

    @app.post("/api/transactions/{tx_id}/approve")
    def approve(tx_id: str, user: dict = Depends(anyone)):
        return records.change_transaction(db, user["email"], tx_id, "approve")

    @app.post("/api/transactions/{tx_id}/escalate")
    def escalate(tx_id: str, user: dict = Depends(anyone)):
        return records.change_transaction(db, user["email"], tx_id, "escalate")

    @app.post("/api/transactions/{tx_id}/reject")
    def reject(tx_id: str, user: dict = Depends(anyone)):
        return records.change_transaction(db, user["email"], tx_id, "reject")

    # ---- speakers ----------------------------------------------------------

    @app.get("/api/speakers")
    def speakers(user: dict = Depends(anyone)):
        return db.all("speaker")

    @app.post("/api/speakers")
    def enrol(request: Request, name: str = Form(..., min_length=1, max_length=120),
              consent: bool = Form(False), role: str = Form("Authorized Executive", max_length=120),
              department: str = Form("Finance", max_length=120), language: str = Form("en"),
              file: UploadFile = File(...), user: dict = Depends(admin)):
        state.limiter.check(request, "enrol", 20)
        if not consent:
            raise HTTPException(422, "Recorded consent is required to enrol a voice")
        audio = read_audio(file)
        speech = state.engine.quality(audio).speech_seconds
        if speech < 6:
            raise HTTPException(422, "Need at least 6 seconds of clear speech: record about 10 seconds")
        speaker = {"id": records.new_id("SPK"), "name": name.strip(), "role": role, "department": department,
                   "enrolled_at": now(), "sample_duration_sec": round(len(audio) / SR),
                   "consent_confirmed": True, "embedding_status": "READY", "last_verified_at": None,
                   "language": language if language in ("en", "hi", "mr") else "unknown"}
        vector = state.engine.embed(audio)
        db.put("embedding", {"id": speaker["id"], "vector": [round(float(v), 6) for v in vector]})
        db.put("speaker", speaker)
        db.audit(user["email"], "speaker.enrolled", speaker["id"], "consent=true")
        return speaker

    @app.delete("/api/speakers/{speaker_id}")
    def remove_speaker(speaker_id: str, user: dict = Depends(admin)):
        db.delete("speaker", speaker_id)
        db.delete("embedding", speaker_id)
        db.audit(user["email"], "speaker.deleted", speaker_id)
        return {"deleted": speaker_id}

    # ---- analytics, evaluation, settings, audit ----------------------------

    @app.get("/api/analytics")
    def analytics(user: dict = Depends(anyone)):
        all_sessions, all_incidents = db.all("session", 1000), db.all("incident", 1000)
        levels = [s["risk_level"] for s in all_sessions]
        latency = [s["analysis_latency_ms"] for s in all_sessions if s["analysis_latency_ms"]]
        return {
            "analyzed_calls": len(all_sessions),
            "flagged_interactions": sum(level in records.FLAGGED for level in levels),
            "pending_verification": sum(i["status"] != "RESOLVED" for i in all_incidents),
            "resolved_incidents": sum(i["status"] == "RESOLVED" for i in all_incidents),
            "risk_distribution": {k: levels.count(k)
                                  for k in ("HIGH", "VERIFY", "LOW", "INSUFFICIENT_EVIDENCE")},
            "average_latency_ms": round(sum(latency) / len(latency)) if latency else None,
        }

    @app.get("/api/metrics")
    def metrics(user: dict = Depends(anyone)):
        if not METRICS_FILE.exists():
            return {"available": False}
        return {"available": True, **json.loads(METRICS_FILE.read_text(encoding="utf-8"))}

    @app.get("/api/settings")
    def get_settings(user: dict = Depends(anyone)):
        return {"thresholds": thresholds()}

    @app.put("/api/settings")
    def put_settings(body: SettingsUpdate, user: dict = Depends(admin)):
        values = body.thresholds.model_dump()
        if not values["low_max"] < values["high_min"]:
            raise HTTPException(422, "low_max must be below high_min")
        db.put("settings", {"id": "thresholds", "values": values})
        db.audit(user["email"], "settings.thresholds", "thresholds", json.dumps(values))
        return {"thresholds": values}

    @app.get("/api/audit")
    def audit(user: dict = Depends(reviewer)):
        entries, intact = db.audit_log()
        return {"chain_intact": intact, "entries": entries}

    # ---- built frontend ----------------------------------------------------

    dist = settings.frontend_dir
    if dist and (dist / "index.html").exists():
        root = dist.resolve()

        @app.get("/{path:path}", include_in_schema=False)
        def frontend(path: str):
            if path.startswith(("api/", "ws/")):
                raise HTTPException(404, "Not found")
            candidate = (root / path).resolve()
            if candidate.is_relative_to(root) and candidate.is_file():
                return FileResponse(candidate)
            return FileResponse(root / "index.html")

    return app
