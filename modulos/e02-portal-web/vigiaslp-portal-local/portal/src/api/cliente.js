// Cliente de la API central (E01) según backend/docs/interfaces/openapi.json (v0.2.0).
// Es la ÚNICA pieza del portal que conoce rutas y nombres de la API.
// Errores: E01 responde application/problem+json {status, code, title, detail, errores}.

export class ErrorApi extends Error {
  constructor({ status, code, title, detail, errores }) {
    super(title || `Error HTTP ${status}`);
    this.status = status;
    this.codigo = code || 'ERROR_DESCONOCIDO';
    this.detalle = detail || null;
    this.errores = errores || [];
  }
}

function query(params) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `?${s}` : '';
}

/**
 * @param {object} opciones
 * @param {string} [opciones.base]          Origen de la API ('' = mismo origen)
 * @param {Function} [opciones.fetchImpl]   fetch inyectable (pruebas)
 * @param {Function} [opciones.obtenerToken] Devuelve el JWT vigente de E09 o null
 */
export function crearClienteApi({ base = '', fetchImpl = globalThis.fetch, obtenerToken = () => null } = {}) {
  async function pedir(metodo, ruta, cuerpo) {
    const headers = { Accept: 'application/json' };
    if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';
    const token = obtenerToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    let resp;
    try {
      resp = await fetchImpl(`${base}${ruta}`, {
        method: metodo,
        headers,
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      });
    } catch (e) {
      throw new ErrorApi({ status: 0, code: 'SIN_CONEXION', title: 'No fue posible conectar con el servidor.' });
    }
    if (resp.status === 204) return null;
    const texto = await resp.text();
    let datos = null;
    try { datos = texto ? JSON.parse(texto) : null; } catch { /* cuerpo no JSON */ }
    if (!resp.ok) {
      throw new ErrorApi({ status: resp.status, ...(datos && typeof datos === 'object' ? datos : {}) });
    }
    return datos;
  }

  return {
    salud: () => pedir('GET', '/health'),

    /** GET /api/v1/tipos-delito -> {datos:[{id, codigo, categoria, tipo, subtipo, es_vfs, publicable_mapa, ...}]} */
    catalogo: () => pedir('GET', '/api/v1/tipos-delito'),

    /** POST /api/v1/reportes (anónimo) -> {folio, estado} */
    crearReporte: (payload) => pedir('POST', '/api/v1/reportes', payload),

    /** GET /api/v1/reportes/{folio} */
    consultarFolio: (folio) => pedir('GET', `/api/v1/reportes/${encodeURIComponent(folio)}`),

    /**
     * GET /api/v1/reportes con bbox. El portal SIEMPRE pide estado=PUBLICADO (ver docs/INTEGRACION.md, E09).
     * @param {{bbox:number[], tipo_delito_id?:number, desde?:string, hasta?:string, pagina?:number, tamano?:number}} f
     */
    reportesEnArea: ({ bbox, tipo_delito_id, desde, hasta, pagina = 1, tamano = 200 }) =>
      pedir('GET', '/api/v1/reportes' + query({
        bbox: bbox.join(','), tipo_delito_id, desde, hasta, estado: 'PUBLICADO', pagina, tamano,
      })),

    /** GET /api/v1/geo/colonia -> {id, clave, nombre, ageb, fuente} */
    coloniaDe: (latitud, longitud) => pedir('GET', '/api/v1/geo/colonia' + query({ latitud, longitud })),

    /** GET /api/v1/estadisticas */
    estadisticas: (agrupar_por = 'tipo', desde, hasta) =>
      pedir('GET', '/api/v1/estadisticas' + query({ agrupar_por, desde, hasta })),

    /** E09 · POST /api/v1/auth/login -> {access_token, token_type, expires_in, rol} */
    login: (usuario, contrasena) => pedir('POST', '/api/v1/auth/login', { usuario, contrasena }),
  };
}
