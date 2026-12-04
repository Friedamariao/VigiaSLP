# Manual General de Instalación y Uso — VigíaSLP (Sistema Integrado)

> **Aviso importante:** Ante una emergencia llama al **911**. Para denuncia anónima marca al **089**. Los reportes ciudadanos registrados en VigíaSLP son colaborativos, no constituyen cifras oficiales y no sustituyen una denuncia formal ante autoridades.

Este manual describe paso a paso cómo instalar, configurar, encender y utilizar el sistema completo **VigíaSLP** desde cero en una computadora con Windows, integrando todos los módulos activos:

- **E01 + E09:** API REST central en PHP/MariaDB, seguridad JWT (HS256), roles (`administrador` / `moderador`) y límite de peticiones por IP (`HTTP 429`).
- **E02:** Portal Web Ciudadano (asistente de reporte en 4 pasos, protocolo confidencial VFS y consulta por folio).
- **E04:** Tablero Analítico de incidencia por colonia (embebido dentro del portal web y accesible en pantalla completa).
- **E05:** Cartografía real de San Luis Potosí (límite municipal, 310 AGEB de INEGI y 647 polígonos candidatos de colonias) e incidencia estadística oficial del SESNSP (2015–2025).
- **E06 + E07:** Bot Unificado de Telegram para reporte ciudadano, consulta de folios, catálogo de delitos y suscripción/notificación de alertas por zona, conectado también mediante botón flotante al chatbot del portal web.
- **E08:** Panel y flujo de moderación con ciclo de vida (`pendiente → en_revision → validado | rechazado | duplicado`), detección de posibles duplicados y bitácora de auditoría.

---

## 1. Requisitos Previos

Instala los siguientes programas en la computadora destino:

1. **Git** para Windows (`https://git-scm.com/`).
2. **XAMPP** (PHP 8.1+, Apache con `mod_rewrite` y MariaDB/MySQL) instalado en `C:\xampp` (`https://www.apachefriends.org/`).
3. **Python 3.11 o superior** (`https://www.python.org/downloads/`). Durante la instalación en Windows, marca **"Add Python to PATH"**.
4. **Cuenta de Telegram y token de bot:** solicita un token en Telegram hablando con `@BotFather` (`/newbot`), o usa el token autorizado del equipo.

---

## 2. Clonar el Repositorio

Abre **PowerShell** en la carpeta donde guardarás el proyecto y ejecuta:

```powershell
git clone https://github.com/VigiaSLP-ISW2/VigiaSLP.git
cd VigiaSLP
git checkout integration
```

---

## 3. Desplegar el Backend PHP y el Portal Web en XAMPP

1. Abre el **Panel de Control de XAMPP** e inicia los servicios **Apache** y **MySQL** (ambos en verde).
2. Copia la carpeta `php/` del repositorio hacia `C:\xampp\htdocs\vigiaslp`:

```powershell
New-Item -ItemType Directory -Force "C:\xampp\htdocs\vigiaslp" | Out-Null
Copy-Item -Path "php\*" -Destination "C:\xampp\htdocs\vigiaslp" -Recurse -Force
```

3. Crea el archivo de configuración local `C:\xampp\htdocs\vigiaslp\config.local.php` (**sin subirlo a Git** y guardado en **UTF-8 sin BOM**). Puedes generarlo automáticamente desde PowerShell con un `jwt_secret` aleatorio seguro de 64 caracteres hexadecimales:

```powershell
$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$jwtSecret = ($bytes | ForEach-Object { $_.ToString("x2") }) -join ""

$cfg = @"
<?php

return [
    'db_host'     => '127.0.0.1',
    'db_name'     => 'vigiaslp',
    'db_user'     => 'root',
    'db_pass'     => '',
    'cors_origin' => '*',
    'jwt_secret'              => '$jwtSecret',
    'jwt_minutos'             => 30,
    'auth_local_bypass'       => false,
    'limite_reportes_max'     => 10,
    'limite_reportes_minutos' => 10,
];
"@

[System.IO.File]::WriteAllText(
    "C:\xampp\htdocs\vigiaslp\config.local.php",
    $cfg,
    (New-Object System.Text.UTF8Encoding $false)
)
```

