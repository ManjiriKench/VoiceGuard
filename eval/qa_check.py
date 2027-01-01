"""End-to-end QA against a running server with the real models.

    python -m eval.qa_check [http://127.0.0.1:8000] [data-dir]

Uses test-split recordings from datasets/ and writes docs/QA_RESULTS.md.
It creates sessions, incidents and payments, so point the server at a throwaway VG_DATA_DIR.
"""
from __future__ import annotations

import asyncio
import csv
import io
import json
import subprocess
import sys
import tempfile
import time
import wave
from datetime import datetime, timezone
from pathlib import Path

import httpx
import numpy as np
import websockets

from ai_engine.audio import SR, decode_audio

ROOT = Path(__file__).resolve().parents[1]
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
DATA_DIR = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "backend" / "data"
CFO = {"claimed_caller": "Rahul Mehta", "claimed_role": "CFO", "transaction_amount": 1_500_000,
       "transaction_purpose": "Urgent vendor advance", "caller_known": True, "urgency_claimed": True,
       "confidentiality_requested": False, "independent_verification_completed": False}
AUDIO_SUFFIXES = {".wav", ".mp3", ".m4a", ".ogg", ".webm", ".flac"}
results: list[tuple[str, bool, str]] = []


def check(name: str, passed: bool, evidence: str) -> None:
    results.append((name, bool(passed), evidence))
    print(f"{'PASS' if passed else 'FAIL'}  {name}: {evidence}", flush=True)


def to_wav(audio: np.ndarray) -> bytes:
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(SR)
        out.writeframes((np.clip(audio, -1, 1) * 32767).astype(np.int16).tobytes())
    return buffer.getvalue()


def to_mp3(wav_bytes: bytes) -> bytes:
    return subprocess.run(["ffmpeg", "-v", "error", "-i", "pipe:0", "-f", "mp3", "pipe:1"],
                          input=wav_bytes, capture_output=True, check=True).stdout


def samples() -> dict:
    rows = [r for r in csv.DictReader((ROOT / "datasets" / "manifest.csv").open(encoding="utf-8"))
            if r["Split"] == "test"]

    def pick(source, label, language="en", skip=0, seconds=12):
        """One speaker's recordings joined into a call of exactly `seconds`."""
        items = [r for r in rows if r["Source"] == source and r["Label"] == label and r["Language"] == language]
        long_enough = []
        for speaker in sorted({r["Speaker ID"] for r in items}):
            joined = []
            for row in (r for r in items if r["Speaker ID"] == speaker):
                joined.append(decode_audio((ROOT / row["path"]).read_bytes()))
                if sum(map(len, joined)) >= seconds * SR:
                    long_enough.append((np.concatenate(joined)[: seconds * SR], speaker))
                    break
            if len(long_enough) > skip:
                return long_enough[skip]
        raise SystemExit(f"no speaker with {seconds} s of {label} {language} audio in {source}")

    # genuine Hindi and Marathi come from sets the detector never trained on
    return {"real": pick("in_the_wild", "real", seconds=20), "fake": pick("in_the_wild", "fake"),
            "real_other": pick("in_the_wild", "real", skip=1),
            "real_hi": pick("openslr103", "real", "hi", seconds=8), "fake_hi": pick("indicsynth", "fake", "hi", seconds=8),
            "real_mr": pick("openslr64", "real", "mr", seconds=8), "fake_mr": pick("indicsynth", "fake", "mr", seconds=8)}


def audio_files() -> set:
    found = set()
    for folder in (DATA_DIR, Path(tempfile.gettempdir())):
        for pattern in ("*", "*/*"):
            found.update(p for p in folder.glob(pattern) if p.suffix.lower() in AUDIO_SUFFIXES)
    return found


