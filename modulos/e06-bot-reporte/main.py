"""Punto de entrada principal del Bot de Telegram VigíaSLP — Módulo E06."""

import asyncio
import logging
from telegram.ext import Application

import config
from database.api_adapter import E01ApiClient
from database.db_manager import DatabaseManager
from handlers.start_help import obtener_handlers_inicio_ayuda
from handlers.report_flow import construir_conversation_handler
from handlers.query_flow import obtener_handler_consulta

logging.basicConfig(
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
    level=logging.INFO,
)
logger = logging.getLogger(__name__)


def construir_aplicacion(
    token: str,
    db_manager: DatabaseManager,
    api_client: E01ApiClient | None = None,
) -> Application:
    """Construye y registra todos los manejadores de comandos y flujos en la Application."""
    cliente_e01 = api_client or E01ApiClient(
        config.E01_API_URL, config.E01_TIMEOUT_SEGUNDOS
    )
    app = Application.builder().token(token).build()

    for handler in obtener_handlers_inicio_ayuda():
        app.add_handler(handler)

    app.add_handler(construir_conversation_handler(db_manager, api_client=cliente_e01))
    app.add_handler(obtener_handler_consulta(db_manager, api_client=cliente_e01))

    return app


def main() -> None:
    """Inicializa la base de datos SQLite, sincroniza pendientes con E01 y arranca Polling."""
    config.validar_configuracion()

    db_manager = DatabaseManager(config.DB_PATH)
    db_manager.inicializar_bd()
    logger.info("Base de datos SQLite inicializada en: %s", config.DB_PATH)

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

    logger.info("Iniciando VigíaSLP Módulo E06 en modo Polling...")
    app = construir_aplicacion(config.TELEGRAM_BOT_TOKEN, db_manager, api_client=api_client)
    try:
        asyncio.get_event_loop()
    except RuntimeError:
        asyncio.set_event_loop(asyncio.new_event_loop())
    app.run_polling(drop_pending_updates=True)


if __name__ == "__main__":
    main()