> **Nota:** Si tu usuario `root` de MySQL tiene contraseña, colócala en `'db_pass'`. **No guardes `config.local.php` con BOM UTF-8**, porque rompería las respuestas JSON de PHP.

---

## 4. Inicializar la Base de Datos MySQL (`vigiaslp`)

Ejecuta los **11 scripts SQL en este orden exacto** desde PowerShell (asegúrate de tener MySQL encendido en XAMPP).

> **Advertencia:** `schema.sql` elimina y recrea desde cero las tablas base (`reporte`, `tipo_delito`, `colonia`, `ageb`). Úsalo únicamente en una instalación inicial o cuando desees reiniciar completamente la base de datos.

```powershell
$mysql = "C:\xampp\mysql\bin\mysql.exe"
$dbDir = "C:\xampp\htdocs\vigiaslp\database"

$scripts = @(
    "schema.sql",          # 1. E01: estructura base
    "seed.sql",            # 2. E01: 12 delitos + 500 reportes sintéticos
    "e09_seguridad.sql",   # 3. E09: tablas usuario y limite_tasa
    "e08_moderacion.sql",  # 4. E08: estados de reporte y auditoria_moderacion
    "e08_demo.sql",        # 5. E08: valida los 500 sintéticos + agrega 15 pendientes demo
    "e05_fuentes.sql",     # 6. E05: 5 tablas oficiales y GEOMETRY en colonia/ageb
    "e05_carga.sql",       # 7. E05: límite municipal, 310 AGEB, 647 colonias y 18 equivalencias
    "e05_limpieza.sql",    # 8. E05: elimina las 2 colonias/AGEB ficticias de seed.sql
    "e05_incidencia.sql",  # 9. E05: 12,936 registros mensuales SESNSP (2015-2025)
    "e05_equivalencias.sql", # 10. E05: confirma las 17 categorías oficiales + 1 SOS
    "e05_bitacora.sql"     # 11. E05: registra los 5 procesos exitosos de carga
)

foreach ($s in $scripts) {
    $ruta = (Join-Path $dbDir $s) -replace '\\', '/'
    Write-Host "Aplicando $s ..."
    & $mysql --host=127.0.0.1 --port=3306 --user=root --default-character-set=utf8mb4 -e "source $ruta"
    if ($LASTEXITCODE -ne 0) { throw "Error al ejecutar $s" }
}
```

### Verificar salud de la API
Abre en el navegador: `http://localhost/vigiaslp/api/v1/health`  
Debe responder: `{"estado":"ok"}`.

---

## 5. Crear Cuentas de Moderación y Administración (E09 / E08)

Para entrar al panel web de moderación (`http://localhost/vigiaslp/moderacion/`) y administrar el catálogo de delitos, crea al menos un usuario `administrador` y un usuario `moderador` (contraseña mínima de **12 caracteres**):

```powershell
cd C:\xampp\htdocs\vigiaslp
C:\xampp\php\php.exe database\crear_usuario.php admin administrador
C:\xampp\php\php.exe database\crear_usuario.php moderador1 moderador
```

---

## 6. Configurar y Encender el Bot Unificado de Telegram (E06 + E07)

Los módulos **E06** (reportes) y **E07** (alertas y consultas por zona) funcionan en **un único bot de Telegram**.

### 6.1 Crear entorno virtual e instalar dependencias

Desde la raíz del repositorio:

```powershell
cd modulos\e06-bot-reporte
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

### 6.2 Crear archivo `.env` del bot (no subir a Git)

Copia `.env.example` como `.env` dentro de `modulos\e06-bot-reporte\` y coloca tus valores reales:

```env
TELEGRAM_BOT_TOKEN=REEMPLAZAR_CON_TOKEN_DE_BOTFATHER
HASH_SALT=REEMPLAZAR_CON_CADENA_ALEATORIA_DE_AL_MENOS_32_CARACTERES
DB_PATH=vigiaslp_e06.db
E01_API_URL=http://localhost/vigiaslp/api/v1
E01_TIMEOUT_SEGUNDOS=5.0
```

> Puedes generar `HASH_SALT` en PowerShell ejecutando:
> `.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_hex(32))"`

