import os
import httpx
from dotenv import load_dotenv
from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup, ReplyKeyboardMarkup, KeyboardButton, ReplyKeyboardRemove
from telegram.ext import (
    Application, CommandHandler, MessageHandler, CallbackQueryHandler,
    ConversationHandler, ContextTypes, filters
)
import db

load_dotenv()
TOKEN = os.getenv("TELEGRAM_BOT_TOKEN")
API_URL = os.getenv("API_BASE_URL", "http://localhost:8000/api/v1")

AVISO_LEGAL = "\n\n⚠️ _Nota: Esta información proviene de reportes ciudadanos colaborativos y no constituye cifras oficiales._"
ESPERANDO_UBICACION, ESPERANDO_RADIO = range(2)

async def start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    texto = (
        "👋 *Bienvenido a VigíaSLP (Módulo de Alertas E07)*\n\n"
        "Consulta categorías de incidentes y suscríbete a zonas de San Luis Potosí para revisar reportes ciudadanos cercanos.\n\n"
        "📌 *Comandos disponibles:*\n"
        "• /alertas - Suscribirte a una zona con tu ubicación\n"
        "• /misalertas - Ver tus zonas suscritas\n"
        "• /novedades - Revisar reportes recientes en tus zonas\n"
        "• /baja `<id>` - Eliminar una suscripción (ej. `/baja 1`)\n"
        "• /delitos - Ver catálogo de tipos de delito\n"
        "• /ayuda - Números de emergencia y guía de uso\n\n"
        "🚨 *Este bot es informativo y no sustituye una denuncia formal.*"
    )
    await update.message.reply_text(texto, parse_mode="Markdown")

async def ayuda(update: Update, context: ContextTypes.DEFAULT_TYPE):
    texto = (
        "🆘 *Líneas Oficiales de Atención (SLP)*\n"
        "• *Emergencias:* 911\n"
        "• *Denuncia Anónima:* 089\n\n"
        "📖 *Guía rápida:*\n"
        "1. Usa /alertas y comparte un pin de ubicación.\n"
        "2. Elige el radio de cobertura (250 m, 500 m o 1000 m).\n"
        "3. Usa /novedades cuando quieras consultar reportes en tus zonas guardadas."
        f"{AVISO_LEGAL}"
    )
    await update.message.reply_text(texto, parse_mode="Markdown")

async def delitos(update: Update, context: ContextTypes.DEFAULT_TYPE):
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(f"{API_URL}/catalogos/tipos-delito")
            resp.raise_for_status()
            data = resp.json()
            items = data if isinstance(data, list) else data.get("datos", data.get("items", []))
        
        lineas = ["📋 *Catálogo de Tipos de Delito (VigíaSLP):*\n"]
        for d in items:
            clave = d.get("clave", "")
            nombre = d.get("nombre", "")
            if clave == "VFS":
                lineas.append(f"• *{clave}* - {nombre} _(No publicable en mapa; se canaliza al 911/089)_")
            else:
                lineas.append(f"• *{clave}* - {nombre}")
        lineas.append(AVISO_LEGAL)
        await update.message.reply_text("\n".join(lineas), parse_mode="Markdown")
    except Exception as e:
        await update.message.reply_text(f"❌ No se pudo conectar con la API central ({e}). Verifica que router.php esté encendido.")

# --- FLUJO DE SUSCRIPCIÓN (/alertas) ---
async def alertas_inicio(update: Update, context: ContextTypes.DEFAULT_TYPE):
    boton = [[KeyboardButton("📍 Enviar mi ubicación actual", request_location=True)]]
    await update.message.reply_text(
        "📍 Envía tu ubicación actual usando el botón de abajo o adjunta un pin de cualquier punto en San Luis Potosí (o envía /cancelar):",
        reply_markup=ReplyKeyboardMarkup(boton, one_time_keyboard=True, resize_keyboard=True)
    )
    return ESPERANDO_UBICACION

async def recibir_ubicacion(update: Update, context: ContextTypes.DEFAULT_TYPE):
    loc = update.message.location
    context.user_data["lat"] = loc.latitude
    context.user_data["lon"] = loc.longitude

    botones = [[
        InlineKeyboardButton("250 m", callback_data="radio_250"),
        InlineKeyboardButton("500 m", callback_data="radio_500"),
        InlineKeyboardButton("1000 m", callback_data="radio_1000"),
    ]]
    await update.message.reply_text(
        "✅ Ubicación recibida. Ahora selecciona el radio de monitoreo:",
        reply_markup=ReplyKeyboardRemove()
    )
    await update.message.reply_text("Elige un radio:", reply_markup=InlineKeyboardMarkup(botones))
    return ESPERANDO_RADIO

