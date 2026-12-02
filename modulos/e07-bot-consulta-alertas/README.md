# Módulo E07 — Bot de Telegram de Consulta y Alertas por Zona (VigíaSLP)

Bot de Telegram desarrollado en Python (`python-telegram-bot`) integrado con la API REST central en PHP/MySQL del Equipo 1 (`/api/v1`).

## Requisitos
- API central de VigíaSLP ejecutándose en `http://localhost:8000/api/v1` (`php -S localhost:8000 router.php`).
- Python 3.11 o superior.
- Token de bot generado con `@BotFather`.

## Instalación y Ejecución
1. Crear entorno virtual e instalar dependencias:
```cmd
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
```
2. Copiar `.env.example` a `.env` y colocar el token real en `TELEGRAM_BOT_TOKEN`.
3. Ejecutar el bot:
```cmd
python bot.py
```

## Comandos Disponibles
- `/start` — Bienvenida, menú principal y recordatorio de uso informativo.
- `/ayuda` — Líneas oficiales de emergencia (**911**), denuncia anónima (**089**) y guía rápida.
- `/delitos` — Consulta el catálogo activo de tipos de delito en `GET /api/v1/catalogos/tipos-delito`.
- `/alertas` — Registra una suscripción por ubicación y radio (`250 m`, `500 m` o `1000 m`).
- `/misalertas` — Lista las zonas suscritas del usuario.
- `/novedades` — Consulta reportes recientes en las zonas suscritas vía `GET /api/v1/reportes/radio`.
- `/baja <id>` — Elimina una suscripción activa.