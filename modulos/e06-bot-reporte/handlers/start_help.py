"""Manejadores de /start y /ayuda (RF-06.1)."""

from telegram import Update
from telegram.ext import CommandHandler, ContextTypes


async def start_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Envía el mensaje de bienvenida, aviso de privacidad y líneas de emergencia."""
    if not update.message:
        return

    mensaje = (
        "👋 *Bienvenido a VigíaSLP (Módulo Ciudadano Telegram)*\n\n"
        "Esta herramienta te permite reportar incidentes de seguridad en la capital de "
        "San Luis Potosí de manera rápida y anónima.\n\n"
        "🔒 *Aviso de Privacidad:*\n"
        "No almacenamos tu nombre, alias ni número telefónico. Tu identificador de Telegram "
        "se transforma mediante un hash criptográfico irreversible (SHA-256 con sal).\n\n"
        "🚨 *¿Es una emergencia en curso?*\n"
        "• Llama de inmediato al *911* (Emergencias)\n"
        "• O marca al *089* (Denuncia Anónima)\n\n"
        "📌 *Comandos disponibles:*\n"
        "• /reportar — Iniciar un nuevo reporte ciudadano\n"
        "• /mireporte — Consultar el estado de un folio existente\n"
        "• /cancelar — Cancelar el reporte en curso\n"
        "• /ayuda — Ver guía de uso y números de atención"
    )
    await update.message.reply_text(mensaje, parse_mode="Markdown")


async def help_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Envía la guía detallada de comandos y alcance territorial."""
    if not update.message:
        return

    mensaje = (
        "ℹ️ *Guía Rápida de VigíaSLP*\n\n"
        "1️⃣ Envía /reportar para comenzar.\n"
        "2️⃣ Comparte tu *ubicación GPS* o selecciona tu *colonia* de la lista de SLP capital.\n"
        "3️⃣ Describe brevemente lo ocurrido y confirma la categoría sugerida.\n"
        "4️⃣ Indica cuándo sucedió el incidente y confirma el resumen.\n"
        "5️⃣ Recibirás un *folio único* (ejemplo: `VSLP-TG-0001`) para dar seguimiento con "
        "`/mireporte VSLP-TG-0001`.\n\n"
        "⏱️ Por seguridad, las sesiones inactivas expiran automáticamente tras 10 minutos."
    )
    await update.message.reply_text(mensaje, parse_mode="Markdown")


def obtener_handlers_inicio_ayuda() -> list[CommandHandler]:
    """Retorna la lista de CommandHandlers para /start y /ayuda."""
    return [
        CommandHandler("start", start_command),
        CommandHandler("ayuda", help_command),
    ]