async def recibir_radio(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    await query.answer()
    radio = int(query.data.split("_")[1])
    lat = context.user_data["lat"]
    lon = context.user_data["lon"]
    chat_id = str(query.message.chat_id)

    sub_id = db.crear_suscripcion(chat_id, lat, lon, radio)
    await query.edit_message_text(
        f"✅ *Suscripción #{sub_id} registrada*\n"
        f"• Zona aproximada: `{round(lat, 3)}, {round(lon, 3)}`\n"
        f"• Radio: *{radio} metros*\n\n"
        f"Usa /novedades para revisar reportes en esta zona o `/baja {sub_id}` para eliminarla."
        f"{AVISO_LEGAL}",
        parse_mode="Markdown"
    )
    return ConversationHandler.END

async def cancelar(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await update.message.reply_text("Operación cancelada.", reply_markup=ReplyKeyboardRemove())
    return ConversationHandler.END

# --- CONSULTA Y BAJA DE SUSCRIPCIONES ---
async def mis_alertas(update: Update, context: ContextTypes.DEFAULT_TYPE):
    chat_id = str(update.effective_chat.id)
    subs = db.listar_suscripciones(chat_id)
    if not subs:
        await update.message.reply_text("No tienes suscripciones activas. Usa /alertas para registrar una.")
        return
    lineas = ["🔔 *Tus zonas suscritas:*\n"]
    for s in subs:
        lineas.append(f"• *ID #{s['id']}* | Zona: `{round(s['lat'], 3)}, {round(s['lon'], 3)}` | Radio: *{s['radio_m']} m*")
    lineas.append("\nPara eliminar una usa `/baja <ID>` (ejemplo: `/baja 1`).")
    await update.message.reply_text("\n".join(lineas), parse_mode="Markdown")

async def baja(update: Update, context: ContextTypes.DEFAULT_TYPE):
    if not context.args or not context.args[0].isdigit():
        await update.message.reply_text("Uso correcto: `/baja <ID>` (ejemplo: `/baja 1`). Revisa tus IDs con /misalertas.", parse_mode="Markdown")
        return
    sub_id = int(context.args[0])
    chat_id = str(update.effective_chat.id)
    if db.eliminar_suscripcion(sub_id, chat_id):
        await update.message.reply_text(f"🗑️ Suscripción *#{sub_id}* eliminada correctamente.", parse_mode="Markdown")
    else:
        await update.message.reply_text(f"⚠️ No se encontró la suscripción #{sub_id} en tu cuenta.")

async def novedades(update: Update, context: ContextTypes.DEFAULT_TYPE):
    chat_id = str(update.effective_chat.id)
    subs = db.listar_suscripciones(chat_id)
    if not subs:
        await update.message.reply_text("No tienes zonas suscritas. Usa /alertas primero.")
        return

    lineas = ["📢 *Novedades en tus zonas suscritas:*\n"]
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            for s in subs:
                resp = await client.get(
                    f"{API_URL}/reportes/radio",
                    params={"lat": s["lat"], "lon": s["lon"], "metros": s["radio_m"]}
                )
                resp.raise_for_status()
                data = resp.json()
                reportes = data.get("datos", data.get("reportes", []))
                total = data.get("total", len(reportes))
                lineas.append(f"📍 *Zona #{s['id']} (radio {s['radio_m']} m):* *{total}* reportes registrados.")
                for r in reportes[:3]:
                    tipo = r.get("tipo_nombre") or r.get("tipo", "Incidente")
                    fecha = str(r.get("fecha_hecho", ""))[:10]
                    lineas.append(f"   - {tipo} ({fecha})")
        lineas.append(AVISO_LEGAL)
        await update.message.reply_text("\n".join(lineas), parse_mode="Markdown")
    except Exception as e:
        await update.message.reply_text(f"❌ Error al consultar novedades en la API ({e}).")

def main():
    db.init_db()
    app = Application.builder().token(TOKEN).build()

    conv_alertas = ConversationHandler(
        entry_points=[CommandHandler("alertas", alertas_inicio)],
        states={
            ESPERANDO_UBICACION: [MessageHandler(filters.LOCATION, recibir_ubicacion)],
            ESPERANDO_RADIO: [CallbackQueryHandler(recibir_radio, pattern="^radio_")],
        },
        fallbacks=[CommandHandler("cancelar", cancelar)],
    )

    app.add_handler(CommandHandler("start", start))
    app.add_handler(CommandHandler("ayuda", ayuda))
    app.add_handler(CommandHandler("delitos", delitos))
    app.add_handler(conv_alertas)
    app.add_handler(CommandHandler("misalertas", mis_alertas))
    app.add_handler(CommandHandler("baja", baja))
    app.add_handler(CommandHandler("novedades", novedades))

    print("Bot E07 iniciado y escuchando...")
    app.run_polling()

if __name__ == "__main__":
    main()