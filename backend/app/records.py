"""Sessions, incidents and payments: created by the server, never trusted from the browser.

Field names follow frontend/src/types/voiceguard.ts.
"""
from __future__ import annotations

import secrets
from datetime import datetime

from fastapi import HTTPException

from .db import Database, now
from .risk import context_sensitivity, needs_verification

FLAGGED = ("HIGH", "VERIFY")


def new_id(prefix: str) -> str:
    return f"{prefix}-{secrets.token_hex(4).upper()}"


def transaction_doc(*, session_id, caller, role, beneficiary, purpose, amount, result, context,
                    reference=None) -> dict:
    moment = now()
    level = result["risk_level"]
    held = needs_verification(level, amount)
    return {
        "id": new_id("TXN"), "session_id": session_id,
        "reference": reference or new_id("SIM"), "claimed_caller": caller, "claimed_role": role,
        "beneficiary": beneficiary, "purpose": purpose, "amount": amount, "currency": "INR",
        "risk_level": level, "risk_index": result.get("risk_index"),
        "synthetic_score": result.get("synthetic_score"),
        "speaker_similarity": result.get("speaker_similarity"),
        "context_sensitivity": context_sensitivity(context) if context else
        ("CRITICAL" if amount >= 500_000 else "LOW"),
        "status": "PAUSED" if held else "ALLOWED",
        "policy_reason": ("Held until the caller is verified through a second channel."
                          if held else "Low risk and below the verification limit."),
        "verification_method": None, "verification_notes": "", "verified_at": None,
        "approved_at": None, "created_at": moment, "updated_at": moment, "is_simulated": False,
    }


def record_session(db: Database, actor: str, *, session_id, mode, title, source_label, language,
                   context, result, timeline, events, segments, duration, started_at) -> dict:
    """Store the session and, if it needs attention, its incident and held payment."""
    moment = now()
    level = result["risk_level"]
    session = {
        "id": session_id, "title": title, "mode": mode, "status": "COMPLETED", "started_at": started_at,
        "ended_at": moment, "duration_sec": duration, "source_label": source_label, "language": language,
        "model_version": result["model_version"], "audio_quality": result["audio_quality"],
        "latest_synthetic_score": result["synthetic_score"],
        "latest_speaker_similarity": result["speaker_similarity"], "risk_index": result["risk_index"],
        "risk_level": level, "recommended_action": result["recommended_action"],
        "evidence": result["evidence"], "analysis_latency_ms": result["analysis_latency_ms"],
        "context": context, "timeline": timeline, "events": events, "segments": segments,
        "audio_retained": False, "is_simulated": False,
    }
    db.put("session", session)

    transaction = incident = None
    amount = context["transaction_amount"] if context else 0
    if amount > 0 and needs_verification(level, amount):
        transaction = db.put("transaction", transaction_doc(
            session_id=session_id, caller=context["claimed_caller"], role=context["claimed_role"],
            beneficiary="Beneficiary awaiting verification", purpose=context["transaction_purpose"],
            amount=amount, result=result, context=context, reference=f"CALL-{session_id}"))

    if level in FLAGGED:
        caller = f"{context['claimed_caller']} ({context['claimed_role']})" if context else "Not specified"
        incident = db.put("incident", {
            "id": new_id(f"INC-{datetime.now().year}"), "session_id": session_id,
            "transaction_id": transaction["id"] if transaction else None,
            "title": f"{'High-risk' if level == 'HIGH' else 'Verification-required'} call — {title}",
            "claimed_caller": caller, "mode": mode, "created_at": started_at, "updated_at": moment,
            "status": "PENDING_VERIFICATION" if level == "HIGH" else "OPEN", "risk_level": level,
            "risk_index": result["risk_index"], "synthetic_score": result["synthetic_score"],
            "speaker_similarity": result["speaker_similarity"], "audio_quality": result["audio_quality"],
            "model_version": result["model_version"], "recommended_action": result["recommended_action"],
            "evidence": result["evidence"], "transaction_amount": amount or None,
            "transaction_decision": transaction["status"] if transaction else None,
            "resolution_notes": "", "assigned_to": "Unassigned",
            "risk_history": [{"timestamp": w["timestamp"], "risk_index": w["risk_index"],
                              "risk_level": w["risk_level"],
                              "reason": (w["evidence"] or ["Window evaluation"])[0]}
                             for w in timeline[-30:]],
            "audio_retained": False, "is_simulated": False,
        })

    db.audit(actor, "session.saved", session_id, f"{level} index={result['risk_index']}")
    if transaction:
        db.audit("policy", f"transaction.{transaction['status'].lower()}", transaction["id"], f"amount={amount}")
    return {"session": session, "incident": incident, "transaction": transaction}


# ---- payment state machine -----------------------------------------------

_ALLOWED_FROM = {
    "verify": ("PAUSED", "ESCALATED"),
    "approve": ("ALLOWED", "PAUSED", "VERIFIED", "ESCALATED"),
    "escalate": ("PAUSED", "VERIFIED", "ALLOWED"),
    "reject": ("ALLOWED", "PAUSED", "VERIFIED", "ESCALATED"),
}
_INCIDENT_AFTER = {"verify": "OPEN", "approve": "RESOLVED", "escalate": "ESCALATED", "reject": "RESOLVED"}


def change_transaction(db: Database, actor: str, tx_id: str, action: str, **extra) -> dict:
    with db.lock:
        tx = db.get("transaction", tx_id)
        if not tx:
            raise HTTPException(404, "Transaction not found")
        if tx["status"] not in _ALLOWED_FROM[action]:
            raise HTTPException(409, f"Cannot {action} a transaction that is {tx['status']}")
        if action == "approve" and tx["status"] != "VERIFIED" and (
                tx["status"] != "ALLOWED" or needs_verification(tx["risk_level"], tx["amount"])):
            db.audit(actor, "transaction.approve_blocked", tx_id, f"status={tx['status']}")
            raise HTTPException(409, "Approval blocked by policy: independent verification is required first.")

        moment = now()
        tx["updated_at"] = moment
        if action == "verify":
            tx.update(status="VERIFIED", verification_method=extra["method"],
                      verification_notes=extra["notes"], verified_at=moment,
                      policy_reason=f"Independent verification recorded via {extra['method']} by {actor}.")
        elif action == "approve":
            tx.update(status="APPROVED_SIMULATED", approved_at=moment)
        elif action == "escalate":
            tx.update(status="ESCALATED", policy_reason="Escalated to Security Operations.")
        else:
            tx.update(status="REJECTED", policy_reason="Rejected as a suspected impersonation attempt.")
        db.put("transaction", tx)

        for incident in db.all("incident"):
            if incident["transaction_id"] != tx_id:
                continue
            incident.update(status=_INCIDENT_AFTER[action], transaction_decision=tx["status"],
                            updated_at=moment)
            if action == "verify":
                note = f"[Verification] {extra['method']}: {extra['notes']}"
                incident["resolution_notes"] = f"{incident['resolution_notes']}\n{note}".strip()
            db.put("incident", incident)
        db.audit(actor, f"transaction.{action}", tx_id, tx["status"])
    return tx
