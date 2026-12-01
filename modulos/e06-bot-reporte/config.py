"""Configuración centralizada del Módulo E06 mediante variables de entorno."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass


def _normalizar_url_e01(raw_url: str) -> str:
    """Normaliza la URL base de la API E01 asegurando el prefijo /api/v1."""
    url = raw_url.strip().rstrip("/")
    if not url:
        return ""
    if not url.endswith("/api/v1"):
        url = f"{url}/api/v1"
    return url


@dataclass(frozen=True)
class AppConfig:
    """Parámetros de ejecución para el Bot de Telegram VigíaSLP (Módulo E06)."""

    telegram_bot_token: str
    telegram_hash_salt: str
    sqlite_db_path: Path
    colonias_json_path: Path
    e01_api_url: str
    e01_timeout_segundos: float
    cooldown_segundos: int
    conversation_timeout_segundos: int

    @classmethod
    def from_env(cls, require_bot_token: bool = True) -> "AppConfig":
        """Carga y valida la configuración desde variables de entorno (.env)."""
        token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
        if require_bot_token and not token:
            raise RuntimeError(
                "Falta la variable de entorno TELEGRAM_BOT_TOKEN. "
                "Configúrala en el archivo .env antes de iniciar el bot."
            )

        salt = os.environ.get(
            "TELEGRAM_HASH_SALT", "vigiaslp_e06_default_salt_2026"
        ).strip()
        if len(salt) < 8:
            raise RuntimeError(
                "TELEGRAM_HASH_SALT debe tener al menos 8 caracteres."
            )

        db_path = Path(
            os.environ.get("SQLITE_DB_PATH", "data/vigiaslp_e06.db").strip()
        )
        colonias_path = Path(
            os.environ.get("COLONIAS_JSON_PATH", "data/colonias_slp.json").strip()
        )
        e01_url = _normalizar_url_e01(os.environ.get("E01_API_URL", ""))
        e01_timeout = float(
            os.environ.get("E01_TIMEOUT_SEGUNDOS", "5.0").strip()
        )
        cooldown = int(os.environ.get("COOLDOWN_SEGUNDOS", "30").strip())
        timeout = int(
            os.environ.get("CONVERSATION_TIMEOUT_SEGUNDOS", "600").strip()
        )

        return cls(
            telegram_bot_token=token,
            telegram_hash_salt=salt,
            sqlite_db_path=db_path,
            colonias_json_path=colonias_path,
            e01_api_url=e01_url,
            e01_timeout_segundos=e01_timeout,
            cooldown_segundos=cooldown,
            conversation_timeout_segundos=timeout,
        )
