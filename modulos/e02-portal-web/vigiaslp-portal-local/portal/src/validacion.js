// Validaciones del formulario (RF-02.7). Basado en src/validation.js del Avance 3 de E02,
// ajustado al contrato de E01: folio VIG-AAAA-XXXXXXXX y tipo_delito_id numérico.
// El servidor (E01) vuelve a validar todo con PostGIS; esto solo da retroalimentación rápida.

// Municipio de SLP (aprox., Avance 3). E01 acepta todo el estado; el portal es municipal.
export const SLP_BBOX = { latMin: 22.05, latMax: 22.28, lonMin: -101.08, lonMax: -100.88 };

// E01 util.generar_folio(): 'VIG-' + año + '-' + 8 caracteres base32 (A-Z, 2-7).
export const FOLIO_RE = /^VIG-\d{4}-[A-Z2-7]{8}$/;

export const DESCRIPCION_MIN = 20;
export const DESCRIPCION_MAX = 500; // límite de E01

const ok = { valido: true, error: null };
const mal = (error) => ({ valido: false, error });

export function normalizarFolio(folio) {
  return typeof folio === 'string' ? folio.trim().toUpperCase() : '';
}

export function validarFolio(folio) {
  return FOLIO_RE.test(normalizarFolio(folio)) ? ok : mal('Revisa el formato del folio (ej. VIG-2026-ABCD2345).');
}

export function validarTipo(tipoId, catalogo = null) {
  const id = Number(tipoId);
  if (!Number.isInteger(id) || id <= 0) return mal('Elige el tipo de delito.');
  if (catalogo && !catalogo.some((t) => t.id === id)) return mal('El tipo de delito no es válido.');
  return ok;
}

export function validarDescripcion(texto) {
  if (typeof texto !== 'string') return mal('La descripción es obligatoria.');
  const t = texto.trim();
  if (t.length < DESCRIPCION_MIN) return mal(`La descripción debe tener al menos ${DESCRIPCION_MIN} caracteres.`);
  if (t.length > DESCRIPCION_MAX) return mal(`La descripción debe tener máximo ${DESCRIPCION_MAX} caracteres.`);
  return ok;
}

export function validarFechaHora(valor, ahora = new Date()) {
  if (!valor) return mal('Indica la fecha y hora aproximadas.');
  const f = new Date(valor);
  if (Number.isNaN(f.getTime())) return mal('La fecha y hora no son válidas.');
  if (f > ahora) return mal('La fecha no puede ser futura.');
  return ok;
}

export function validarUbicacion(lat, lon) {
  if (lat === null || lat === undefined || lat === '' || lon === null || lon === undefined || lon === '') {
    return mal('Marca en el mapa dónde ocurrió.');
  }
  const la = Number(lat);
  const lo = Number(lon);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) return mal('Ubicación no válida.');
  if (la < SLP_BBOX.latMin || la > SLP_BBOX.latMax || lo < SLP_BBOX.lonMin || lo > SLP_BBOX.lonMax) {
    return mal('Ubicación fuera de cobertura municipal.');
  }
  return ok;
}

/** Valida el borrador completo. Devuelve {valido, errores:{campo: mensaje}}. */
export function validarReporte(b, { catalogo = null, ahora = new Date() } = {}) {
  const errores = {};
  const checks = {
    tipo_delito_id: validarTipo(b?.tipo_delito_id, catalogo),
    ubicacion: validarUbicacion(b?.latitud, b?.longitud),
    fecha_hecho: validarFechaHora(b?.fecha_hecho, ahora),
    descripcion: validarDescripcion(b?.descripcion),
  };
  for (const [campo, r] of Object.entries(checks)) if (!r.valido) errores[campo] = r.error;
  return { valido: Object.keys(errores).length === 0, errores };
}
