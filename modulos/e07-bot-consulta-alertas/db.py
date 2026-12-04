import sqlite3

DB_NAME = "suscripciones_e07.db"

def init_db():
    with sqlite3.connect(DB_NAME) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS suscripciones (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                chat_id TEXT NOT NULL,
                lat REAL NOT NULL,
                lon REAL NOT NULL,
                radio_m INTEGER NOT NULL,
                creada_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

def crear_suscripcion(chat_id: str, lat: float, lon: float, radio_m: int) -> int:
    with sqlite3.connect(DB_NAME) as conn:
        cur = conn.execute(
            "INSERT INTO suscripciones (chat_id, lat, lon, radio_m) VALUES (?, ?, ?, ?)",
            (chat_id, lat, lon, radio_m)
        )
        return cur.lastrowid

def listar_suscripciones(chat_id: str):
    with sqlite3.connect(DB_NAME) as conn:
        conn.row_factory = sqlite3.Row
        return conn.execute(
            "SELECT id, lat, lon, radio_m, creada_en FROM suscripciones WHERE chat_id = ?",
            (chat_id,)
        ).fetchall()

def eliminar_suscripcion(sub_id: int, chat_id: str) -> bool:
    with sqlite3.connect(DB_NAME) as conn:
        cur = conn.execute(
            "DELETE FROM suscripciones WHERE id = ? AND chat_id = ?",
            (sub_id, chat_id)
        )
        return cur.rowcount > 0