// Asistente de reporte en 4 pasos (diseño E02) conectado a POST /api/v1/reportes de E01.
import { h, useState, Alerta, Err, Mapa, hoyLocal } from './comunes.js';
import { agruparPorCategoria, combinarFechaHora, construirPayloadReporte, mensajeDeError } from '../api/adaptador.js';
import {
  validarTipo, validarUbicacion, validarDescripcion, validarFechaHora, DESCRIPCION_MIN, DESCRIPCION_MAX,
} from '../validacion.js';

const ORIENTACION_VFS = 'Este tipo de caso no se publica en el mapa. Si estás en peligro llama al 911; ' +
  'para orientación y denuncia anónima, al 089.';

function Stepper({ step }) {
  const labels = ['Tipo de hecho', 'Ubicación', 'Detalles', 'Revisión y envío'];
  return h('ol', { className: 'steps' }, labels.map((l, i) => {
    const n = i + 1;
    const cls = n === step ? 'on' : n < step ? 'done' : '';
    return h('li', { key: n, className: cls, 'aria-current': n === step ? 'step' : undefined },
      h('span', { className: 'n' }, n < step ? '✓' : n), l);
  }));
}

export function Asistente({ cliente, catalogo, onCreado }) {
  const [step, setStep] = useState(1);
  const [tipoId, setTipoId] = useState(null);
  const [ubic, setUbic] = useState(null); // {latitud, longitud}
  const [colonia, setColonia] = useState('');
  const [geoMsg, setGeoMsg] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [fecha, setFecha] = useState('');
  const [hora, setHora] = useState('');
  const [privacidad, setPrivacidad] = useState(false);
  const [errors, setErrors] = useState({});
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState('');

  const tipo = catalogo.find((t) => t.id === tipoId) || null;
  const fuera = ubic ? !validarUbicacion(ubic.latitud, ubic.longitud).valido : false;

  async function fijarUbicacion(p) {
    setUbic(p);
    setColonia('');
    setErrors((e) => ({ ...e, ubicacion: undefined }));
    try {
      const c = await cliente.coloniaDe(p.latitud, p.longitud);
      setColonia(c?.nombre || '');
    } catch { setColonia(''); }
  }

  function usarMiUbicacion() {
    setGeoMsg('Obteniendo ubicación…');
    if (!navigator.geolocation) { setGeoMsg('Este navegador no soporta geolocalización; marca el punto en el mapa.'); return; }
    navigator.geolocation.getCurrentPosition((p) => {
      fijarUbicacion({ latitud: Number(p.coords.latitude.toFixed(6)), longitud: Number(p.coords.longitude.toFixed(6)) });
      setGeoMsg('Ubicación fijada desde tu dispositivo.');
    }, () => setGeoMsg('No se pudo obtener tu ubicación; marca el punto en el mapa.'), { timeout: 8000 });
  }

  function validarPaso() {
    const e = {};
    if (step === 1) {
      const v = validarTipo(tipoId, catalogo);
      if (!v.valido) e.tipo = 'Elige el tipo de hecho para continuar.';
      else if (tipo?.esVfs) e.tipo = 'Este tipo de caso no se registra en el portal. Consulta la orientación de abajo.';
    }
    if (step === 2) {
      const v = validarUbicacion(ubic?.latitud, ubic?.longitud);
      if (!v.valido) e.ubicacion = ubic ? 'La ubicación está fuera del municipio de San Luis Potosí. Corrige el punto.' : v.error;
    }
    if (step === 3) {
      const d = validarDescripcion(descripcion);
      if (!d.valido) e.descripcion = d.error;
      const f = validarFechaHora(combinarFechaHora(fecha, hora));
      if (!f.valido) e.fecha = fecha ? f.error : 'Indica la fecha del hecho.';
    }
    if (step === 4 && !privacidad) e.privacidad = 'Acepta el aviso de privacidad para enviar.';
    setErrors(e);
    return Object.keys(e).length === 0;
  }
  function siguiente() {
    if (validarPaso()) { setStep(Math.min(4, step + 1)); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  }
  function atras() { setErrors({}); setErrorEnvio(''); setStep(Math.max(1, step - 1)); }

  async function enviar() {
    if (!validarPaso()) return;
    setEnviando(true);
    setErrorEnvio('');
    try {
      const payload = construirPayloadReporte({
        tipo_delito_id: tipoId, latitud: ubic.latitud, longitud: ubic.longitud,
        fecha_hecho: combinarFechaHora(fecha, hora), descripcion,
      });
      const r = await cliente.crearReporte(payload);
      onCreado({ folio: r.folio, estado: r.estado, tipo: tipo.nombre, creado: new Date().toISOString() });
    } catch (err) {
      setErrorEnvio(mensajeDeError(err));
      setEnviando(false);
    }
  }

  let body = null;

  if (step === 1) {
    body = h('div', null,
      h('label', { className: 'f' }, '¿Qué hecho quieres reportar?'),
      h('div', { 'data-testid': 'catalogo-delitos' },
        agruparPorCategoria(catalogo).map((g) => h('div', { className: 'chip-grupo', key: g.categoria },
          h('h4', null, g.categoria),
          h('div', { className: 'chips' }, g.tipos.map((c) => h('button', {
            key: c.id, type: 'button', 'aria-pressed': tipoId === c.id,
            className: 'chip' + (tipoId === c.id ? ' sel' : '') + (c.esVfs ? ' vfs' : ''),
            onClick: () => { setTipoId(c.id); setErrors({}); },
          }, c.nombre)))))),
      h(Err, null, errors.tipo),
      tipo?.esVfs ? h(Alerta, { tipo: 'warn', testid: 'orientacion-vfs' }, h('strong', null, 'Orientación. '), ORIENTACION_VFS) : null,
      h('p', { className: 'hint' }, 'Catálogo servido por ', h('span', { className: 'endpoint' }, 'GET /api/v1/tipos-delito'), ' de la API central (E1).'));
  }

  if (step === 2) {
    body = h('div', null,
      h('p', { style: { marginTop: 0, color: 'var(--ink2)' } },
        'Haz clic en el mapa para marcar dónde ocurrió, o usa tu ubicación actual. Mapa provisional mientras E3 entrega su componente.'),
      h('button', { type: 'button', className: 'btn btn-teal btn-sm', 'data-testid': 'btn-mi-ubicacion', onClick: usarMiUbicacion }, 'Usar mi ubicación actual'),
      geoMsg ? h('p', { className: 'hint' }, geoMsg) : null,
      h(Mapa, { seleccion: true, alSeleccionar: fijarUbicacion, marcado: ubic, testid: 'mapa-seleccion' }),
      h('div', { className: 'coords' },
        h('div', null, h('div', { className: 'k' }, 'Latitud'), h('div', { className: 'v' }, ubic ? ubic.latitud.toFixed(4) : '—')),
        h('div', null, h('div', { className: 'k' }, 'Longitud'), h('div', { className: 'v' }, ubic ? ubic.longitud.toFixed(4) : '—')),
        h('div', null, h('div', { className: 'k' }, 'Zona'),
          h('div', { className: 'v', 'data-testid': 'zona' }, !ubic ? 'Sin marcar' : fuera ? 'Fuera del municipio' : (colonia || 'San Luis Potosí')))),
      fuera ? h(Alerta, { tipo: 'warn', testid: 'aviso-fuera-municipio' },
        h('strong', null, 'Ubicación fuera del municipio de San Luis Potosí. '),
        'VigíaSLP solo atiende reportes dentro del municipio: corrige el punto para continuar.') : null,
      h(Err, null, errors.ubicacion),
      h('p', { className: 'hint' }, 'Por privacidad, el mapa público muestra la ubicación de forma aproximada (≈110 m).'));
  }

  if (step === 3) {
    const largo = descripcion.trim().length;
    body = h('div', null,
      h('label', { className: 'f', htmlFor: 'descripcion' }, 'Describe el hecho'),
      h('textarea', {
        id: 'descripcion', 'data-testid': 'descripcion', maxLength: DESCRIPCION_MAX, value: descripcion,
        placeholder: 'Qué pasó y cualquier dato que ayude (sin nombres, teléfonos ni datos personales).',
        onChange: (e) => { setDescripcion(e.target.value); setErrors((x) => ({ ...x, descripcion: undefined })); },
      }),
      h('p', { className: 'hint' }, `${largo} / ${DESCRIPCION_MIN} caracteres mínimos · máximo ${DESCRIPCION_MAX}`),
      h(Err, null, errors.descripcion),
      h('div', { className: 'grid2' },
        h('div', null,
          h('label', { className: 'f', htmlFor: 'fecha' }, 'Fecha del hecho'),
          h('input', { id: 'fecha', type: 'date', 'data-testid': 'fecha', max: hoyLocal(), value: fecha,
            onChange: (e) => { setFecha(e.target.value); setErrors((x) => ({ ...x, fecha: undefined })); } }),
          h(Err, null, errors.fecha)),
        h('div', null,
          h('label', { className: 'f', htmlFor: 'hora' }, 'Hora aproximada (opcional)'),
          h('input', { id: 'hora', type: 'time', 'data-testid': 'hora', value: hora, onChange: (e) => setHora(e.target.value) }))),
      h('p', { className: 'hint' }, 'La carga de fotos de evidencia se habilitará cuando E1 publique el endpoint y E9 el borrado de metadatos EXIF.'));
  }

  if (step === 4) {
    body = h('div', null,
      h('h3', { style: { marginBottom: '10px' } }, 'Revisa tu reporte antes de enviarlo'),
      h('div', { className: 'review' },
        h('dl', null,
          h('dt', null, 'Tipo de hecho'), h('dd', null, tipo?.nombre || '—'),
          h('dt', null, 'Ubicación'), h('dd', null, ubic ? `${ubic.latitud.toFixed(4)}, ${ubic.longitud.toFixed(4)}${colonia ? ' · ' + colonia : ''}` : '—'),
          h('dt', null, 'Fecha'), h('dd', null, (fecha || '—') + (hora ? ' · ' + hora : '')),
          h('dt', null, 'Descripción'), h('dd', null, descripcion.trim() || '—'))),
      h(Alerta, { tipo: 'ok' }, h('strong', null, 'Tu reporte es anónimo. '),
        'No pedimos nombre ni correo. Antes de publicarse lo revisa el equipo de moderación.'),
      h('label', { className: 'f' }, 'Aviso de privacidad'),
      h('button', {
        type: 'button', className: 'btn ' + (privacidad ? 'btn-plain' : 'btn-teal'), 'data-testid': 'acepta-privacidad',
        'aria-pressed': privacidad, onClick: () => { setPrivacidad(!privacidad); setErrors({}); },
      }, privacidad ? '✓ Aviso de privacidad aceptado' : 'Leer y aceptar el aviso de privacidad'),
      h('p', { className: 'hint' }, 'El texto legal del aviso y los términos los proporciona E9.'),
      h(Err, null, errors.privacidad),
      errorEnvio ? h(Alerta, { tipo: 'err', testid: 'error-envio' }, errorEnvio) : null);
  }

  return h('div', null,
    h(Stepper, { step }),
    body,
    h('div', { className: 'wiz-nav' },
      step > 1 ? h('button', { type: 'button', className: 'btn btn-plain', onClick: atras }, '← Atrás') : h('span'),
      step < 4
        ? h('button', { type: 'button', className: 'btn btn-teal', 'data-testid': 'btn-siguiente', onClick: siguiente,
          disabled: step === 1 && Boolean(tipo?.esVfs) }, 'Continuar →')
        : h('button', { type: 'button', className: 'btn btn-amber', 'data-testid': 'btn-enviar-reporte', disabled: enviando, onClick: enviar },
          enviando ? h('span', null, h('span', { className: 'spin' }), ' Enviando…') : 'Enviar reporte')));
}

