# VigíaSLP · Portal web ciudadano (E02) — proyecto local de integración

Junta en un solo proyecto que corre en tu computadora:

| Pieza | Origen | Estado |
|---|---|---|
| Base de datos PostGIS + API central | **E01** — `develop` @ `2a8c667` (copiado sin cambios en `backend/`) | ✅ Integrado |
| Autenticación JWT + roles | **E09** — fusionado en `develop` por el PR 8 (`backend/api`, `backend/db/04_auth.sql`) | ✅ Integrado |
| Mapa interactivo | **E03** — sin código todavía | ⏳ Mapa **provisional** detrás de un contrato (`portal/src/mapa/`) |
| Portal ciudadano | **E02** — diseño de la versión en React del equipo (`Vig_aSLP_E02_-_Portal_React.html`), conectado a la API real en lugar del mock | ✅ Funcional |

> Nada de esto está en GitHub: es una copia local para trabajar sin esperar a E03.

## Requisitos
- Docker Desktop (o Docker Engine + Compose v2)
- Node.js 22+ (solo para correr las pruebas del portal)

## Arranque

```bash
docker compose up --build
```

- Portal: http://localhost:8080
- Swagger de la API (E01): http://localhost:8000/docs
- Cuenta de administrador local (E09): `admin_local` / `cambiar-admin-local`

Para cambiar puertos, contraseñas o la clave JWT: `cp .env.example .env` y edítalo.
Para empezar desde cero (borra la base de datos local): `docker compose down -v`.

## Qué hace el portal
React 18 sin compilación (igual que la versión del equipo: `React.createElement`, sin JSX), con el mismo CSS y
los mismos `data-testid` del diseño E02.

- **Inicio** (`#/inicio`): tarjetas de acceso, botón marcador de E4 (`btn-analitica-e04`), estado de integración y contratos.
- **Reportar** (`#/reportar`): asistente de 4 pasos → `POST /api/v1/reportes` (anónimo).
  1. Tipo de hecho: chips con el catálogo real (`GET /api/v1/tipos-delito`), agrupados por categoría.
     Los casos VFS (violencia familiar o sexual) **no se envían**: muestran orientación 911/089.
  2. Ubicación: clic en el mapa o "Usar mi ubicación actual"; colonia vía `GET /api/v1/geo/colonia`.
  3. Detalles: descripción (20–500), fecha y hora opcional.
  4. Revisión y aceptación del aviso de privacidad.
- **Consultar folio** (`#/consultar?f=…`): `GET /api/v1/reportes/{folio}`, folio grande y línea de estados.
  Solo muestra folio, estado, tipo, fecha y colonia.
- **Mapa** (`#/mapa`): reportes `PUBLICADO` del área visible, filtros por tipo y periodo.
- **Acceso para personal** (`#/acceso`, enlace en el pie): login E09. La ciudadanía no lo necesita.

### Qué cambió respecto al diseño del equipo (porque E01 no lo soporta todavía)
| En el diseño React | Aquí | Motivo |
|---|---|---|
| Catálogo mock de 7 tipos | 31 tipos reales de E01, por categoría | Catálogo real |
| Urgencia, referencia del lugar | Se quitaron | E01 no tiene esos campos |
| Selector de 5 colonias mock | Clic en el mapa + colonia real | Colonias vienen de la BD |
| Foto de evidencia | Aviso de que se habilitará después | E01 no tiene endpoint de carga |
| "Con mis datos" (nombre, correo) | Solo anónimo | E01 no guarda datos personales |
| Botón CAPTCHA simulado | Se quitó | No protege nada; el CAPTCHA real es de E9 |
| Folio `VSLP-2026-000101` | `VIG-2026-XXXXXXXX` | Lo genera E01 |
| Estados Recibido → … → Cerrado | Recibido → En revisión → Publicado / No publicado | Estados reales de E01 |
| Tabla "¿Ocupé algo de otros equipos?" | "Estado de integración" actualizada (solo en Inicio) | Ya no hay mock |

## Pruebas

```bash
cd portal
npm test
```

20 pruebas unitarias (validación, adaptador E02↔E01, cliente HTTP, sesión E09, contrato del mapa).
Sin dependencias: usan el test runner de Node.

## Estructura

```
docker-compose.yml        db + api + portal (nginx reenvía /api → API, mismo origen, sin CORS)
backend/                  E01 + E09 tal cual están en develop (no modificar aquí; ver backend/ORIGEN.md)
portal/
  index.html
  css/estilos.css         CSS del diseño E02 (sin cambios) + agregados al final
  vendor/                 React 18.3.1 y Leaflet 1.9.4 incluidos (sin CDN)
  src/
    app.js                App React: portada, pestañas, inicio, rutas por hash
    ui/                   asistente (4 pasos), consulta, mapa-reportes, acceso, comunes (Tag, Alerta, Mapa)
    api/cliente.js        ÚNICO lugar que conoce rutas de E01
    api/adaptador.js      traducción modelo E02 ↔ contrato E01
    auth/sesion.js        sesión E09 (token solo en memoria)
    mapa/contrato.js      interfaz que debe cumplir el mapa de E03
    mapa/index.js         ← línea a cambiar cuando llegue E03
    mapa/mapa-provisional.js
    validacion.js
  tests/
docs/INTEGRACION.md       diferencias de contrato, huecos detectados y qué pedir a cada equipo
```

## Cuando E03 entregue su mapa
1. Copia su módulo a `portal/vendor/e03-mapa/` (o donde lo publiquen).
2. Cambia la línea de `portal/src/mapa/index.js` para que apunte a su `crearMapa`.
3. Verifica que cumple la interfaz de `portal/src/mapa/contrato.js` (`cumpleContrato()` te dice qué método falta).

Los componentes React no cambian: `src/ui/comunes.js` (`Mapa`) envuelve el contrato.

## Actualizar E01/E09 cuando suban cambios

Desde tu clon del repositorio:

```bash
git fetch origin develop
```

```bash
git archive origin/develop api db docs/interfaces/openapi.json | tar -x -C /ruta/a/vigiaslp-portal-local/backend
```

Después corre `npm test` y `docker compose up --build`, y anota el nuevo commit en `backend/ORIGEN.md`.
