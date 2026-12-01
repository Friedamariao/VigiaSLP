"""Adaptador contractual JSON para compatibilidad con POST /reportes del Módulo E01."""

import json


def serializar_a_payload_e01(registro: dict) -> dict:
    """Transforma un registro de SQLite al esquema JSON esperado por POST /reportes (E01)."""
    return {
        "folio": registro["folio"],
        "canal": registro.get("canal", "telegram"),
        "usuario_hash": registro["user_hash"],
        "categoria": {
            "clave": registro["categoria_clave"],
            "nombre": registro["categoria_nombre"],
        },
        "descripcion": registro["descripcion"],
        "ubicacion": {
            "latitud": float(registro["latitud"]),
            "longitud": float(registro["longitud"]),
            "colonia": registro["colonia"],
            "precision": registro["precision_ubicacion"],
        },
        "fecha_incidente": registro["fecha_incidente"],
        "fecha_registro": registro["fecha_registro"],
        "estado": registro["estado"],
        "publicable_mapa": bool(registro["publicable_mapa"]),
    }


def exportar_lote_e01_json(registros: list[dict]) -> str:
    """Serializa una colección de reportes pendientes en formato JSON indentado."""
    payloads = [serializar_a_payload_e01(reg) for reg in registros]
    return json.dumps(payloads, ensure_ascii=False, indent=2)
