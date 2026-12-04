# e02-portal-web

Carpeta del módulo Portal web ciudadano (Equipo E02, VigíaSLP). Ver CONTRIBUTING.md para las reglas de trabajo.

## Entrega Final

### Entrega Final — ISW2_E02_EntregaFinal_Leos.rar

Entrega final del portal web (3 de diciembre de 2026): el portal en su versión mínima funcional, integrado con la API real (E01) y la autenticación (E09). Es un archivo `.rar` con:

- `ISW2_E02_Alcance_Minimo.docx` — alcance mínimo del Equipo 02: qué sí entrega y qué depende de otros equipos
- `Vig_aSLP_E02_-_Portal_React__1___1.html` — el portal en un solo archivo; se abre directo en el navegador
- `vigiaslp-portal-local/` — proyecto local de integración: portal + API + base de datos con Docker
- `INSTRUCCIONES_EJECUCION.txt` — cómo ejecutar la página

Para abrirlo se necesita WinRAR o una herramienta compatible con `.rar` (por ejemplo, 7-Zip).

**Cómo ejecutar la página:** dentro de `vigiaslp-portal-local/`, ejecuta `docker compose up --build` y abre http://localhost:8080. La API queda en http://localhost:8000/docs.

## Avances

### Avance 3 — ISW2_E02_Avance3_Leos.rar

Entrega de construcción del portal web (ventana 23–25 nov 2026). Es un archivo `.rar` con:

- `ISW2_E02_Avance3_VigiaSLP.docx` — documento del Avance 3
- `src/` — código del portal: `api.js`, `catalog.js`, `folio.js`, `validation.js` y sus pruebas (`api.test.js`, `catalog-folio.test.js`, `validation.test.js`)
- `package.json`

Para abrirlo se necesita WinRAR o una herramienta compatible con `.rar` (por ejemplo, 7-Zip).

Los archivos de cada avance van identificados por avance y con el apellido del líder al final (en este caso, Leos).
