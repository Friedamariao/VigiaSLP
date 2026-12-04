// Consulta por folio (diseño E02) contra GET /api/v1/reportes/{folio} de E01.
import { h, useState, useEffect, Tag, Alerta, fechaLegible } from './comunes.js';
import { lineaDeEstados, mensajeDeError, vistaPublicaDeFolio } from '../api/adaptador.js';
import { normalizarFolio, validarFolio } from '../validacion.js';

export function Consulta({ cliente, folioInicial = '' }) {
  const [folioIn, setFolioIn] = useState(folioInicial);
  const [resultado, setResultado] = useState(null);
  const [msg, setMsg] = useState('');
  const [cargando, setCargando] = useState(false);

  async function buscar(valor = folioIn) {
    const f = normalizarFolio(valor);
    if (!f) { setMsg('Escribe un folio para consultar.'); setResultado(null); return; }
    const v = validarFolio(f);
    if (!v.valido) { setMsg(v.error); setResultado(null); return; }
    setCargando(true);
    try {
      setResultado(vistaPublicaDeFolio(await cliente.consultarFolio(f)));
      setMsg('');
    } catch (e) {
      setResultado(null);
      setMsg(mensajeDeError(e));
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => { if (folioInicial) buscar(folioInicial); }, [folioInicial]);

  return h('div', null,
    h('p', { style: { marginTop: 0, color: 'var(--ink2)' } },
      'Consulta el estado de un reporte con su folio. Responde ', h('span', { className: 'endpoint' }, 'GET /api/v1/reportes/{folio}'), ' de E1.'),
    h('div', { className: 'search-row' },
      h('label', { htmlFor: 'input-folio', className: 'sr-only' }, 'Folio'),
      h('input', {
        id: 'input-folio', type: 'text', className: 'mono', 'data-testid': 'input-folio', placeholder: 'VIG-2026-ABCD2345',
        autoComplete: 'off', value: folioIn, onChange: (e) => setFolioIn(e.target.value),
        onKeyDown: (e) => { if (e.key === 'Enter') buscar(); },
      }),
      h('button', { type: 'button', className: 'btn btn-teal', 'data-testid': 'btn-consultar', disabled: cargando, onClick: () => buscar() },
        cargando ? 'Consultando…' : 'Consultar')),
    h('p', { className: 'hint' }, 'El folio tiene el formato ', h('span', { className: 'mono' }, 'VIG-AAAA-XXXXXXXX'), '.'),
    msg ? h(Alerta, { tipo: 'err', testid: 'error-consulta' }, msg) : null,
    resultado ? h('div', { style: { marginTop: '18px' }, 'data-testid': 'resultado-folio' },
      h('div', { className: 'folio-big' }, resultado.folio),
      h('p', null, h('strong', null, resultado.tipo || 'Reporte'), resultado.colonia ? ' · ' + resultado.colonia : ''),
      h('p', { className: 'hint' }, 'Fecha del hecho: ' + fechaLegible(resultado.fechaHecho)),
      h('ul', { className: 'timeline', 'data-testid': 'linea-estados' },
        lineaDeEstados(resultado.estado).map((p) => h('li', { key: p.texto },
          h('span', { className: 'dot' + (p.hecho ? (p.negativo ? ' no' : ' on') : '') }),
          h('span', { style: { fontWeight: p.actual ? 700 : 400 } }, p.texto),
          p.actual ? h(Tag, { kind: p.negativo ? 'tag-red' : 'tag-green' }, 'Estado actual') : null))),
      h('p', { className: 'hint' }, 'Por privacidad, la consulta no muestra la descripción ni la ubicación exacta. ' +
        'Los estados posteriores (canalizado, atendido, cerrado) los definirá E8.')) : null);
}
