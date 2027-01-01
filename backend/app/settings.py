from __future__ import annotations

import os
import secrets
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


@dataclass
class Settings:
    data_dir: Path
    secret: str
    frontend_dir: Path | None
    cors_origins: tuple[str, ...] = ("http://localhost:5173", "http://127.0.0.1:5173")
    max_upload_bytes: int = 25 * 1024 * 1024
    token_hours: int = 8

    @classmethod
    def from_env(cls) -> "Settings":
        data_dir = Path(os.environ.get("VG_DATA_DIR") or ROOT / "backend" / "data")
        data_dir.mkdir(parents=True, exist_ok=True)
        secret = os.environ.get("VG_SECRET", "")
        if len(secret) < 32:
            # generated on first run and kept out of git
            key_file = data_dir / "secret.key"
            if not key_file.exists():
                key_file.write_text(secrets.token_hex(32))
            secret = key_file.read_text().strip()
        origins = os.environ.get("VG_CORS_ORIGINS")
        settings = cls(data_dir=data_dir, secret=secret, frontend_dir=ROOT / "frontend" / "dist")
        if origins:
            settings.cors_origins = tuple(o.strip() for o in origins.split(",") if o.strip() != "*")
        return settings
