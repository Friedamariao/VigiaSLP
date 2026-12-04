import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adaptarCatalogo, agruparPorCategoria, construirPayloadReporte, vistaPublicaDeFolio, aPuntoDeMapa, mensajeDeError,
  combinarFechaHora, lineaDeEstados,
} from '../src/api/adaptador.js';
import { ErrorApi } from '../src/api/cliente.js';

const catalogoE01 = {
  datos: [
    { id: 1, codigo: 'PAT-001', categoria: 'Patrimonio', subtipo: 'Robo a transeúnte con violencia', es_vfs: false, publicable_mapa: true, activo: true },
    { id: 29, codigo: 'VFS-001', categoria: 'Familia', subtipo: 'Violencia familiar', es_vfs: true, publicable_mapa: false, activo: true },
    { id: 40, codigo: 'X-1', categoria: 'Patrimonio', subtipo: 'Dado de baja', es_vfs: false, publicable_mapa: true, activo: false },
  ],
};

test('adaptarCatalogo usa los campos de E01 y quita los inactivos', () => {
  const c = adaptarCatalogo(catalogoE01);
  assert.equal(c.length, 2);
  assert.deepEqual(c[0], { id: 1, codigo: 'PAT-001', categoria: 'Patrimonio', nombre: 'Robo a transeúnte con violencia', esVfs: false, publicable: true });
  assert.equal(c[1].esVfs, true);
  assert.equal(c[1].publicable, false);
  assert.deepEqual(adaptarCatalogo(null), []);
});

test('agruparPorCategoria', () => {
  const g = agruparPorCategoria(adaptarCatalogo(catalogoE01));
  assert.deepEqual(g.map((x) => x.categoria), ['Patrimonio', 'Familia']);
  const conOtros = agruparPorCategoria([{ categoria: 'Otros' }, { categoria: 'Patrimonio' }]);
  assert.deepEqual(conOtros.map((x) => x.categoria), ['Patrimonio', 'Otros']);
});

test('construirPayloadReporte produce exactamente el cuerpo de POST /api/v1/reportes', () => {
  const p = construirPayloadReporte({
    tipo_delito_id: '1', latitud: 22.15, longitud: -100.98, fecha_hecho: '2026-12-01T10:30',
    descripcion: '  Me robaron el celular en la parada  ', modalidad: 'anonimo', evidencias: [],
  });
  assert.deepEqual(Object.keys(p).sort(), ['canal_origen', 'descripcion', 'fecha_hecho', 'latitud', 'longitud', 'tipo_delito_id']);
  assert.equal(p.tipo_delito_id, 1);
  assert.equal(p.canal_origen, 'web');
  assert.equal(p.descripcion, 'Me robaron el celular en la parada');
  assert.match(p.fecha_hecho, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.throws(() => construirPayloadReporte({ fecha_hecho: 'x' }), RangeError);
});

test('vistaPublicaDeFolio NO expone coordenadas ni descripción', () => {
  const v = vistaPublicaDeFolio({
    folio: 'VIG-2026-ABCD2345', estado: 'PENDIENTE', descripcion: 'texto libre', latitud: 22.1, longitud: -100.9,
    tipo_nombre: 'Robo a negocio', fecha_hecho: '2026-12-01T10:00:00Z', colonia: 'Centro',
  });
  assert.equal(v.estadoTexto, 'En revisión');
  assert.equal('latitud' in v || 'longitud' in v || 'descripcion' in v, false);
});

test('aPuntoDeMapa', () => {
  const p = aPuntoDeMapa({ folio: 'F', latitud: 1, longitud: 2, tipo_nombre: 'T', tipo_codigo: 'C', fecha_hecho: 'D', colonia: 'X' });
  assert.deepEqual(p, { id: 'F', latitud: 1, longitud: 2, titulo: 'T', codigo: 'C', fecha: 'D', colonia: 'X' });
});

test('mensajeDeError traduce códigos de E01', () => {
  assert.match(mensajeDeError(new ErrorApi({ status: 422, code: 'FECHA_FUTURA' })), /futura/);
  assert.match(mensajeDeError(new ErrorApi({ status: 422, code: 'TIPO_NO_PUBLICABLE', detail: 'Llama al 911' })), /911/);
  assert.match(mensajeDeError(new ErrorApi({ status: 422, code: 'VALIDACION_FALLIDA', errores: [{ campo: 'body.latitud' }] })), /latitud/);
  assert.match(mensajeDeError(new ErrorApi({ status: 429 })), /Demasiadas/);
});

test('combinarFechaHora usa 00:00 si no hay hora', () => {
  assert.equal(combinarFechaHora('2026-12-01', '14:30'), '2026-12-01T14:30');
  assert.equal(combinarFechaHora('2026-12-01', ''), '2026-12-01T00:00');
  assert.equal(combinarFechaHora('', '14:30'), '');
});

test('lineaDeEstados refleja los estados reales de E01', () => {
  const p = lineaDeEstados('PENDIENTE');
  assert.deepEqual(p.map((x) => x.actual), [false, true, false]);
  const pub = lineaDeEstados('PUBLICADO');
  assert.equal(pub.every((x) => x.hecho), true);
  assert.equal(pub[2].actual, true);
  const rech = lineaDeEstados('RECHAZADO');
  assert.equal(rech[2].negativo, true);
  assert.equal(rech[2].texto, 'No publicado');
});
