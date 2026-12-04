// Componentes pequeños del diseño E02 (React 18 sin JSX, igual que la versión del equipo).
// React y ReactDOM vienen de portal/vendor/react-18.3.1 como globales.
import { crearMapa } from '../mapa/index.js';

export const React = globalThis.React;
export const h = React.createElement;
export const { useState, useEffect, useRef, useCallback } = React;

export function Tag(props) {
  return h('span', { className: 'tag ' + (props.kind || '') }, props.children);
}

export function Alerta({ tipo = 'err', children, testid }) {
  return h('div', { className: 'alert alert-' + tipo, role: tipo === 'err' ? 'alert' : 'status', 'data-testid': testid }, children);
}

export function Err({ children, id }) {
  return children ? h('p', { className: 'err', id }, children) : null;
}

export const fechaLegible = (iso) =>
  iso ? new Date(iso).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

/** Fecha local de hoy en AAAA-MM-DD (para el max del input date). */
export function hoyLocal() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

/**
 * Envoltura React del contrato de mapa (src/mapa/contrato.js). Cuando E03 entregue su componente,
 * se cambia src/mapa/index.js y este envoltorio sigue igual.
 */
export function Mapa({ puntos, alCambiarArea, seleccion = false, alSeleccionar, marcado, className = 'mapa', testid }) {
  const div = useRef(null);
  const mapa = useRef(null);
  const cbArea = useRef(alCambiarArea);
  const cbSel = useRef(alSeleccionar);
  cbArea.current = alCambiarArea;
  cbSel.current = alSeleccionar;

  useEffect(() => {
    const m = crearMapa(div.current, { seleccion });
    mapa.current = m;
    m.alCambiarArea((bbox) => cbArea.current && cbArea.current(bbox));
    m.alSeleccionar((p) => cbSel.current && cbSel.current(p));
    if (cbArea.current) cbArea.current(m.area());
    return () => { m.destruir(); mapa.current = null; };
  }, [seleccion]);

  useEffect(() => { if (mapa.current && puntos) mapa.current.mostrarReportes(puntos); }, [puntos]);
  useEffect(() => { if (mapa.current && marcado) mapa.current.marcarSeleccion(marcado.latitud, marcado.longitud); }, [marcado]);

  return h('div', { ref: div, className, 'data-testid': testid, role: 'application', 'aria-label': 'Mapa de San Luis Potosí' });
}
