// Mapa público de reportes PUBLICADOS en el área visible (GET /api/v1/reportes?bbox=…).
import { h, useState, useRef, useCallback, useEffect, Mapa } from './comunes.js';
import { aPuntoDeMapa, agruparPorCategoria, mensajeDeError } from '../api/adaptador.js';
import { TAMANO_PAGINA_MAPA } from '../config.js';

const PERIODOS = [['30', 'Últimos 30 días'], ['90', 'Últimos 3 meses'], ['180', 'Últimos 6 meses'], ['0', 'Todo']];

export function MapaReportes({ cliente, catalogo }) {
  const [tipo, setTipo] = useState('');
  const [periodo, setPeriodo] = useState('90');
  const [puntos, setPuntos] = useState([]);
  const [estado, setEstado] = useState('Cargando…');
  const [error, setError] = useState(false);
  const area = useRef(null);
  const solicitud = useRef(0);
  const filtros = useRef({ tipo, periodo });
  filtros.current = { tipo, periodo };

  const cargar = useCallback(async () => {
    if (!area.current) return;
    const mia = ++solicitud.current;
    const dias = Number(filtros.current.periodo);
    setEstado('Cargando…');
    try {
      const r = await cliente.reportesEnArea({
        bbox: area.current,
        tipo_delito_id: filtros.current.tipo || undefined,
        desde: dias ? new Date(Date.now() - dias * 864e5).toISOString() : undefined,
        tamano: TAMANO_PAGINA_MAPA,
      });
      if (mia !== solicitud.current) return;
      setPuntos(r.datos.map(aPuntoDeMapa));
      const { total } = r.paginacion;
      setError(false);
      setEstado(total > r.datos.length
        ? `Mostrando ${r.datos.length} de ${total} reportes en esta zona. Acerca el mapa para ver más.`
        : `${total} reporte(s) en esta zona.`);
    } catch (e) {
      if (mia === solicitud.current) { setError(true); setEstado(mensajeDeError(e)); }
    }
  }, [cliente]);

  const alCambiarArea = useCallback((bbox) => { area.current = bbox; cargar(); }, [cargar]);
  // Al cambiar un filtro se recarga (la primera carga la dispara el mapa al montarse).
  const montado = useRef(false);
  useEffect(() => { if (montado.current) cargar(); else montado.current = true; }, [tipo, periodo]);
  const cambiar = (setter) => (e) => setter(e.target.value);

  const publicables = catalogo.filter((t) => t.publicable);
  return h('div', null,
    h('div', { className: 'filtros' },
      h('div', null,
        h('label', { className: 'f', htmlFor: 'filtro-tipo' }, 'Tipo de hecho'),
        h('select', { id: 'filtro-tipo', 'data-testid': 'filtro-tipo', value: tipo, onChange: cambiar(setTipo) },
          h('option', { value: '' }, 'Todos los tipos'),
          agruparPorCategoria(publicables).map((g) => h('optgroup', { key: g.categoria, label: g.categoria },
            g.tipos.map((t) => h('option', { key: t.id, value: t.id }, t.nombre)))))),
      h('div', null,
        h('label', { className: 'f', htmlFor: 'filtro-periodo' }, 'Periodo'),
        h('select', { id: 'filtro-periodo', 'data-testid': 'filtro-periodo', value: periodo, onChange: cambiar(setPeriodo) },
          PERIODOS.map(([v, t]) => h('option', { key: v, value: v }, t))))),
    h(Mapa, { puntos, alCambiarArea, className: 'mapa mapa-grande', testid: 'mapa-reportes' }),
    h('p', { className: error ? 'err' : 'estado-mapa', 'aria-live': 'polite', 'data-testid': 'estado-mapa' }, estado),
    h('p', { className: 'hint' }, 'Reportes ciudadanos moderados; no constituyen estadística oficial. ' +
      'Las ubicaciones se muestran de forma aproximada para proteger la privacidad.'));
}
