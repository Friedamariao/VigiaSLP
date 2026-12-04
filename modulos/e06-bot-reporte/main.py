"""Punto de entrada principal del Bot Unificado de Telegram VigíaSLP — Módulos E06 + E07."""

import asyncio
import logging
from telegram import BotCommand
from telegram.ext import Application

import config
from database.api_adapter import E01ApiClient
from database.db_manager import DatabaseManager
from handlers.alerts_flow import (
    construir_conversation_handler_alertas,
    obtener_handlers_alertas_consulta,
)
from handlers.query_flow import obtener_handler_consulta
from handlers.report_flow import construir_conversation_handler
from handlers.start_help import obtener_handlers_inicio_ayuda

logging.basicConfig(
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    level=logging.INFO,
)
logger = logging.getLogger(__name__)

COMANDOS_TELEGRAM: list[BotCommand] = [
    BotCommand("start", "Bienvenida y menú principal"),
    BotCommand("reportar", "Registrar un nuevo reporte ciudadano (E06)"),
    BotCommand("mireporte", "Consultar estado de un folio (E06)"),
    BotCommand("alertas", "Suscribirte a alertas por zona (E07)"),
    BotCommand("misalertas", "Ver tus zonas suscritas (E07)"),
    BotCommand("novedades", "Ver reportes recientes en tus zonas (E07)"),
    BotCommand("baja", "Eliminar una suscripción por ID (E07)"),
    BotCommand("delitos", "Consultar catálogo de tipos de delito (E07)"),
    BotCommand("cancelar", "Cancelar operación en curso"),
    BotCommand("ayuda", "Guía rápida y líneas de emergencia"),
]


async def _registrar_menu_comandos(application: Application) -> None:
    """Publica el menú de comandos unificado E06 + E07 en el cliente de Telegram."""
    try:
        await application.bot.set_my_commands(COMANDOS_TELEGRAM)
    except Exception as exc:  # pragma: no cover - red/offline
        logger.warning("No se pudo registrar el menú de comandos en Telegram: %s", exc)


def construir_aplicacion(
    token: str,
    db_manager: DatabaseManager,
    api_client: E01ApiClient | None = None,
) -> Application:
    """Construye y registra todos los manejadores unificados (E06 + E07) en la Application."""
    cliente_e01 = api_client or E01ApiClient(
        config.E01_API_URL, config.E01_TIMEOUT_SEGUNDOS
    )
    app = Application.builder().token(token).post_init(_registrar_menu_comandos).build()

    # Menú general (/start, /ayuda)
    for handler in obtener_handlers_inicio_ayuda():
        app.add_handler(handler)

    # Flujos de Reporte Ciudadano (Módulo E06)
    app.add_handler(construir_conversation_handler(db_manager, api_client=cliente_e01))
    app.add_handler(obtener_handler_consulta(db_manager, api_client=cliente_e01))

    # Flujos de Consulta y Alertas por Zona (Módulo E07)
    app.add_handler(construir_conversation_handler_alertas(db_manager))
    for handler in obtener_handlers_alertas_consulta(db_manager, api_client=cliente_e01):
        app.add_handler(handler)

    return app


def main() -> None:
    """Inicializa la base SQLite unificada, sincroniza pendientes con E01 y arranca Polling."""
    config.validar_configuracion()

    db_manager = DatabaseManager(config.DB_PATH)
    db_manager.inicializar_bd()
    logger.info("Base de datos SQLite unificada (E06+E07) inicializada en: %s", config.DB_PATH)

    api_client = E01ApiClient(config.E01_API_URL, config.E01_TIMEOUT_SEGUNDOS)
    if api_client.habilitado:
        if api_client.verificar_salud():
            enviados = api_client.sincronizar_pendientes(db_manager)
            logger.info(
                "Conectado a API E01 (%s). Reportes pendientes sincronizados: %d",
                config.E01_API_URL,
                enviados,
            )
        else:
            logger.warning(
                "API E01 configurada (%s) pero no responde; operando en modo autónomo SQLite.",
                config.E01_API_URL,
            )

    logger.info("Iniciando Bot Unificado VigíaSLP (Módulos E06 + E07) en modo Polling...")
    app = construir_aplicacion(config.TELEGRAM_BOT_TOKEN, db_manager, api_client=api_client)
    try:
        asyncio.get_event_loop()
    except RuntimeError:
        asyncio.set_event_loop(asyncio.new_event_loop())
    app.run_polling(drop_pending_updates=True)


if __name__ == "__main__":
    main()
