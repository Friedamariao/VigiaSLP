"""Gestor de base de datos relacional embebida SQLite 3 para VigíaSLP Módulo E06."""

import sqlite3
from datetime import datetime, timezone, timedelta
from pathlib import Path

import config


class DatabaseManager:
    """Administra el ciclo de vida de la base de datos SQLite y operaciones CRUD de reportes."""

    def __init__(self, db_path: str | None = None) -> None:
        self.db_path = str(db_path or config.DB_PATH)
        Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)

    def _conectar(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def inicializar_bd(self) -> None:
        """Crea la tabla reportes si aún no existe y asegura columnas de integración E01."""
        ddl = """
        CREATE TABLE IF NOT EXISTS reportes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            folio TEXT UNIQUE NOT NULL,
            folio_e01 TEXT,
            user_hash TEXT NOT NULL,
            canal TEXT NOT NULL DEFAULT 'telegram',
            categoria_clave TEXT NOT NULL,
            categoria_nombre TEXT NOT NULL,
            descripcion TEXT NOT NULL,
            latitud REAL NOT NULL,
            longitud REAL NOT NULL,
            colonia TEXT NOT NULL,
            precision_ubicacion TEXT NOT NULL,
            fecha_incidente TEXT NOT NULL,
            fecha_registro TEXT NOT NULL,
            estado TEXT NOT NULL DEFAULT 'Recibido - Pendiente de validación',
            publicable_mapa INTEGER NOT NULL DEFAULT 1,
            sincronizado_e01 INTEGER NOT NULL DEFAULT 0
        );
        """
        with self._conectar() as conn:
            conn.execute(ddl)
            columnas = {
                row["name"]
                for row in conn.execute("PRAGMA table_info(reportes);").fetchall()
            }
            if "folio_e01" not in columnas:
                conn.execute("ALTER TABLE reportes ADD COLUMN folio_e01 TEXT;")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_reportes_folio ON reportes(folio);")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_reportes_folio_e01 ON reportes(folio_e01);")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_reportes_user ON reportes(user_hash);")
            conn.commit()

    def insertar_reporte(self, datos: dict) -> dict:
        """Inserta un reporte validado y asigna su folio consecutivo VSLP-TG-XXXX."""
        tz_slp = timezone(timedelta(hours=-6))
        ahora_iso = datetime.now(tz_slp).isoformat(timespec="seconds")

        with self._conectar() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT COALESCE(MAX(id), 0) + 1 FROM reportes;")
            siguiente_id = int(cursor.fetchone()[0])
            folio = f"VSLP-TG-{siguiente_id:04d}"

            publicable_int = 1 if datos.get("publicable_mapa", True) else 0

            cursor.execute(
                """
                INSERT INTO reportes (
                    folio, user_hash, canal, categoria_clave, categoria_nombre,
                    descripcion, latitud, longitud, colonia, precision_ubicacion,
                    fecha_incidente, fecha_registro, estado, publicable_mapa, sincronizado_e01
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0);
                """,
                (
                    folio,
                    datos["user_hash"],
                    config.CANAL_ORIGEN,
                    datos["categoria_clave"],
                    datos["categoria_nombre"],
                    datos["descripcion"],
                    float(datos["latitud"]),
                    float(datos["longitud"]),
                    datos["colonia"],
                    datos["precision_ubicacion"],
                    datos["fecha_incidente"],
                    ahora_iso,
                    config.ESTADO_INICIAL_REPORTE,
                    publicable_int,
                ),
            )
            conn.commit()

        return self.buscar_por_folio(folio)  # type: ignore[return-value]

    def marcar_sincronizado(
        self,
        folio_local: str,
        folio_e01: str | None = None,
        estado: str | None = None,
    ) -> dict | None:
        """Registra el folio oficial E01 (VS-...) y actualiza el estado de sincronización."""
        folio_limpio = folio_local.strip().upper()
        folio_remoto = folio_e01.strip().upper() if folio_e01 else None
        with self._conectar() as conn:
            if estado is not None:
                conn.execute(
                    """
                    UPDATE reportes
                    SET sincronizado_e01 = 1,
                        folio_e01 = COALESCE(?, folio_e01),
                        estado = ?
                    WHERE folio = ?;
                    """,
                    (folio_remoto, estado, folio_limpio),
                )
            else:
                conn.execute(
                    """
                    UPDATE reportes
                    SET sincronizado_e01 = 1,
                        folio_e01 = COALESCE(?, folio_e01)
                    WHERE folio = ?;
                    """,
                    (folio_remoto, folio_limpio),
                )
            conn.commit()
        return self.buscar_por_folio(folio_limpio)

    def buscar_por_folio(self, folio: str) -> dict | None:
        """Consulta un reporte por su folio local (VSLP-TG-XXXX) o folio E01 (VS-...)."""
        folio_limpio = folio.strip().upper()
        with self._conectar() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT * FROM reportes WHERE folio = ? OR folio_e01 = ?;",
                (folio_limpio, folio_limpio),
            )
            fila = cursor.fetchone()
            return dict(fila) if fila else None

    def obtener_ultimo_reporte_usuario(self, user_hash: str) -> dict | None:
        """Recupera el último reporte emitido por un hash de usuario (para anti-spam)."""
        with self._conectar() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT * FROM reportes WHERE user_hash = ? ORDER BY id DESC LIMIT 1;",
                (user_hash,),
            )
            fila = cursor.fetchone()
            return dict(fila) if fila else None

    def obtener_pendientes_sincronizacion(self) -> list[dict]:
        """Lista todos los reportes locales aún no enviados a la API central E01."""
        with self._conectar() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT * FROM reportes WHERE sincronizado_e01 = 0 ORDER BY id ASC;"
            )
            return [dict(fila) for fila in cursor.fetchall()]