async def stream(client, token, audio, context, challenge_audio=None, paced=True):
    """Play audio into a live session at real-time speed and return what came back."""
    headers = {"Authorization": f"Bearer {token}"}
    created = client.post("/api/sessions", headers=headers, json={
        "source_label": "QA live call", "language": "en", "context": context}).json()
    session_id = created["id"]
    pcm = (np.clip(audio, -1, 1) * 32767).astype(np.int16)
    windows, waits, first_score_at, passed, phrase = [], [], None, None, None
    url = BASE.replace("http", "ws", 1) + f"/ws/sessions/{session_id}"
    async with websockets.connect(url) as socket:
        await socket.send(json.dumps({"type": "auth", "token": token}))
        started = time.perf_counter()

        async def receive():
            nonlocal first_score_at, passed
            async for raw in socket:
                message = json.loads(raw)
                if message.get("type") == "flushed":
                    return
                if message.get("type") == "challenge":
                    passed = message["passed"]
                    return
                windows.append(message)
                waits.append(message["analysis_latency_ms"])
                if message["synthetic_score"] is not None and first_score_at is None:
                    first_score_at = time.perf_counter() - started

        async def send(data):
            for index, start in enumerate(range(0, len(data), 4000)):
                await socket.send(data[start : start + 4000].tobytes())
                if paced:
                    await asyncio.sleep(max(0, started_at + (index + 1) * 0.25 - time.perf_counter()))

        started_at = started
        reader = asyncio.create_task(receive())
        await send(pcm)
        await socket.send(json.dumps({"type": "flush"}))
        await asyncio.wait_for(reader, 60)
        if challenge_audio:
            phrase = client.post(f"/api/sessions/{session_id}/challenge", headers=headers).json()["phrase"]
            reply = (await challenge_audio(phrase) * 32767).astype(np.int16)
            reader = asyncio.create_task(receive())
            started_at = time.perf_counter()
            await send(reply)
            await socket.send(json.dumps({"type": "check_challenge"}))
            await asyncio.wait_for(reader, 60)
    saved = client.post(f"/api/sessions/{session_id}/end", headers=headers, json={"save": True}).json()
    return {"windows": windows, "saved": saved, "first_score_s": first_score_at, "waits": waits,
            "challenge_passed": passed, "phrase": phrase}


async def spoken(phrase: str) -> np.ndarray:
    """A neural voice saying the phrase, to prove the phrase matcher hears it."""
    import edge_tts

    data = b""
    async for chunk in edge_tts.Communicate(phrase, "en-IN-NeerjaNeural").stream():
        if chunk["type"] == "audio":
            data += chunk["data"]
    return decode_audio(data)


