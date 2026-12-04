// Configuración del portal. Por defecto la API se consume en el mismo origen (/api/v1 vía nginx).
// Para apuntar a otra API (p. ej. staging de E01) define window.VIGIA_API_URL antes de cargar app.js.
export const API_BASE = (globalThis.VIGIA_API_URL || '').replace(/\/+$/, '');

// Vista inicial del mapa: San Luis Potosí capital.
export const MAPA_INICIAL = { latitud: 22.1565, longitud: -100.9855, zoom: 13 };

// Máximo que permite E01 por página.
export const TAMANO_PAGINA_MAPA = 200;
