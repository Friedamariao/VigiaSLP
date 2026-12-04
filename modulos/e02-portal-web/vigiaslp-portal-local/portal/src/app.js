// Portal Web Ciudadano VigíaSLP (E02) — React 18, diseño del equipo E02, conectado a E01 (API) y E09 (auth).
import { API_BASE } from './config.js';
import { crearClienteApi } from './api/cliente.js';
import { adaptarCatalogo, mensajeDeError } from './api/adaptador.js';
import { crearSesion } from './auth/sesion.js';
import { h, useState, useEffect, Tag, Alerta } from './ui/comunes.js';
import { Asistente } from './ui/asistente.js';
import { Consulta } from './ui/consulta.js';
import { MapaReportes } from './ui/mapa-reportes.js';
import { Acceso } from './ui/acceso.js';

const sesion = crearSesion();
const cliente = crearClienteApi({ base: API_BASE, obtenerToken: sesion.token });

const PESTANAS = [['inicio', 'Inicio'], ['reportar', 'Reportar'], ['consultar', 'Consultar folio'], ['mapa', 'Mapa']];
const VISTAS = new Set(['inicio', 'reportar', 'consultar', 'mapa', 'exito', 'acceso']);

// La vista vive en el hash (#/reportar, #/consultar?f=…) para que se pueda enlazar y usar "atrás".
function leerHash() {
  const [ruta, qs] = location.hash.replace(/^#\/?/, '').split('?');
  return { vista: VISTAS.has(ruta) ? ruta : 'inicio', params: new URLSearchParams(qs || '') };
}
function ir(vista, params = '') {
  location.hash = `#/${vista}${params ? '?' + params : ''}`;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function useCatalogo() {
  const [estado, setEstado] = useState({ datos: null, error: '' });
  useEffect(() => {
    cliente.catalogo().then(
      (r) => setEstado({ datos: adaptarCatalogo(r), error: '' }),
      (e) => setEstado({ datos: null, error: mensajeDeError(e) }));
  }, []);
  return estado;
}

function useSaludApi() {
  const [s, setS] = useState({ texto: 'Verificando API…', estado: '' });
  useEffect(() => {
    cliente.salud().then(
      (r) => setS(r?.estado === 'ok' ? { texto: 'API de E1 en línea', estado: 'ok' } : { texto: 'API con problemas', estado: 'mal' }),
      () => setS({ texto: 'API sin conexión', estado: 'mal' }));
  }, []);
  return s;
}

function Inicio() {
  const filas = [
    ['E1 · API central', 'Conectado', 'tag-green', 'Catálogo, reportes, consulta de folio, mapa por zona y colonia salen de la API real (v0.2.0).'],
    ['E9 · Seguridad', 'Parcial', 'tag-amber', 'Login JWT y roles conectados (Acceso para personal). Faltan CAPTCHA, borrado EXIF, aviso de privacidad y límite de envíos.'],
    ['E3 · Mapa', 'Provisional', 'tag-amber', 'Mapa Leaflet propio detrás de un contrato (src/mapa/contrato.js); se reemplaza cuando E3 entregue su componente.'],
    ['E8 · Moderación', 'Parcial', 'tag-amber', 'Se muestran los estados reales de E1 (pendiente, publicado, rechazado, duplicado). Los estados finales los define E8.'],
    ['E10 · Pruebas', 'Listo', 'tag-green', 'data-testid en los controles principales del asistente y la consulta.'],
    ['E4 · Analítica', 'Pendiente', 'tag-amber', 'Botón marcador «Ver analítica» (btn-analitica-e04) sin redirección.'],
  ];
  const contratos = [
    ['POST', '/api/v1/reportes', 'Crea el reporte anónimo y devuelve el folio.'],
    ['GET', '/api/v1/reportes/{folio}', 'Estado del reporte para la consulta ciudadana.'],
    ['GET', '/api/v1/tipos-delito', 'Catálogo de tipos de hecho del paso 1.'],
    ['GET', '/api/v1/reportes?bbox=…', 'Reportes publicados del área visible del mapa.'],
    ['GET', '/api/v1/geo/colonia', 'Colonia del punto marcado en el paso 2.'],
    ['POST', '/api/v1/auth/login', 'Inicio de sesión del personal (E09).'],
  ];
  const [notaE4, setNotaE4] = useState('');

  return h('div', null,
    h('div', { className: 'grid2' },
      h('div', { className: 'card' },
        h(Tag, null, 'Ciudadanía'),
        h('h2', { style: { marginTop: '10px' } }, 'Levantar un reporte'),
        h('p', null, 'Asistente de 4 pasos: tipo de hecho, ubicación en el mapa, detalles y revisión. Al enviar recibes un folio para dar seguimiento.'),
        h('button', { type: 'button', className: 'btn btn-teal', 'data-testid': 'btn-iniciar-reporte', style: { marginTop: '10px' }, onClick: () => ir('reportar') }, 'Iniciar reporte')),
      h('div', { className: 'card' },
        h(Tag, null, 'Seguimiento'),
        h('h2', { style: { marginTop: '10px' } }, 'Consultar mi folio'),
        h('p', null, 'Si ya reportaste, escribe tu folio y revisa en qué estado va: en revisión, publicado o no publicado.'),
        h('button', { type: 'button', className: 'btn btn-plain', style: { marginTop: '10px' }, onClick: () => ir('consultar') }, 'Ir a la consulta'))),
    h('div', { className: 'grid2', style: { marginTop: '18px' } },
      h('div', { className: 'card' },
        h(Tag, null, 'Mapa'),
        h('h2', { style: { marginTop: '10px' } }, 'Mapa de reportes'),
        h('p', null, 'Consulta los reportes ya moderados en tu zona, filtrados por tipo y periodo. Las ubicaciones son aproximadas.'),
        h('button', { type: 'button', className: 'btn btn-plain', 'data-testid': 'btn-ver-mapa', style: { marginTop: '10px' }, onClick: () => ir('mapa') }, 'Ver el mapa')),
      h('div', { className: 'card' },
        h(Tag, { kind: 'tag-amber' }, 'Equipo 04 · Analítica'),
        h('h2', { style: { marginTop: '10px' } }, 'Tablero de analítica'),
        h('p', null, 'El tablero estadístico es del Equipo 04 y se alimenta de la API central de E1. Este botón es el marcador acordado: no redirige a nada, para que E4 lo conecte a su sección.'),
        h('button', {
          type: 'button', id: 'btn-analitica-e04', 'data-testid': 'btn-analitica-e04', className: 'btn btn-amber', style: { marginTop: '10px' },
          onClick: () => setNotaE4('Botón marcador de E4 (btn-analitica-e04): sin destino por ahora. E4 lo modificará para redirigir a su analítica.'),
        }, 'Ver analítica'),
        notaE4 ? h('p', { className: 'hint', style: { marginTop: '10px' } }, notaE4) : null)),

    h('section', { className: 'section', id: 'dependencias' },
      h('h2', null, 'Estado de integración con otros equipos'),
      h('p', { className: 'lead' }, 'El portal ya no usa el mock: habla con la API real de E1 y con la autenticación de E9. Esto es lo que está conectado y lo que falta:'),
      h('div', { className: 'card', style: { padding: '8px 14px' } },
        h('table', { className: 'dep' },
          h('thead', null, h('tr', null, h('th', null, 'Equipo'), h('th', null, 'Estado'), h('th', null, 'Detalle'))),
          h('tbody', null, filas.map((r) => h('tr', { key: r[0] },
            h('td', { 'data-k': 'Equipo' }, h('strong', null, r[0])),
            h('td', { 'data-k': 'Estado' }, h(Tag, { kind: r[2] }, r[1])),
            h('td', { 'data-k': 'Detalle' }, r[3]))))))),

    h('section', { className: 'section' },
      h('h2', null, 'Contratos que consume el portal'),
      h('p', { className: 'lead' }, 'Operaciones del OpenAPI v0.2.0 publicado por E1 (backend/docs/interfaces/openapi.json).'),
      h('div', { className: 'grid3' }, contratos.map((c) => h('div', { className: 'card', key: c[0] + c[1] },
        h('p', null, h('span', { className: 'endpoint' }, c[0] + ' ' + c[1])),
        h('p', null, c[2]),
        h(Tag, { kind: 'tag-green' }, 'Conectado a E1'))))));
}

function App() {
  const [{ vista, params }, setRuta] = useState(leerHash());
  const [ultimo, setUltimo] = useState(null);
  const [usuario, setUsuario] = useState(sesion.estado());
  const catalogo = useCatalogo();
  const salud = useSaludApi();

  useEffect(() => {
    const f = () => setRuta(leerHash());
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  useEffect(() => sesion.alCambiar(setUsuario), []);

  function onCreado(rep) { setUltimo(rep); ir('exito'); }

  const necesitaCatalogo = vista === 'reportar' || vista === 'mapa';
  let main;
  if (necesitaCatalogo && !catalogo.datos) {
    main = h('div', { className: 'card' }, catalogo.error
      ? h(Alerta, { tipo: 'err' }, 'No se pudo cargar el catálogo de la API: ' + catalogo.error)
      : h('p', null, 'Cargando catálogo…'));
  } else if (vista === 'reportar') {
    main = h('div', { className: 'card' },
      h('h2', { style: { marginBottom: '4px' } }, 'Nuevo reporte'),
      h('p', { style: { color: 'var(--ink2)', marginTop: 0 } }, 'Completa los 4 pasos. Los campos se revisan antes de avanzar.'),
      h(Asistente, { cliente, catalogo: catalogo.datos, onCreado }));
  } else if (vista === 'consultar') {
    main = h('div', { className: 'card' },
      h('h2', { style: { marginBottom: '10px' } }, 'Consulta de folio'),
      h(Consulta, { cliente, folioInicial: params.get('f') || '', key: params.get('f') || '' }));
  } else if (vista === 'mapa') {
    main = h('div', { className: 'card' },
      h('h2', { style: { marginBottom: '10px' } }, 'Mapa de reportes ciudadanos'),
      h(MapaReportes, { cliente, catalogo: catalogo.datos }));
  } else if (vista === 'acceso') {
    main = h('div', { className: 'card' },
      h('h2', { style: { marginBottom: '10px' } }, 'Acceso para personal'),
      h(Acceso, { cliente, sesion }));
  } else if (vista === 'exito' && ultimo) {
    main = h('div', { className: 'card' },
      h(Tag, { kind: 'tag-green' }, 'Reporte enviado · POST /api/v1/reportes'),
      h('h2', { style: { marginTop: '12px' } }, 'Tu reporte quedó registrado'),
      h('p', null, 'Guarda este folio: con él consultas el estado de tu reporte cuando quieras.'),
      h('div', { className: 'folio-big', 'data-testid': 'folio-generado' }, ultimo.folio),
      h('p', null, h('strong', null, ultimo.tipo), ' · Estado inicial: En revisión · ' + new Date(ultimo.creado).toLocaleString('es-MX')),
      h('div', { className: 'wiz-nav' },
        h('button', { type: 'button', className: 'btn btn-plain', onClick: () => ir('inicio') }, 'Volver al inicio'),
        h('button', { type: 'button', className: 'btn btn-teal', 'data-testid': 'btn-consultar-mi-folio',
          onClick: () => ir('consultar', 'f=' + encodeURIComponent(ultimo.folio)) }, 'Consultar este folio')));
  } else {
    main = h(Inicio);
  }

  const activa = (t) => vista === t || (vista === 'exito' && t === 'reportar');
  return h('div', null,
    h('header', { className: 'hero' },
      h('div', { className: 'wrap' },
        h('div', { className: 'hero-top' },
          h('div', { className: 'brand' }, 'Vigía', h('span', null, 'SLP')),
          h('span', { className: 'badge-react' }, '⚛ Versión en React · Equipo 02 — Portal Web Ciudadano'),
          h('span', { className: 'estado-api', 'data-estado': salud.estado, 'data-testid': 'estado-api', role: 'status' }, salud.texto)),
        h('h1', null, 'Reporta un hecho en San Luis Potosí y sigue su folio'),
        h('p', null, 'Portal Web Ciudadano de VigíaSLP, del Equipo 02. Conectado a la API central (E1) y a la autenticación (E9).'),
        h('div', { className: 'hero-actions' },
          h('button', { type: 'button', className: 'btn btn-amber', onClick: () => ir('reportar') }, 'Levantar un reporte'),
          h('button', { type: 'button', className: 'btn btn-ghost', onClick: () => ir('consultar') }, 'Consultar un folio')))),
    h('main', { className: 'wrap' },
      h('nav', { className: 'tabs', 'aria-label': 'Secciones del portal' },
        PESTANAS.map(([id, txt]) => h('button', {
          key: id, type: 'button', className: 'tab' + (activa(id) ? ' active' : ''), 'aria-current': activa(id) ? 'page' : undefined,
          'data-testid': 'tab-' + id, onClick: () => ir(id),
        }, txt))),
      main,
      h('footer', null,
        h('p', null, h('strong', null, 'En una emergencia llama al 911'), ' · Denuncia anónima 089 · VigíaSLP no sustituye a la denuncia ante autoridades.'),
        h('p', null, 'VigíaSLP · Portal Web Ciudadano — Equipo 02 (E02): Paulo Jesús Hernández Jacobo (Líder/UX) · Jacob Alexander de la Rosa García · Jared Alejandro Galarza Limón · Axel Alejandro Leos Manzo (QA y Documentación). Ingeniería de Software II, UPSLP.'),
        h('p', { className: 'pie-enlaces' },
          h('a', { href: '#/acceso', 'data-testid': 'enlace-acceso' }, usuario ? `Personal: ${usuario.usuario} · ${usuario.rol}` : 'Acceso para personal'),
          h('span', null, 'Mapa provisional hasta la entrega de E3')))));
}

ReactDOM.createRoot(document.getElementById('root')).render(h(App));
