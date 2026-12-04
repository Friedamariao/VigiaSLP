import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validarFolio, validarDescripcion, validarFechaHora, validarUbicacion, validarTipo, validarReporte, normalizarFolio,
} from '../src/validacion.js';

test('folio con el formato real de E01 (VIG-AAAA-XXXXXXXX base32)', () => {
  assert.equal(validarFolio('VIG-2026-ABCD2345').valido, true);
  assert.equal(validarFolio('  vig-2026-abcd2345 ').valido, true, 'acepta minúsculas y espacios');
  assert.equal(validarFolio('VIG-ABCD-EFGH').valido, false, 'formato viejo del Avance 3');
  assert.equal(validarFolio('VIG-2026-ABCD0189').valido, false, 'base32 no usa 0, 1, 8, 9');
  assert.equal(normalizarFolio(' vig-2026-x '), 'VIG-2026-X');
});

test('descripción entre 20 y 500 caracteres', () => {
  assert.equal(validarDescripcion('corta').valido, false);
  assert.equal(validarDescripcion('a'.repeat(20)).valido, true);
  assert.equal(validarDescripcion('a'.repeat(501)).valido, false);
  assert.equal(validarDescripcion(undefined).valido, false);
});

test('fecha no futura', () => {
  const ahora = new Date('2026-12-02T12:00:00Z');
  assert.equal(validarFechaHora('2026-12-01T10:00', ahora).valido, true);
  assert.equal(validarFechaHora('2027-01-01T10:00', ahora).valido, false);
  assert.equal(validarFechaHora('', ahora).valido, false);
  assert.equal(validarFechaHora('no-es-fecha', ahora).valido, false);
});

test('ubicación dentro del municipio', () => {
  assert.equal(validarUbicacion(22.15, -100.98).valido, true);
  assert.equal(validarUbicacion(19.43, -99.13).valido, false, 'CDMX fuera');
  assert.equal(validarUbicacion(null, null).valido, false);
});

test('tipo debe existir en el catálogo cuando se proporciona', () => {
  const cat = [{ id: 1 }, { id: 2 }];
  assert.equal(validarTipo('2', cat).valido, true);
  assert.equal(validarTipo('9', cat).valido, false);
  assert.equal(validarTipo('', cat).valido, false);
});

test('validarReporte junta todos los errores por campo', () => {
  const r = validarReporte({ tipo_delito_id: '', descripcion: 'x' }, { ahora: new Date('2026-12-02') });
  assert.equal(r.valido, false);
  assert.deepEqual(Object.keys(r.errores).sort(), ['descripcion', 'fecha_hecho', 'tipo_delito_id', 'ubicacion']);
  const ok = validarReporte(
    { tipo_delito_id: 1, latitud: 22.15, longitud: -100.98, fecha_hecho: '2026-12-01T10:00', descripcion: 'Me robaron el celular en la parada' },
    { ahora: new Date('2026-12-02') });
  assert.equal(ok.valido, true);
});
