"""SQLite storage: metadata documents and a hash-chained audit log. No audio."""
from __future__ import annotations

import hashlib
import json
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


class Database:
    def __init__(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._db = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self._db.execute("CREATE TABLE IF NOT EXISTS docs (seq INTEGER PRIMARY KEY AUTOINCREMENT, "
                         "kind TEXT, id TEXT, data TEXT, UNIQUE(kind, id))")
        self._db.execute("CREATE TABLE IF NOT EXISTS audit (seq INTEGER PRIMARY KEY AUTOINCREMENT, "
                         "at TEXT, actor TEXT, action TEXT, target TEXT, detail TEXT, hash TEXT)")

    @property
    def lock(self) -> threading.RLock:
        """Hold this around read-check-write sequences such as approvals."""
        return self._lock

    def execute(self, sql: str, params: tuple = ()) -> list[tuple]:
        with self._lock:
            return self._db.execute(sql, params).fetchall()

    def close(self) -> None:
        self._db.close()

    def put(self, kind: str, doc: dict) -> dict:
        self.execute("INSERT INTO docs (kind, id, data) VALUES (?, ?, ?) "
                     "ON CONFLICT(kind, id) DO UPDATE SET data = excluded.data",
                     (kind, doc["id"], json.dumps(doc, ensure_ascii=False)))
        return doc

    def get(self, kind: str, doc_id: str) -> dict | None:
        rows = self.execute("SELECT data FROM docs WHERE kind = ? AND id = ?", (kind, doc_id))
        return json.loads(rows[0][0]) if rows else None

    def all(self, kind: str, limit: int = 500) -> list[dict]:
        rows = self.execute("SELECT data FROM docs WHERE kind = ? ORDER BY seq DESC LIMIT ?", (kind, limit))
        return [json.loads(r[0]) for r in rows]

    def delete(self, kind: str, doc_id: str) -> None:
        self.execute("DELETE FROM docs WHERE kind = ? AND id = ?", (kind, doc_id))

    # ---- audit -------------------------------------------------------------

    @staticmethod
    def _digest(previous: str, *fields: str) -> str:
        return hashlib.sha256(json.dumps([previous, *fields], ensure_ascii=False).encode()).hexdigest()

    def audit(self, actor: str, action: str, target: str, detail: str = "") -> None:
        with self._lock:
            last = self.execute("SELECT hash FROM audit ORDER BY seq DESC LIMIT 1")
            at = now()
            digest = self._digest(last[0][0] if last else "", at, actor, action, target, detail)
            self.execute("INSERT INTO audit (at, actor, action, target, detail, hash) VALUES (?,?,?,?,?,?)",
                         (at, actor, action, target, detail, digest))

    def audit_log(self) -> tuple[list[dict], bool]:
        """Entries (newest first) and whether every hash still matches its row."""
        previous, intact, entries = "", True, []
        rows = self.execute("SELECT seq, at, actor, action, target, detail, hash FROM audit ORDER BY seq")
        for seq, at, actor, action, target, detail, digest in rows:
            intact = intact and digest == self._digest(previous, at, actor, action, target, detail)
            previous = digest
            entries.append({"seq": seq, "at": at, "actor": actor, "action": action, "target": target,
                            "detail": detail, "hash": digest[:16]})
        return entries[::-1][:200], intact