*(Opcional)* Si usas un bot de Telegram distinto a `@Vigia_Reporter_bot`, actualiza la constante `TELEGRAM_BOT_USERNAME` en `php/portal/chatbot.js` (y vuelve a copiar `php/` a `C:\xampp\htdocs\vigiaslp`) para que los enlaces del chatbot web apunten a tu bot.

### 6.3 Encender el bot unificado

Desde la raíz del repositorio (mantén abierta la terminal mientras el bot esté activo):

```powershell
modulos\e06-bot-reporte\.venv\Scripts\python.exe modulos\e06-bot-reporte\main.py
```

*(De forma equivalente, `modulos\e07-bot-consulta-alertas\bot.py` delega al mismo bot unificado y usa el mismo `.env`.)*

Cuando el arranque sea exitoso verás en consola:
- `Base de datos SQLite unificada (E06+E07) inicializada en: ...`
- `Conectado a API E01 (http://localhost/vigiaslp/api/v1).`
- `Iniciando Bot Unificado VigíaSLP (Módulos E06 + E07) en modo Polling...`

---

## 7. Guía de Uso del Sistema Integrado

### 7.1 Accesos Web (con Apache + MySQL de XAMPP encendidos)

| Módulo / Vista | URL local | Qué permite hacer |
|---|---|---|
| **Portal Web Ciudadano (E02)** | `http://localhost/vigiaslp/` | Inicio, indicadores en vivo, barra permanente 911/089, asistente de reporte de 4 pasos y consulta de folios |
| **Tablero Analítico (E04)** | `http://localhost/vigiaslp/#tablero` | Apartado embebido dentro del sitio web con Top colonias, tendencia mensual, distribución por tipo, matriz día × franja horaria y exportación CSV (vista directa: `http://localhost/vigiaslp/tablero/tablero.html`) |
| **Datos Oficiales SESNSP (E05)** | `http://localhost/vigiaslp/#oficiales` | Resumen estadístico oficial 2015–2025 e inventario de fuentes (separado de reportes ciudadanos) |
| **Chatbot Web ↔ Telegram (E06 + E07)** | Botón flotante **`✈️ Chatbot E06+E07`** (esquina inferior derecha en todo el portal) | Ejecutar comandos (`/reportar`, `/mireporte`, `/delitos`, `/novedades`, `/alertas`, `/ayuda`), clasificar incidentes con el motor E06 y abrir directamente el bot de Telegram |
| **Panel de Moderación (E08)** | `http://localhost/vigiaslp/moderacion/` | Inicio de sesión JWT (E09), cola filtrable, detección de posibles duplicados (<100 m y <2 h), cambio de estado con motivo obligatorio y bitácora de auditoría |
| **Swagger / OpenAPI (E01)** | `http://localhost/vigiaslp/docs/` | Contrato completo de los endpoints `/api/v1/*` |

> **Alternativa sin Apache (solo desarrollo):** con MySQL iniciado, puedes ejecutar `C:\xampp\php\php.exe -S localhost:8000 router.php` dentro de `C:\xampp\htdocs\vigiaslp` y abrir `http://localhost:8000/`.

### 7.2 Comandos del Bot Unificado de Telegram (E06 + E07)

| Comando | Módulo | Descripción |
|---|---|---|
| `/start` | E06 + E07 | Bienvenida unificada, aviso de privacidad SHA-256, líneas 911/089 y menú completo |
| `/ayuda` | E06 + E07 | Guía rápida paso a paso y líneas de atención (911, 089, 800 911 2000, IMES) |
| `/reportar` | E06 | Asistente guiado: ubicación GPS o colonia de SLP, clasificación léxica (12 categorías + protocolo confidencial VFS), fecha/hora, confirmación y sincronización con E01. Al guardar un reporte publicable, envía alertas anónimas a usuarios suscritos en la zona |
| `/mireporte <folio>` | E06 + E08 | Consulta el estado real de moderación (`Recibido`, `En revisión`, `Validado`, `Rechazado`, `Duplicado`) para folios `VSLP-TG-XXXX`, `VS-XXXXXXXXXX` o `E08-DEMO-XXX` |
| `/alertas` | E07 | Registra una suscripción de alertas por pin GPS o colonia con radio de `250 m`, `500 m` o `1000 m` |
| `/misalertas` | E07 | Lista tus zonas suscritas activas |
| `/novedades` | E07 | Consulta reportes validados recientes en tus zonas (`GET /api/v1/reportes/radio`, con respaldo offline en SQLite) |
| `/baja <id>` | E07 | Elimina una suscripción activa por ID |
| `/delitos` | E07 | Muestra el catálogo activo de 12 delitos (`GET /api/v1/catalogos/tipos-delito`) |
| `/cancelar` | E06 + E07 | Cancela cualquier flujo conversacional en curso |