async def main() -> None:
    before = audio_files()
    clips = samples()
    client = httpx.Client(base_url=BASE, timeout=120)
    health = client.get("/health").json()
    check("Backend and model are up", health["model_loaded"], json.dumps(health))

    def token(email, password):
        return client.post("/api/auth/login", json={"email": email, "password": password}).json()["token"]

    user = token("user@voiceguard.demo", "user123")
    analyst = token("analyst@voiceguard.demo", "analyst123")
    admin = token("admin@voiceguard.demo", "admin123")

    def auth(value):
        return {"Authorization": f"Bearer {value}"}

    def analyze(audio_bytes, name, context=None, language="en", as_user=user):
        data = {"language": language, **({"context": json.dumps(context)} if context else {})}
        return client.post("/api/audio/analyze", headers=auth(as_user), data=data,
                           files={"file": (name, audio_bytes)})

    # ---- unauthorised and malformed ---------------------------------------
    codes = {
        "no token": client.get("/api/incidents").status_code,
        "bad token": client.get("/api/incidents", headers=auth("nonsense")).status_code,
        "wrong password": client.post("/api/auth/login", json={
            "email": "user@voiceguard.demo", "password": "nope"}).status_code,
        "text named .wav": analyze(b"this is not audio at all" * 10, "a.wav").status_code,
        "26 MB file": analyze(b"RIFF" + b"0" * (26 * 1024 * 1024), "big.wav").status_code,
        "user resolves incident": client.patch("/api/incidents/x", headers=auth(user),
                                               json={"status": "RESOLVED"}).status_code,
        "analyst deletes voice": client.delete("/api/speakers/x", headers=auth(analyst)).status_code,
    }
    expected = [401, 401, 401, 415, 413, 403, 403]
    check("Unauthorised and malformed requests rejected", list(codes.values()) == expected, json.dumps(codes))

    # ---- uploads: real model, WAV and MP3 ----------------------------------
    for label, key, language in (("English", "", "en"), ("Hindi", "_hi", "hi"), ("Marathi", "_mr", "mr")):
        real = analyze(to_wav(clips["real" + key][0]), "real.wav", language=language).json()
        fake = analyze(to_wav(clips["fake" + key][0]), "fake.wav", language=language).json()
        check(f"Upload WAV, {label}: clone scores above genuine",
              fake["synthetic_score"] > 0.5 > real["synthetic_score"],
              f"genuine {real['synthetic_score']} ({real['risk_level']}), "
              f"clone {fake['synthetic_score']} ({fake['risk_level']})")
    mp3 = analyze(to_mp3(to_wav(clips["fake"][0])), "fake.mp3").json()
    check("Upload MP3 is decoded and scored", mp3.get("synthetic_score") is not None,
          f"score {mp3.get('synthetic_score')}, level {mp3.get('risk_level')}, "
          f"{mp3.get('analysis_latency_ms')} ms, {len(mp3.get('segments', []))} segments")

    silent = analyze(to_wav(np.zeros(SR * 5, np.float32)), "silent.wav").json()
    short = analyze(to_wav(clips["fake"][0][: int(SR * 0.6)]), "short.wav").json()
    check("Silent and too-short audio say Insufficient Evidence",
          silent["risk_level"] == short["risk_level"] == "INSUFFICIENT_EVIDENCE"
          and silent["synthetic_score"] is None and short["synthetic_score"] is None,
          f"silent {silent['risk_level']}, 0.6 s {short['risk_level']}")

    # ---- flagged call -> incident + held payment -> policy ------------------
    flagged = analyze(to_wav(clips["fake"][0]), "cfo.wav", context=CFO).json()
    saved = client.post(f"/api/sessions/{flagged['session_id']}/save", headers=auth(user)).json()
    tx, incident = saved["transaction"], saved["incident"]
    check("Flagged call creates an incident and a paused ₹15L payment",
          bool(tx and incident and tx["status"] == "PAUSED" and tx["amount"] == 1_500_000),
          f"{incident and incident['id']}, {tx and tx['id']} {tx and tx['status']}")

    blocked = client.post(f"/api/transactions/{tx['id']}/approve", headers=auth(user))
    verified = client.post(f"/api/transactions/{tx['id']}/verify", headers=auth(user), json={
        "method": "Callback on known number", "notes": "QA: spoke to the real CFO"})
    approved = client.post(f"/api/transactions/{tx['id']}/approve", headers=auth(user))
    check("Unverified approve is refused; verification unlocks it",
          (blocked.status_code, verified.status_code, approved.status_code) == (409, 200, 200)
          and approved.json()["status"] == "APPROVED_SIMULATED",
          f"approve {blocked.status_code} '{blocked.json().get('detail')}', verify {verified.status_code}, "
          f"approve {approved.status_code} {approved.json().get('status')}")

    # ---- live stream ------------------------------------------------------
    live = await stream(client, user, clips["fake"][0], CFO)
    levels = [w["risk_level"] for w in live["windows"]]
    check("Live stream of a cloned voice raises the risk",
          live["saved"]["session"]["risk_level"] == "HIGH" and live["saved"]["transaction"],
          f"{len(levels)} windows, {levels[0]} -> {live['saved']['session']['risk_level']}, "
          f"first score after {live['first_score_s']:.1f} s of audio, per-window "
          f"p50 {np.percentile(live['waits'], 50):.0f} ms / max {max(live['waits'])} ms")

    genuine = await stream(client, user, clips["real"][0][: 12 * SR], None)
    check("Live stream of a genuine voice stays low",
          genuine["saved"]["session"]["risk_level"] == "LOW" and not genuine["saved"]["incident"],
          f"{genuine['saved']['session']['risk_level']}, scores "
          f"{[w['synthetic_score'] for w in genuine['windows'] if w['synthetic_score'] is not None]}")

    # ---- challenge phrase ---------------------------------------------------
    async def wrong_reply(_phrase):
        return clips["real"][0][: 4 * SR]

    try:
        good = await stream(client, user, clips["real"][0][: 4 * SR], None, challenge_audio=spoken)
        check("Challenge: saying the phrase passes", good["challenge_passed"] is True,
              f"phrase '{good['phrase']}', passed={good['challenge_passed']}")
    except Exception as error:  # the synthetic reply needs internet
        check("Challenge: saying the phrase passes", False, f"not run: {type(error).__name__}")
    bad = await stream(client, user, clips["real"][0][: 4 * SR], None, challenge_audio=wrong_reply)
    check("Challenge: a wrong reply forces verification",
          bad["challenge_passed"] is False and bad["saved"]["session"]["risk_level"] == "VERIFY",
          f"passed={bad['challenge_passed']}, verdict {bad['saved']['session']['risk_level']}")

    # ---- speaker match ------------------------------------------------------
    voice, name = clips["real"]
    enrolled = client.post("/api/speakers", headers=auth(admin), data={"name": "QA Speaker", "consent": "true"},
                           files={"file": ("ref.wav", to_wav(voice[: 10 * SR]))}).json()
    who = {**CFO, "claimed_caller": "QA Speaker", "transaction_amount": 0, "urgency_claimed": False}
    same = analyze(to_wav(voice[10 * SR :]), "same.wav", context=who).json()
    other = analyze(to_wav(clips["real_other"][0]), "other.wav", context=who).json()
    client.delete(f"/api/speakers/{enrolled['id']}", headers=auth(admin))
    check("Speaker match tells the enrolled voice from another",
          same["speaker_similarity"] >= 0.68 > other["speaker_similarity"],
          f"enrolled {name}: same {same['speaker_similarity']}, different {other['speaker_similarity']}")

    # ---- records agree ------------------------------------------------------
    analytics = client.get("/api/analytics", headers=auth(user)).json()
    stored = client.get("/api/sessions", headers=auth(user)).json()
    check("Dashboard numbers match stored records",
          analytics["analyzed_calls"] == len(stored)
          and analytics["risk_distribution"]["HIGH"] == sum(s["risk_level"] == "HIGH" for s in stored),
          f"{analytics['analyzed_calls']} calls, {analytics['flagged_interactions']} flagged, "
          f"{analytics['risk_distribution']}")
    audit = client.get("/api/audit", headers=auth(analyst)).json()
    check("Audit hash chain intact", audit["chain_intact"], f"{len(audit['entries'])} entries")

    # ---- retention ----------------------------------------------------------
    created = audio_files() - before
    kept = sorted(p.name for p in DATA_DIR.iterdir())
    check("No audio left on disk", not created and not any(p.endswith(tuple(AUDIO_SUFFIXES)) for p in kept),
          f"new audio files in data dir and temp: {len(created)}; data dir holds {kept}")

    passed = sum(ok for _, ok, _ in results)
    lines = ["# QA results", "",
             f"`python -m eval.qa_check` against a running server, {datetime.now(timezone.utc):%Y-%m-%d %H:%M} UTC, "
             f"model `{health['model_version']}`. **{passed}/{len(results)} passed.**", "",
             "| Check | Result | Evidence |", "| --- | --- | --- |"]
    lines += [f"| {n} | {'PASS' if ok else 'FAIL'} | {e.replace('|', '/')} |" for n, ok, e in results]
    lines += ["", "## Still to be done by hand", "",
              "- [ ] Live microphone on the demo laptop, with consented speakers",
              "- [ ] Call-tab capture from a real browser call",
              "- [ ] Full demo on a second laptop",
              "- [ ] Over-the-air replay (play a clone through a speaker into the microphone)", ""]
    (ROOT / "docs" / "QA_RESULTS.md").write_text("\n".join(lines), encoding="utf-8")
    print(f"{passed}/{len(results)} passed -> docs/QA_RESULTS.md")


if __name__ == "__main__":
    asyncio.run(main())
