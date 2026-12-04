// Implementación PROVISIONAL del contrato de mapa (ver contrato.js) mientras E03 entrega el suyo.
// Usa Leaflet 1.9.4 (portal/vendor, cargado como global `L` en index.html) y teselas de OpenStreetMap.
// Es deliberadamente simple: puntos y selección. Agrupación, mapa de calor y capas son de E03.

import { MAPA_INICIAL } from '../config.js';

function elemento(tag, texto, clase) {
  const el = document.createElement(tag);
  if (texto) el.textContent = texto; // textContent: nunca HTML con datos de la API
  if (clase) el.className = clase;
  return el;
}

function popup(p) {
  const caja = elemento('div', null, 'popup-reporte');
  caja.append(elemento('strong', p.titulo || 'Reporte'));
  if (p.colonia) caja.append(elemento('div', p.colonia));
  if (p.fecha) caja.append(elemento('div', new Date(p.fecha).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })));
  caja.append(elemento('small', 'Ubicación aproximada (≈110 m)'));
  return caja;
}

export function crearMapa(contenedor, opciones = {}) {
  const L = globalThis.L;
  if (!L) throw new Error('Leaflet no está cargado: revisa portal/vendor/leaflet-1.9.4 e index.html');
  const { latitud, longitud, zoom } = { ...MAPA_INICIAL, ...opciones };

  const mapa = L.map(contenedor).setView([latitud, longitud], zoom);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; colaboradores de OpenStreetMap',
  }).addTo(mapa);

  const capa = L.layerGroup().addTo(mapa);
  let marcador = null;
  let temporizador = null;

  const area = () => {
    const b = mapa.getBounds();
    return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((n) => Number(n.toFixed(5)));
  };

  return {
    mostrarReportes(puntos) {
      capa.clearLayers();
      for (const p of puntos) {
        L.circleMarker([p.latitud, p.longitud], { radius: 6, weight: 1, color: '#7a1d1d', fillColor: '#d64545', fillOpacity: 0.7 })
          .bindPopup(popup(p))
          .addTo(capa);
      }
    },
    alCambiarArea(fn) {
      mapa.on('moveend', () => {
        clearTimeout(temporizador);
        temporizador = setTimeout(() => fn(area()), 300);
      });
    },
    area,
    alSeleccionar(fn) {
      if (!opciones.seleccion) return;
      mapa.on('click', (e) => fn({ latitud: Number(e.latlng.lat.toFixed(6)), longitud: Number(e.latlng.lng.toFixed(6)) }));
    },
    marcarSeleccion(lat, lon) {
      if (marcador) marcador.setLatLng([lat, lon]);
      else marcador = L.marker([lat, lon]).addTo(mapa);
    },
    destruir() {
      clearTimeout(temporizador);
      mapa.remove();
    },
  };
}