### 7.3 Flujo Completo de Prueba Recomendado (End-to-End)

1. **Crear un reporte:** envía un reporte desde Telegram (`/reportar`) o desde el portal web (`http://localhost/vigiaslp/#reportar`) y anota el folio `VS-...`.
2. **Verificar privacidad previa a moderación:** consulta el folio con `/mireporte VS-...` o en `#consultar` → aparecerá como **Recibido (`pendiente`)** y aún **no** aparecerá en el tablero público E04.
3. **Moderar en E08:** entra a `http://localhost/vigiaslp/moderacion/` con `moderador1`, abre el folio (pasa a **En revisión**), revisa posibles duplicados y márcalo como **Validado** con un motivo.
4. **Confirmar reflejo en tiempo real:** vuelve a consultar el folio con `/mireporte` (ahora dirá **Validado**), recarga el apartado **Tablero Analítico (E04)** en `http://localhost/vigiaslp/#tablero` y prueba `/novedades` en el chatbot o en Telegram.

---

## 8. Ejecutar las Pruebas Automatizadas

Desde la raíz del repositorio (con XAMPP Apache y MySQL activos):

```powershell
# 1. Pruebas unitarias e integración del bot unificado E06 + E07 (61 pruebas)
modulos\e06-bot-reporte\.venv\Scripts\python.exe -m pytest modulos\e06-bot-reporte\tests -v

# 2. Pruebas oficiales de la API E05 (20 pruebas)
C:\xampp\php\php.exe C:\xampp\htdocs\vigiaslp\tests\test_e05.php http://localhost/vigiaslp/api/v1

# 3. Pruebas oficiales E01 + E09 (36 pruebas) y E08 (32 pruebas)
$env:E09_ADMIN_PASS = "TU_CONTRASENA_ADMIN"
$env:E09_MOD_PASS   = "TU_CONTRASENA_MODERADOR"
C:\xampp\php\php.exe C:\xampp\htdocs\vigiaslp\tests\test_api.php http://localhost/vigiaslp/api/v1
C:\xampp\php\php.exe C:\xampp\htdocs\vigiaslp\tests\test_e08_moderacion.php http://localhost/vigiaslp/api/v1
```

---

## 9. Solución de Problemas Comunes

- **Error `JSON` / `Unexpected UTF-8 BOM` en la API:** vuelve a guardar `C:\xampp\htdocs\vigiaslp\config.local.php` en formato **UTF-8 sin BOM** usando el comando de la sección 3.
- **Error `401` al iniciar sesión en `/moderacion/` bajo Apache:** verifica que `C:\xampp\htdocs\vigiaslp\api\v1\.htaccess` incluya `RewriteRule .* - [E=HTTP_AUTHORIZATION:%{HTTP:Authorization}]` y que `mod_rewrite` esté activo en Apache.
- **Error `429 Demasiadas peticiones` al crear reportes:** es la protección anti-abuso de E09 (máximo 10 `POST /reportes` cada 10 minutos por IP). En desarrollo puedes limpiar la tabla temporal con `C:\xampp\mysql\bin\mysql.exe -u root -e "USE vigiaslp; DELETE FROM limite_tasa;"`.
- **Conflicto `409 Conflict` en Telegram Polling:** significa que ya existe otra instancia ejecutando el mismo token de bot. Cierra la instancia previa antes de iniciar una nueva.
- **Apagado seguro:** presiona `Ctrl + C` en la terminal del bot de Telegram y detén **Apache** y **MySQL** desde el Panel de Control de XAMPP.
