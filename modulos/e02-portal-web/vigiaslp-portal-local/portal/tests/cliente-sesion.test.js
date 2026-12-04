import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crearClienteApi, ErrorApi } from '../src/api/cliente.js';
import { crearSesion } from '../src/auth/sesion.js';
import { cumpleContrato } from '../src/mapa/contrato.js';

function fetchFalso(respuestas) {
  const llamadas = [];
  const impl = async (url, init) => {
    llamadas.push({ url, ...init });
    const r = respuestas.shift();
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      text: async () => (r.body === undefined ? '' : JSON.stringify(r.body)),
    };
  };
  return { impl, llamadas };
}

test('reportesEnArea siempre pide estado=PUBLICADO y arma el bbox', async () => {
  const f = fetchFalso([{ status: 200, body: { datos: [], paginacion: { total: 0 } } }]);
  const c = crearClienteApi({ fetchImpl: f.impl });
  await c.reportesEnArea({ bbox: [-101, 22, -100.9, 22.2], tipo_delito_id: 3 });
  const url = new URL(f.llamadas[0].url, 'http://x');
  assert.equal(url.pathname, '/api/v1/reportes');
  assert.equal(url.searchParams.get('estado'), 'PUBLICADO');
  assert.equal(url.searchParams.get('bbox'), '-101,22,-100.9,22.2');
  assert.equal(url.searchParams.get('tipo_delito_id'), '3');
  assert.equal(url.searchParams.has('desde'), false, 'no manda parámetros vacíos');
});

test('crearReporte hace POST JSON a /api/v1/reportes', async () => {
  const f = fetchFalso([{ status: 201, body: { folio: 'VIG-2026-ABCD2345', estado: 'PENDIENTE' } }]);
  const c = crearClienteApi({ base: 'http://api', fetchImpl: f.impl });
  const r = await c.crearReporte({ tipo_delito_id: 1 });
  assert.equal(r.folio, 'VIG-2026-ABCD2345');
  assert.equal(f.llamadas[0].url, 'http://api/api/v1/reportes');
  assert.equal(f.llamadas[0].method, 'POST');
  assert.equal(f.llamadas[0].headers['Content-Type'], 'application/json');
  assert.equal(f.llamadas[0].headers.Authorization, undefined, 'el reporte ciudadano es anónimo');
});

test('errores problem+json de E01 se convierten en ErrorApi', async () => {
  const f = fetchFalso([{ status: 404, body: { status: 404, code: 'REPORTE_NO_ENCONTRADO', title: 'No existe' } }]);
  const c = crearClienteApi({ fetchImpl: f.impl });
  await assert.rejects(c.consultarFolio('VIG-2026-ZZZZZZZZ'), (e) => e instanceof ErrorApi && e.codigo === 'REPORTE_NO_ENCONTRADO' && e.status === 404);
});

test('sin conexión -> ErrorApi SIN_CONEXION', async () => {
  const c = crearClienteApi({ fetchImpl: async () => { throw new TypeError('fetch failed'); } });
  await assert.rejects(c.salud(), (e) => e.codigo === 'SIN_CONEXION');
});

test('sesión E09: login, envío de Bearer, expiración y cierre', async () => {
  let ahora = 1_000_000;
  const sesion = crearSesion({ reloj: () => ahora });
  const f = fetchFalso([
    { status: 200, body: { access_token: 'tok123', token_type: 'bearer', expires_in: 1800, rol: 'moderador' } },
    { status: 200, body: { estado: 'ok' } },
  ]);
  const c = crearClienteApi({ fetchImpl: f.impl, obtenerToken: sesion.token });
  const cambios = [];
  sesion.alCambiar((s) => cambios.push(s?.rol ?? null));

  await sesion.iniciar(c, 'mod_1', 'contrasena-larga');
  assert.equal(JSON.parse(f.llamadas[0].body).usuario, 'mod_1');
  assert.equal(sesion.tieneRol('moderador'), true);
  assert.equal(sesion.tieneRol('ingesta'), false);

  await c.salud();
  assert.equal(f.llamadas[1].headers.Authorization, 'Bearer tok123');

  ahora += 1800 * 1000; // expiró
  assert.equal(sesion.token(), null);
  assert.equal(sesion.estado(), null);

  sesion.cerrar();
  assert.deepEqual(cambios, ['moderador', null]);
});

test('contrato de mapa detecta métodos faltantes (para validar el módulo de E03)', () => {
  assert.deepEqual(cumpleContrato({ mostrarReportes() {} }).cumple, false);
  const completo = Object.fromEntries(['mostrarReportes', 'alCambiarArea', 'area', 'alSeleccionar', 'marcarSeleccion', 'destruir'].map((m) => [m, () => {}]));
  assert.equal(cumpleContrato(completo).cumple, true);
});
