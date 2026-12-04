// CONTRATO DEL COMPONENTE DE MAPA  (E02 consume · E03 implementa)
// ------------------------------------------------------------------
// El portal NO habla con Leaflet/MapLibre directamente: solo usa esta interfaz.
// Hoy la implementa mapa-provisional.js (Leaflet). Cuando E03 entregue su módulo,
// basta con cambiar la línea de src/mapa/index.js para que apunte al de E03.
//
// crearMapa(contenedor: HTMLElement, opciones?: {latitud, longitud, zoom, seleccion?: boolean}) => MapaVigia
//
// interface MapaVigia {
//   /** Reemplaza los reportes visibles. */
//   mostrarReportes(puntos: Array<{id, latitud, longitud, titulo, codigo, fecha, colonia}>): void
//   /** Se llama (con antirrebote) cuando cambia el área visible. bbox = [minLon, minLat, maxLon, maxLat] */
//   alCambiarArea(fn: (bbox: number[]) => void): void
//   /** Área visible actual en el mismo formato. */
//   area(): number[]
//   /** Solo si opciones.seleccion: la persona hace clic para elegir el punto del hecho. */
//   alSeleccionar(fn: ({latitud, longitud}) => void): void
//   /** Coloca/mueve el marcador de selección. */
//   marcarSeleccion(latitud: number, longitud: number): void
//   destruir(): void
// }
//
// Datos: los puntos ya vienen ofuscados por E01 (OFUSCACION_DECIMALES, ≈110 m) y solo
// en estado PUBLICADO. El componente no debe pedir datos por su cuenta.

export const METODOS_MAPA = ['mostrarReportes', 'alCambiarArea', 'area', 'alSeleccionar', 'marcarSeleccion', 'destruir'];

/** Verificación rápida de que una implementación (la de E03) cumple el contrato. */
export function cumpleContrato(mapa) {
  const faltan = METODOS_MAPA.filter((m) => typeof mapa?.[m] !== 'function');
  return { cumple: faltan.length === 0, faltan };
}
