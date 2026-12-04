// Traducción entre el modelo del portal (E02, Avance 3) y el contrato real de E01.
// Si E01 cambia un nombre de campo, solo se toca este archivo y cliente.js.
//
//  E02 Avance 3 (borrador)      ->  E01 POST /api/v1/reportes
//  tipo_delito (clave 'RTR')    ->  tipo_delito_id (entero del catálogo)
//  fecha_hora                   ->  fecha_hecho (ISO 8601 con zona)
//  latitud / longitud           ->  latitud / longitud
//  descripcion                  ->  descripcion (máx. 500)
//  (fijo)                       ->  canal_origen: 'web'
//  modalidad, correo, evidencias -> NO soportados por E01 v0.2.0 (se omiten)

export const ETIQUETAS_ESTADO = {
  PENDIENTE: 'En revisión',
  PUBLICADO: 'Publicado en el mapa',
  RECHAZADO: 'No publicado',
  DUPLICADO: 'Duplicado de otro reporte',
};

export const CAMPOS_NO_SOPORTADOS_E01 = ['modalidad', 'correo_verificado', 'evidencias'];

/** Normaliza el catálogo de E01 para formularios y filtros. */
export function adaptarCatalogo(respuestaE01) {
  const datos = Array.isArray(respuestaE01?.datos) ? respuestaE01.datos : [];
  return datos
    .filter((t) => t.activo !== false)
    .map((t) => ({
      id: t.id,
      codigo: t.codigo,
      categoria: t.categoria,
      nombre: t.subtipo,
      esVfs: Boolean(t.es_vfs),
      publicable: Boolean(t.publicable_mapa) && !t.es_vfs,
    }));
}

/** Agrupa por categoría conservando el orden de llegada, con 'Otros' al final: [{categoria, tipos:[...]}] */
export function agruparPorCategoria(tipos) {
  const grupos = new Map();
  for (const t of tipos) {
    if (!grupos.has(t.categoria)) grupos.set(t.categoria, []);
    grupos.get(t.categoria).push(t);
  }
  const lista = [...grupos].map(([categoria, ts]) => ({ categoria, tipos: ts }));
  const esOtros = (g) => /^otros?$/i.test(g.categoria.trim());
  return [...lista.filter((g) => !esOtros(g)), ...lista.filter(esOtros)];
}

/** El valor de <input type="datetime-local"> ('2026-12-01T14:30') está en hora local; E01 espera ISO con zona. */
export function aIsoConZona(valorLocal) {
  const f = new Date(valorLocal);
  if (Number.isNaN(f.getTime())) throw new RangeError('Fecha no válida');
  return f.toISOString();
}

/** Los campos 'fecha' (AAAA-MM-DD) y 'hora' opcional (HH:MM) del asistente -> valor local 'AAAA-MM-DDTHH:MM'. */
export function combinarFechaHora(fecha, hora) {
  if (!fecha) return '';
  return `${fecha}T${hora || '00:00'}`;
}

/**
 * Línea de estados para la consulta de folio, construida con los estados REALES de E01.
 * (Los estados finales de E8 — canalizado, atendido, cerrado — aún no existen en la API.)
 * Devuelve [{texto, hecho, actual, negativo}]
 */
export function lineaDeEstados(estado) {
  const pasos = [
    { texto: 'Recibido', hecho: true, actual: false, negativo: false },
    { texto: 'En revisión por moderación', hecho: false, actual: false, negativo: false },
    { texto: ETIQUETAS_ESTADO.PUBLICADO, hecho: false, actual: false, negativo: false },
  ];
  if (estado === 'PENDIENTE') Object.assign(pasos[1], { hecho: true, actual: true });
  else if (estado === 'PUBLICADO') {
    pasos[1].hecho = true;
    Object.assign(pasos[2], { hecho: true, actual: true });
  } else if (estado === 'RECHAZADO' || estado === 'DUPLICADO') {
    pasos[1].hecho = true;
    pasos[2] = { texto: ETIQUETAS_ESTADO[estado], hecho: true, actual: true, negativo: true };
  }
  return pasos;
}

/** Borrador del formulario -> cuerpo exacto de POST /api/v1/reportes */
export function construirPayloadReporte(borrador) {
  const descripcion = (borrador.descripcion || '').trim();
  return {
    tipo_delito_id: Number(borrador.tipo_delito_id),
    descripcion: descripcion || null,
    canal_origen: 'web',
    fecha_hecho: aIsoConZona(borrador.fecha_hecho),
    latitud: Number(borrador.latitud),
    longitud: Number(borrador.longitud),
  };
}

/**
 * Minimización de datos: de la respuesta de GET /reportes/{folio} el portal solo muestra
 * lo necesario para dar seguimiento (sin coordenadas ni descripción). Ver docs/INTEGRACION.md.
 */
export function vistaPublicaDeFolio(fila) {
  return {
    folio: fila.folio,
    estado: fila.estado,
    estadoTexto: ETIQUETAS_ESTADO[fila.estado] || fila.estado,
    tipo: fila.tipo_nombre || null,
    fechaHecho: fila.fecha_hecho || null,
    colonia: fila.colonia || null,
  };
}

/** Fila de GET /reportes -> punto para el componente de mapa (contrato en src/mapa/contrato.js). */
export function aPuntoDeMapa(fila) {
  return {
    id: fila.folio,
    latitud: fila.latitud,
    longitud: fila.longitud,
    titulo: fila.tipo_nombre,
    codigo: fila.tipo_codigo,
    fecha: fila.fecha_hecho,
    colonia: fila.colonia,
  };
}

/** Mensaje legible para la persona usuaria a partir de un ErrorApi de E01. */
export function mensajeDeError(err) {
  if (!err) return 'Ocurrió un error inesperado.';
  const porCodigo = {
    SIN_CONEXION: 'No fue posible conectar con el servidor. Intenta de nuevo en unos minutos.',
    UBICACION_FUERA_DE_COBERTURA: 'La ubicación está fuera de San Luis Potosí.',
    FECHA_FUTURA: 'La fecha del hecho no puede ser futura.',
    TIPO_INVALIDO: 'El tipo de delito no es válido. Recarga la página.',
    TIPO_NO_PUBLICABLE: err.detalle || 'Este tipo de caso no se registra en el mapa.',
    REPORTE_NO_ENCONTRADO: 'No se encontró ningún reporte con ese folio.',
    CREDENCIALES_INVALIDAS: 'Usuario o contraseña incorrectos.',
    AUTH_NO_ACTIVA: 'El inicio de sesión no está activo en este servidor.',
  };
  if (porCodigo[err.codigo]) return porCodigo[err.codigo];
  if (err.codigo === 'VALIDACION_FALLIDA' && err.errores?.length) {
    return 'Revisa los datos: ' + err.errores.map((e) => e.campo.replace(/^body\./, '')).join(', ') + '.';
  }
  if (err.status === 429) return 'Demasiadas solicitudes. Espera un momento.';
  return err.message || 'Ocurrió un error inesperado.';
}
