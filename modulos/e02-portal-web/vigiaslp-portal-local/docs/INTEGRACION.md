# Notas de integración E02 ↔ E01 / E03 / E09

Auditoría del 2-dic-2026 sobre `develop` @ `2a8c667`.

## 1. Cambios hechos al código de E02 para que hable con E01

El Avance 3 (`.rar`) y la versión en React del equipo se programaron contra un contrato propio (Avance 2 §7) que **no coincide** con el de E01. El diseño visual de la versión React se conservó; lo que se adaptó es la conexión:

| Avance 3 (E02) | E01 real (openapi.json v0.2.0) | Dónde se resolvió |
|---|---|---|
| `GET /catalogos/delitos`, claves `RTR`, `RCH`… | `GET /api/v1/tipos-delito`, `id` numérico + `codigo` `PAT-001`… | `api/cliente.js`, `api/adaptador.js` (`adaptarCatalogo`) |
| `tipo_delito: 'RTR'` | `tipo_delito_id: 1` | `adaptador.js` (`construirPayloadReporte`) |
| `fecha_hora` | `fecha_hecho` (ISO 8601 con zona) | `adaptador.js` (`aIsoConZona`) |
| — | `canal_origen: 'web'` | `adaptador.js` |
| Folio `VIG-XXXX-XXXX` | Folio `VIG-2026-XXXXXXXX` (base32) | `validacion.js` (`FOLIO_RE`) |
| Estados `Recibido`, `En revisión` | `PENDIENTE`, `PUBLICADO`, `RECHAZADO`, `DUPLICADO` | `adaptador.js` (`ETIQUETAS_ESTADO`) |
| Errores `{status, errores}` | `application/problem+json` `{status, code, title, detail, errores}` | `cliente.js` (`ErrorApi`), `adaptador.js` (`mensajeDeError`) |
| `modalidad`, `correo_verificado`, `evidencias` (fotos) | **No existen en E01** | Se omiten (ver §4) |
| Catálogo fijo en el cliente | Catálogo desde la API | Se elimina `catalog.js` fijo |

## 2. E03 (mapa) — bloqueo y cómo se esquivó

E03 no tiene código en su rama. El portal usa un **contrato de mapa** (`portal/src/mapa/contrato.js`) y una implementación
provisional con Leaflet. Lo que hay que **acordar con E03** (lo ideal es mandarles `contrato.js`):

- Exportar `crearMapa(contenedor, opciones)` con los métodos `mostrarReportes`, `alCambiarArea`, `area`,
  `alSeleccionar`, `marcarSeleccion`, `destruir`.
- El componente **no pide datos por su cuenta**: el portal le pasa los puntos (ya ofuscados y solo `PUBLICADO`).
- Formato de bbox: `[minLon, minLat, maxLon, maxLat]`, igual que el parámetro `bbox` de E01.
- Que E03 aporte lo que el provisional no tiene: agrupación de puntos, mapa de calor, capa de colonias, leyenda.

## 3. E09 (seguridad) — huecos detectados que afectan al portal

| # | Hueco (en `develop`) | Riesgo | Mitigación en el portal | Qué pedir a E09/E01 |
|---|---|---|---|---|
| 1 | `GET /api/v1/reportes?estado=PENDIENTE` (y `RECHAZADO`/`DUPLICADO`) **no requiere token**. Verificado: devuelve reportes sin moderar con su descripción. | Fuga de reportes no moderados | El portal siempre pide `estado=PUBLICADO` | Exigir rol `moderador` cuando `estado != PUBLICADO` (también en `/estadisticas`) |
| 2 | `GET /api/v1/reportes/{folio}` devuelve descripción y coordenadas aunque esté `PENDIENTE`/`RECHAZADO` | Quien adivine o vea un folio lee el reporte completo | `vistaPublicaDeFolio` muestra solo folio, estado, tipo, fecha, colonia | Respuesta reducida para estados no publicados |
| 3 | `POST /api/v1/reportes` sin límite de peticiones | Spam / saturación | Ninguna posible en cliente | Rate limiting por IP (p. ej. `slowapi`) o captcha |
| 4 | `AUTH_MODO=off` por defecto en el compose de `develop` | Despliegue sin control de roles | Este proyecto local arranca con `AUTH_MODO=jwt` | Que el valor por defecto sea `jwt` |
| 5 | `.env.example` de `develop` pide `JWT_PUBLIC_KEY`, el código usa `JWT_SECRET_KEY` (HS256) | Confusión al configurar | `.env.example` local corregido | Corregir `.env.example` |
| 6 | No hay aviso de privacidad ni política de retención | Requisito de protección de datos personales | Texto breve en el formulario | Aviso de privacidad (LFPDPPP) para enlazar desde el portal |

## 4. Funciones de E02 que hoy no tienen soporte en E01

- **Evidencias (fotos)**: no hay endpoint de carga. Hay que pedir a E01 un `POST /api/v1/reportes/{folio}/evidencias`,
  y a E09 que defina la limpieza de metadatos EXIF (contienen GPS).
- **Reporte identificado / correo verificado**: no existe. Si se mantiene, E09 tendría que definir el flujo (¿rol `ciudadano`?).
- **Colonias reales**: la BD tiene una cuadrícula provisional de 6×6 ("Zona provisional NN") hasta que E5 entregue cartografía.

## 5. Decisiones del portal
- Mismo origen: nginx reenvía `/api` a E01, así no dependemos de CORS.
- Leaflet incluido en `portal/vendor` (sin CDN): funciona sin internet y no expone a terceros la IP de quien reporta.
  Las teselas siguen viniendo de OpenStreetMap.
- El token de E09 vive solo en memoria (no `localStorage`).
- Todo el texto que viene de la API se pinta con `textContent` (no `innerHTML`).
