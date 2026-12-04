"""Manejadores del Módulo E07 integrados en el Bot Unificado VigíaSLP (Consultas y Alertas)."""

from __future__ import annotations

import inspect
import logging
from typing import Any

from telegram import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    KeyboardButton,
    ReplyKeyboardMarkup,
    ReplyKeyboardRemove,
    Update,
)
from telegram.ext import (
    CallbackQueryHandler,
    CommandHandler,
    ContextTypes,
    ConversationHandler,
    MessageHandler,
    filters,
)

import config
from database.api_adapter import E01ApiClient
from database.db_manager import DatabaseManager
from services.classifier_service import cargar_catalogo, obtener_categoria_por_clave
from services.geo_service import (
    cargar_colonias,
    obtener_colonia_mas_cercana,
    obtener_colonia_por_id,
    validar_bounding_box_slp,
)

logger = logging.getLogger(__name__)

# Estados exclusivos del flujo /alertas (sin colisión con los estados 0..8 de report_flow)
ALERTA_ESPERANDO_UBICACION, ALERTA_SELECCIONANDO_COLONIA, ALERTA_ESPERANDO_RADIO = range(10, 13)

COLONIAS_POR_PAGINA = 6
KEY_TMP_ALERTA = "alerta_tmp"


def _construir_teclado_colonias_alerta(pagina: int = 0) -> InlineKeyboardMarkup:
    """Genera el teclado paginado de colonias de SLP para suscripciones /alertas."""
    colonias = cargar_colonias()
    total_paginas = max(1, (len(colonias) + COLONIAS_POR_PAGINA - 1) // COLONIAS_POR_PAGINA)
    pagina = max(0, min(pagina, total_paginas - 1))

    inicio = pagina * COLONIAS_POR_PAGINA
    fin = inicio + COLONIAS_POR_PAGINA
    bloque = colonias[inicio:fin]

    filas: list[list[InlineKeyboardButton]] = []
    for i in range(0, len(bloque), 2):
        fila = [
            InlineKeyboardButton(
                col["nombre"], callback_data=f"alerta_col_{col['id']}"
            )
            for col in bloque[i : i + 2]
        ]
        filas.append(fila)

    nav: list[InlineKeyboardButton] = []
    if pagina > 0:
        nav.append(
            InlineKeyboardButton("⬅️ Anterior", callback_data=f"alerta_colpage_{pagina - 1}")
        )
    nav.append(
        InlineKeyboardButton(
            f"Página {pagina + 1}/{total_paginas}", callback_data=f"alerta_colpage_{pagina}"
        )
    )
    if pagina < total_paginas - 1:
        nav.append(
            InlineKeyboardButton("Siguiente ➡️", callback_data=f"alerta_colpage_{pagina + 1}")
        )
    filas.append(nav)
    return InlineKeyboardMarkup(filas)


def _teclado_radios() -> InlineKeyboardMarkup:
    """Genera los botones de radio permitidos para suscripción de alertas (250, 500, 1000 m)."""
    return InlineKeyboardMarkup(
        [
            [
                InlineKeyboardButton(f"{r} m", callback_data=f"alerta_radio_{r}")
                for r in config.RADIOS_ALERTA_PERMITIDOS
            ]
        ]
    )


def _extraer_chat_id(update: Update) -> str:
    """Obtiene el chat_id en texto desde effective_chat o callback_query.message."""
    if getattr(update, "effective_chat", None) and getattr(update.effective_chat, "id", None) is not None:
        return str(update.effective_chat.id)
    query = getattr(update, "callback_query", None)
    if query and getattr(query, "message", None) and getattr(query.message, "chat_id", None) is not None:
        return str(query.message.chat_id)
    if getattr(update, "effective_user", None) and getattr(update.effective_user, "id", None) is not None:
        return str(update.effective_user.id)
    return ""


async def notificar_suscriptores_zona(
    bot: Any,
    db_manager: DatabaseManager,
    registro: dict[str, Any],
    chat_id_reportante: str | None = None,
) -> int:
    """Despacha alertas anónimas en tiempo real (E06 -> E07) a chats suscritos en la zona."""
    if not registro.get("publicable_mapa"):
        return 0
    if str(registro.get("categoria_clave", "")).upper() == "VFS":
        return 0
    if bot is None or not callable(getattr(bot, "send_message", None)):
        return 0

    lat = float(registro["latitud"])
    lon = float(registro["longitud"])
    coincidencias = db_manager.obtener_suscripciones_cercanas(
        lat, lon, excluir_chat_id=chat_id_reportante
    )
    if not coincidencias:
        return 0

    # Evitar notificaciones duplicadas si un chat tiene varias zonas superpuestas
    mejor_por_chat: dict[str, dict[str, Any]] = {}
    for sub in coincidencias:
        cid = str(sub["chat_id"])
        actual = mejor_por_chat.get(cid)
        if actual is None or sub["distancia_m"] < actual["distancia_m"]:
            mejor_por_chat[cid] = sub

    folio_mostrar = registro.get("folio_e01") or registro["folio"]
    fecha_mostrar = str(registro.get("fecha_incidente", ""))[:16].replace("T", " ")
    enviadas = 0

    for cid, sub in mejor_por_chat.items():
        mensaje = (
            "🔔 *Alerta de Nuevo Incidente en tu Zona Suscrita*\n\n"
            f"• *Suscripción:* #{sub['id']} — {sub['colonia']} (radio {sub['radio_m']} m)\n"
            f"• *Categoría:* {registro['categoria_nombre']} (`{registro['categoria_clave']}`)\n"
            f"• *Colonia aproximada:* {registro['colonia']}\n"
            f"• *Ubicación aproximada:* `{round(lat, 3)}, {round(lon, 3)}`\n"
            f"• *Fecha del hecho:* {fecha_mostrar}\n"
            f"• *Folio:* `{folio_mostrar}`\n\n"
            f"{config.AVISO_LEGAL_INFORMATIVO}"
        )
        try:
            chat_destino: int | str = int(cid) if cid.lstrip("-").isdigit() else cid
            res = bot.send_message(
                chat_id=chat_destino,
                text=mensaje,
                parse_mode="Markdown",
            )
            if inspect.isawaitable(res):
                await res
            enviadas += 1
        except Exception as exc:  # pragma: no cover - red/bloqueo Telegram
            logger.warning("No se pudo enviar alerta de zona al chat %s: %s", cid, exc)

    return enviadas


def obtener_handler_delitos(api_client: E01ApiClient | None = None) -> CommandHandler:
    """Construye el CommandHandler de /delitos (API E01 con respaldo al catálogo local)."""
    cliente_e01 = api_client or E01ApiClient(
        config.E01_API_URL, config.E01_TIMEOUT_SEGUNDOS
    )

    async def delitos_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
        if not update.message:
            return

        items: list[dict[str, Any]] = []
        origen = "API Central E01"
        if cliente_e01.habilitado:
            items = cliente_e01.obtener_catalogo_delitos()

        if not items:
            origen = "Catálogo local VigíaSLP"
            catalogo_local = cargar_catalogo()
            items = [
                {
                    "clave": clave,
                    "nombre": info["nombre"],
                    "publicacion": "punto" if info.get("publicable_mapa", True) and clave != "VFS" else "no",
                }
                for clave, info in catalogo_local.items()
            ]

        lineas = [f"📋 *Catálogo de Tipos de Delito VigíaSLP* _({origen})_\n"]
        for d in items:
            clave = str(d.get("clave", "")).upper()
            nombre = str(d.get("nombre", ""))
            no_publicable = clave == "VFS" or d.get("publicacion") == "no" or d.get("publicable_mapa") is False
            if no_publicable:
                lineas.append(
                    f"• *{clave}* — {nombre} _(No publicable en mapa; se canaliza al 911/089)_"
                )
            else:
                lineas.append(f"• *{clave}* — {nombre}")

        lineas.append(f"\n{config.AVISO_LEGAL_INFORMATIVO}")
        await update.message.reply_text("\n".join(lineas), parse_mode="Markdown")

    return CommandHandler("delitos", delitos_command)


def construir_conversation_handler_alertas(
    db_manager: DatabaseManager,
) -> ConversationHandler:
    """Construye el ConversationHandler de /alertas para suscripción por zona (E07)."""

    async def iniciar_alerta(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
        if not update.message:
            return ConversationHandler.END

        context.user_data.pop(KEY_TMP_ALERTA, None)

        teclado_gps = ReplyKeyboardMarkup(
            [[KeyboardButton("📍 Enviar mi ubicación para alerta", request_location=True)]],
            resize_keyboard=True,
            one_time_keyboard=True,
        )
        await update.message.reply_text(
            "🔔 *Nueva Suscripción de Alertas por Zona (E07)*\n\n"
            "Comparte un *pin de ubicación GPS* dentro de San Luis Potosí capital usando "
            "el botón de abajo, o elige una colonia manualmente.\n"
            "_(Puedes cancelar en cualquier momento con /cancelar)_",
            reply_markup=teclado_gps,
            parse_mode="Markdown",
        )
        await update.message.reply_text(
            "¿Prefieres monitorear una colonia del catálogo oficial?",
            reply_markup=InlineKeyboardMarkup(
                [
                    [
                        InlineKeyboardButton(
                            "🏘️ Elegir colonia manualmente",
                            callback_data="alerta_ubic_manual",
                        )
                    ]
                ]
            ),
        )
        return ALERTA_ESPERANDO_UBICACION

    async def recibir_ubicacion_alerta(
        update: Update, context: ContextTypes.DEFAULT_TYPE
    ) -> int:
        if not update.message or not update.message.location:
            return ALERTA_ESPERANDO_UBICACION

        lat = float(update.message.location.latitude)
        lon = float(update.message.location.longitude)

        if not validar_bounding_box_slp(lat, lon):
            await update.message.reply_text(
                "🚫 La ubicación enviada está *fuera de San Luis Potosí capital*.\n"
                "Envía un pin dentro de la capital o elige una colonia manualmente.",
                parse_mode="Markdown",
                reply_markup=InlineKeyboardMarkup(
                    [
                        [
                            InlineKeyboardButton(
                                "🏘️ Elegir colonia manualmente",
                                callback_data="alerta_ubic_manual",
                            )
                        ]
                    ]
                ),
            )
            return ALERTA_ESPERANDO_UBICACION

        colonia, dist_km = obtener_colonia_mas_cercana(lat, lon)
        context.user_data[KEY_TMP_ALERTA] = {
            "lat": lat,
            "lon": lon,
            "colonia": colonia["nombre"],
        }

        await update.message.reply_text(
            f"✅ Ubicación recibida cerca de *{colonia['nombre']}* (~{dist_km:.2f} km).",
            reply_markup=ReplyKeyboardRemove(),
            parse_mode="Markdown",
        )
        await update.message.reply_text(
            "📏 Ahora selecciona el *radio de monitoreo* para recibir alertas:",
            reply_markup=_teclado_radios(),
            parse_mode="Markdown",
        )
        return ALERTA_ESPERANDO_RADIO

    async def abrir_colonias_alerta(
        update: Update, context: ContextTypes.DEFAULT_TYPE
    ) -> int:
        query = update.callback_query
        if not query:
            return ALERTA_ESPERANDO_UBICACION
        await query.answer()
        await query.edit_message_text(
            "🏘️ Selecciona la *colonia de San Luis Potosí* que deseas monitorear:",
            reply_markup=_construir_teclado_colonias_alerta(0),
            parse_mode="Markdown",
        )
        return ALERTA_SELECCIONANDO_COLONIA

    async def paginar_colonias_alerta(
        update: Update, context: ContextTypes.DEFAULT_TYPE
    ) -> int:
        query = update.callback_query
        if not query or not query.data:
            return ALERTA_SELECCIONANDO_COLONIA
        await query.answer()
        pagina = int(query.data.split("_")[-1])
        await query.edit_message_reply_markup(
            reply_markup=_construir_teclado_colonias_alerta(pagina)
        )
        return ALERTA_SELECCIONANDO_COLONIA

    async def seleccionar_colonia_alerta(
        update: Update, context: ContextTypes.DEFAULT_TYPE
    ) -> int:
        query = update.callback_query
        if not query or not query.data:
            return ALERTA_SELECCIONANDO_COLONIA
        await query.answer()

        colonia_id = query.data.replace("alerta_col_", "", 1)
        colonia = obtener_colonia_por_id(colonia_id)
        if not colonia:
            await query.edit_message_text(
                "⚠️ Colonia no encontrada. Selecciona una opción válida:",
                reply_markup=_construir_teclado_colonias_alerta(0),
            )
            return ALERTA_SELECCIONANDO_COLONIA

        context.user_data[KEY_TMP_ALERTA] = {
            "lat": float(colonia["lat"]),
            "lon": float(colonia["lon"]),
            "colonia": colonia["nombre"],
        }
        await query.edit_message_text(
            f"📍 Colonia seleccionada: *{colonia['nombre']}*.\n\n"
            "📏 Ahora elige el *radio de monitoreo*:",
            reply_markup=_teclado_radios(),
            parse_mode="Markdown",
        )
        return ALERTA_ESPERANDO_RADIO

    async def recibir_radio_alerta(
        update: Update, context: ContextTypes.DEFAULT_TYPE
    ) -> int:
        query = update.callback_query
        if not query or not query.data:
            return ALERTA_ESPERANDO_RADIO
        await query.answer()

        radio = int(query.data.split("_")[-1])
        if radio not in config.RADIOS_ALERTA_PERMITIDOS:
            await query.edit_message_text(
                "⚠️ Radio inválido. Selecciona una opción permitida:",
                reply_markup=_teclado_radios(),
            )
            return ALERTA_ESPERANDO_RADIO

        datos = context.user_data.pop(KEY_TMP_ALERTA, None)
        if not datos:
            await query.edit_message_text(
                "⚠️ Tu sesión de alerta expiró. Envía /alertas para configurar nuevamente."
            )
            return ConversationHandler.END

        chat_id = _extraer_chat_id(update)
        sub = db_manager.crear_suscripcion(
            chat_id=chat_id,
            lat=datos["lat"],
            lon=datos["lon"],
            radio_m=radio,
            colonia=datos["colonia"],
        )
        await query.edit_message_text(
            f"✅ *Suscripción #{sub['id']} registrada*\n\n"
            f"• *Zona:* {sub['colonia']}\n"
            f"• *Ubicación aproximada:* `{round(sub['lat'], 3)}, {round(sub['lon'], 3)}`\n"
            f"• *Radio:* *{sub['radio_m']} metros*\n\n"
            f"Recibirás avisos automáticos cuando se registren incidentes cercanos, "
            f"o puedes consultar manualmente con /novedades.\n"
            f"Para eliminarla usa `/baja {sub['id']}`.\n\n"
            f"{config.AVISO_LEGAL_INFORMATIVO}",
            parse_mode="Markdown",
        )
        return ConversationHandler.END

    async def cancelar_alerta(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
        context.user_data.pop(KEY_TMP_ALERTA, None)
        if update.message:
            await update.message.reply_text(
                "🛑 Configuración de alerta cancelada.",
                reply_markup=ReplyKeyboardRemove(),
            )
        return ConversationHandler.END

    async def interrumpir_para_reporte(
        update: Update, context: ContextTypes.DEFAULT_TYPE
    ) -> int:
        context.user_data.pop(KEY_TMP_ALERTA, None)
        if update.message:
            await update.message.reply_text(
                "🛑 Se canceló la configuración de alerta en curso.\n"
                "Envía /reportar nuevamente para iniciar tu reporte ciudadano.",
                reply_markup=ReplyKeyboardRemove(),
            )
        return ConversationHandler.END

    async def timeout_alerta(update: Update, context: ContextTypes.DEFAULT_TYPE) -> int:
        context.user_data.pop(KEY_TMP_ALERTA, None)
        if update and update.effective_message:
            await update.effective_message.reply_text(
                "⏱️ Sesión de alertas expirada por inactividad (10 minutos). "
                "Usa /alertas para iniciar nuevamente.",
                reply_markup=ReplyKeyboardRemove(),
            )
        return ConversationHandler.END

    return ConversationHandler(
        entry_points=[CommandHandler("alertas", iniciar_alerta)],
        states={
            ALERTA_ESPERANDO_UBICACION: [
                MessageHandler(filters.LOCATION, recibir_ubicacion_alerta),
                CallbackQueryHandler(abrir_colonias_alerta, pattern=r"^alerta_ubic_manual$"),
            ],
            ALERTA_SELECCIONANDO_COLONIA: [
                CallbackQueryHandler(paginar_colonias_alerta, pattern=r"^alerta_colpage_\d+$"),
                CallbackQueryHandler(seleccionar_colonia_alerta, pattern=r"^alerta_col_col_\d+$"),
            ],
            ALERTA_ESPERANDO_RADIO: [
                CallbackQueryHandler(recibir_radio_alerta, pattern=r"^alerta_radio_\d+$"),
            ],
            ConversationHandler.TIMEOUT: [
                MessageHandler(filters.ALL, timeout_alerta),
                CallbackQueryHandler(timeout_alerta),
            ],
        },
        fallbacks=[
            CommandHandler("cancelar", cancelar_alerta),
            CommandHandler("reportar", interrumpir_para_reporte),
        ],
        conversation_timeout=config.CONVERSATION_TIMEOUT_SECONDS,
        allow_reentry=True,
    )


def obtener_handler_mis_alertas(db_manager: DatabaseManager) -> CommandHandler:
    """Construye el CommandHandler de /misalertas para listar zonas suscritas."""

    async def mis_alertas_command(
        update: Update, context: ContextTypes.DEFAULT_TYPE
    ) -> None:
        if not update.message:
            return
        chat_id = _extraer_chat_id(update)
        subs = db_manager.listar_suscripciones(chat_id)
        if not subs:
            await update.message.reply_text(
                "🔔 No tienes suscripciones activas. Usa /alertas para registrar una zona."
            )
            return

        lineas = ["🔔 *Tus zonas suscritas:*\n"]
        for s in subs:
            lineas.append(
                f"• *ID #{s['id']}* — {s['colonia']} | "
                f"Zona aprox: `{round(s['lat'], 3)}, {round(s['lon'], 3)}` | "
                f"Radio: *{s['radio_m']} m*"
            )
        lineas.append("\nUsa /novedades para revisar reportes recientes o `/baja <ID>` para eliminar una suscripción.")
        await update.message.reply_text("\n".join(lineas), parse_mode="Markdown")

    return CommandHandler("misalertas", mis_alertas_command)


def obtener_handler_baja_alerta(db_manager: DatabaseManager) -> CommandHandler:
    """Construye el CommandHandler de /baja <id> para eliminar una suscripción."""

    async def baja_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
        if not update.message:
            return
        if not context.args or not context.args[0].isdigit():
            await update.message.reply_text(
                "Uso correcto: `/baja <ID>` (ejemplo: `/baja 1`).\n"
                "Revisa tus IDs activos con /misalertas.",
                parse_mode="Markdown",
            )
            return

        sub_id = int(context.args[0])
        chat_id = _extraer_chat_id(update)
        if db_manager.eliminar_suscripcion(sub_id, chat_id):
            await update.message.reply_text(
                f"🗑️ Suscripción *#{sub_id}* eliminada correctamente.",
                parse_mode="Markdown",
            )
        else:
            await update.message.reply_text(
                f"⚠️ No se encontró la suscripción *#{sub_id}* en tu cuenta.",
                parse_mode="Markdown",
            )

    return CommandHandler("baja", baja_command)


def obtener_handler_novedades(
    db_manager: DatabaseManager,
    api_client: E01ApiClient | None = None,
) -> CommandHandler:
    """Construye el CommandHandler de /novedades (API E01 /reportes/radio + fallback SQLite)."""
    cliente_e01 = api_client or E01ApiClient(
        config.E01_API_URL, config.E01_TIMEOUT_SEGUNDOS
    )

    async def novedades_command(
        update: Update, context: ContextTypes.DEFAULT_TYPE
    ) -> None:
        if not update.message:
            return
        chat_id = _extraer_chat_id(update)
        subs = db_manager.listar_suscripciones(chat_id)
        if not subs:
            await update.message.reply_text(
                "📢 No tienes zonas suscritas. Usa /alertas para configurar una zona primero."
            )
            return

        lineas = ["📢 *Novedades en tus zonas suscritas:*\n"]
        uso_fallback_local = False

        for s in subs:
            remoto = (
                cliente_e01.consultar_reportes_radio(
                    lat=s["lat"], lon=s["lon"], metros=s["radio_m"]
                )
                if cliente_e01.habilitado
                else None
            )

            if remoto is not None:
                reportes = remoto["datos"]
                total = remoto["total"]
                etiqueta_fuente = "API Central E01"
            else:
                uso_fallback_local = True
                reportes, total = db_manager.buscar_reportes_en_radio(
                    lat=s["lat"], lon=s["lon"], metros=s["radio_m"]
                )
                etiqueta_fuente = "Registro local"

            lineas.append(
                f"📍 *Zona #{s['id']} — {s['colonia']} (radio {s['radio_m']} m):* "
                f"*{total}* reporte(s) _({etiqueta_fuente})_"
            )
            if not reportes:
                lineas.append("   • Sin reportes recientes en este radio.")
                continue

            for r in reportes[:5]:
                clave = str(r.get("tipo", "")).upper()
                cat = obtener_categoria_por_clave(clave) if clave else None
                tipo_nombre = r.get("tipo_nombre") or (
                    f"{cat['nombre']} ({clave})" if cat else (clave or "Incidente")
                )
                fecha = str(r.get("fecha_hecho", ""))[:10]
                folio = r.get("folio")
                sufijo_folio = f" · `{folio}`" if folio else ""
                lineas.append(f"   • {tipo_nombre} ({fecha}){sufijo_folio}")

        if uso_fallback_local and cliente_e01.habilitado:
            lineas.append(
                "\nℹ️ _La API central E01 no respondió en este momento; se mostraron registros locales._"
            )
        lineas.append(f"\n{config.AVISO_LEGAL_INFORMATIVO}")
        await update.message.reply_text("\n".join(lineas), parse_mode="Markdown")

    return CommandHandler("novedades", novedades_command)


def obtener_handlers_alertas_consulta(
    db_manager: DatabaseManager,
    api_client: E01ApiClient | None = None,
) -> list[CommandHandler]:
    """Retorna todos los CommandHandlers de consulta y gestión de alertas (Módulo E07)."""
    return [
        obtener_handler_delitos(api_client=api_client),
        obtener_handler_mis_alertas(db_manager),
        obtener_handler_baja_alerta(db_manager),
        obtener_handler_novedades(db_manager, api_client=api_client),
    ]
