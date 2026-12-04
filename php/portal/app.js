/**
 * Lógica principal del Portal Web Ciudadano Integrado VigíaSLP (E02 + E04 + E05 + E08 + E06/E07).
 */

import { crearApiReal } from './src/api.js';
import { CATALOGO_DELITOS, requiereOrientacion } from './src/catalog.js';
import {
  validarDescripcion,
  validarEvidencia,
  validarFechaHora,
  validarFolioUnificado,
  validarUbicacion,
} from './src/validation.js';
import { iniciarChatbot } from './chatbot.js';
import { iniciarConsolaModeracion } from './moderacion.js';

const api = crearApiReal('api/v1');

const estadoWizard = {
  paso: 1,
  tipo_delito: '',
  tipo_nombre: '',
  latitud: 22.1515,
  longitud: -100.9763,
  colonia_geo: 'Pendiente de verificar',
  ageb_geo: '',
  fecha_hora: '',
  descripcion: '',
  modalidad: 'anonimo',
  correo_verificado: '',
  evidencias: [],
};

let catalogoActivo = [...CATALOGO_DELITOS];
let oficialesCargados = false;

const $ = (id) => document.getElementById(id);

function fechaLocalInput(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/* ---------- Navegación entre apartados del sitio ---------- */
function mostrarVista(nombre) {
  const vistas = ['inicio', 'reportar', 'consultar', 'tablero', 'oficiales', 'moderacion'];
  const objetivo = vistas.includes(nombre) ? nombre : 'inicio';

  for (const v of vistas) {
    const el = $(`vista-${v}`);
    if (el) el.hidden = v !== objetivo;
  }

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('activo', btn.dataset.vista === objetivo);
  });

  if (location.hash !== `#${objetivo}`) {
    history.replaceState(null, '', `#${objetivo}`);
  }

  if (objetivo === 'oficiales' && !oficialesCargados) {
    cargarDatosOficialesE05();
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ---------- Carga inicial de estado e indicadores ---------- */
async function cargarResumenInicial() {
  const dot = $('estado-api-dot');
  const txt = $('estado-api-texto');
  try {
    await api.health();
    if (dot) dot.classList.add('ok');
    if (txt) txt.textContent = 'API Central E01 · E09 · E08 · E05 operativa';
  } catch {
    if (dot) dot.classList.remove('ok');
    if (txt) txt.textContent = 'API Central sin conexión (verifica XAMPP)';
  }

  try {
    const { delitos } = await api.getCatalogo();
    catalogoActivo = delitos;
  } catch {
    catalogoActivo = [...CATALOGO_DELITOS];
  }
  renderizarGridDelitos();

  try {
    const pub = await api.reportesPublicos(1);
    $('kpi-validados').textContent = String(pub?.meta?.total ?? '—');
  } catch {
    $('kpi-validados').textContent = 'Sin conexión';
  }

  try {
    const res = await api.incidenciaResumen();
    const total = res?.resumen?.incidencia_total;
    $('kpi-sesnsp').textContent = typeof total === 'number' ? total.toLocaleString('es-MX') : '—';
  } catch {
    $('kpi-sesnsp').textContent = 'Sin datos';
  }
}

/* ---------- Asistente de Reporte E02 (4 pasos) ---------- */
function mostrarAlertaWizard(msg = '') {
  const box = $('wizard-alerta');
  if (!msg) {
    box.hidden = true;
    box.textContent = '';
  } else {
    box.textContent = msg;
    box.hidden = false;
  }
}

function irAPaso(num) {
  estadoWizard.paso = num;
  mostrarAlertaWizard('');
  [1, 2, 3, 4].forEach((p) => {
    const panel = $(`panel-paso-${p}`);
    if (panel) panel.hidden = p !== num;
  });
  $('panel-exito').hidden = true;

  document.querySelectorAll('#wizard-pasos .paso-item').forEach((li) => {
    const p = Number(li.dataset.paso);
    li.classList.toggle('activo', p === num);
    li.classList.toggle('completado', p < num);
  });

  if (num === 2) verificarGeocodificacionInversa();
  if (num === 4) pintarResumen();
}

function renderizarGridDelitos() {
  const grid = $('grid-delitos');
  grid.replaceChildren();

  for (const d of catalogoActivo) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `delito-btn${d.clave === 'VFS' ? ' vfs' : ''}${estadoWizard.tipo_delito === d.clave ? ' seleccionado' : ''}`;
    btn.dataset.clave = d.clave;

    const tag = d.clave === 'VFS'
      ? 'Confidencial · Orientación 911/089'
      : d.publicable === 'por_colonia'
        ? 'Publicación por colonia'
        : d.publicable === 'aproximado'
          ? 'Ubicación aproximada'
          : 'Publicable en mapa (~110 m)';

    btn.innerHTML = `<span class="clave">${d.clave}</span><strong>${d.nombre}</strong><small>${tag}</small>`;
    btn.addEventListener('click', () => seleccionarDelito(d.clave, d.nombre));
    grid.append(btn);
  }
}

function seleccionarDelito(clave, nombre) {
  estadoWizard.tipo_delito = clave;
  estadoWizard.tipo_nombre = nombre || (catalogoActivo.find((x) => x.clave === clave)?.nombre || clave);
  mostrarAlertaWizard('');

  document.querySelectorAll('.delito-btn').forEach((b) => {
    b.classList.toggle('seleccionado', b.dataset.clave === clave);
  });

  const esVfs = requiereOrientacion(clave);
  $('panel-vfs').hidden = !esVfs;
  $('btn-p1-sig').disabled = esVfs || !clave;
}

async function verificarGeocodificacionInversa() {
  const lat = Number($('inp-lat').value);
  const lon = Number($('inp-lon').value);
  const txt = $('geo-inversa-texto');

  const val = validarUbicacion(lat, lon);
  if (!val.valido) {
    txt.textContent = `Error: ${val.error}`;
    estadoWizard.colonia_geo = 'Fuera de cobertura';
    estadoWizard.ageb_geo = '';
    return;
  }

  txt.textContent = 'Consultando polígonos reales E05…';
  try {
    const res = await api.geoInversa(lat, lon);
    const col = res?.colonia?.nombre || 'San Luis Potosí Capital';
    const ageb = res?.ageb?.clave || 'N/D';
    estadoWizard.colonia_geo = col;
    estadoWizard.ageb_geo = ageb;
    txt.textContent = `Colonia: ${col} · AGEB INEGI: ${ageb}`;
  } catch {
    estadoWizard.colonia_geo = 'San Luis Potosí Capital';
    estadoWizard.ageb_geo = '';
    txt.textContent = 'Coordenada válida dentro del municipio de SLP.';
  }
}

function pintarResumen() {
  const dl = $('resumen-reporte');
  const pares = [
    ['Categoría', `${estadoWizard.tipo_nombre} (${estadoWizard.tipo_delito})`],
    ['Ubicación', `${estadoWizard.latitud.toFixed(5)}, ${estadoWizard.longitud.toFixed(5)} · ${estadoWizard.colonia_geo}`],
    ['Fecha del hecho', estadoWizard.fecha_hora.replace('T', ' ')],
    ['Modalidad', estadoWizard.modalidad === 'identificado' ? `Identificado (${estadoWizard.correo_verificado})` : 'Anónimo'],
    ['Descripción', estadoWizard.descripcion],
    ['Evidencias validadas', estadoWizard.evidencias.length ? `${estadoWizard.evidencias.length} archivo(s) JPG/PNG` : 'Ninguna'],
  ];
  dl.replaceChildren();
  for (const [k, v] of pares) {
    const dt = document.createElement('dt');
    dt.textContent = k;
    const dd = document.createElement('dd');
    dd.textContent = v;
    dl.append(dt, dd);
  }
}

function reiniciarWizard() {
  estadoWizard.tipo_delito = '';
  estadoWizard.tipo_nombre = '';
  estadoWizard.descripcion = '';
  estadoWizard.evidencias = [];
  $('inp-descripcion').value = '';
  $('desc-count').textContent = '0';
  $('inp-evidencia').value = '';
  $('inp-fecha').value = fechaLocalInput();
  $('panel-vfs').hidden = true;
  $('btn-p1-sig').disabled = true;
  renderizarGridDelitos();
  irAPaso(1);
}

/* ---------- Consulta por folio (E02 + E08) ---------- */
async function ejecutarConsultaFolio(folioRaw) {
  const folio = String(folioRaw || '').trim().toUpperCase();
  const errBox = $('consulta-error');
  const card = $('consulta-resultado');
  errBox.hidden = true;
  card.hidden = true;

  const val = validarFolioUnificado(folio);
  if (!val.valido) {
    errBox.textContent = val.error;
    errBox.hidden = false;
    return;
  }

  try {
    const data = await api.consultarFolio(folio);
    const estado = data.estado || 'pendiente';
    const etiqueta = data.estado_etiqueta || estado;

    $('res-folio').textContent = data.folio || folio;
    const badge = $('res-estado-badge');
    badge.textContent = etiqueta;
    badge.className = `badge-estado ${estado}`;

    const pasos = $('res-ciclo-vida').querySelectorAll('li');
    pasos[0].classList.toggle('activo', ['pendiente', 'en_revision', 'validado', 'rechazado', 'duplicado'].includes(estado));
    pasos[1].classList.toggle('activo', ['en_revision', 'validado', 'rechazado', 'duplicado'].includes(estado));
    pasos[2].classList.toggle('activo', ['validado', 'rechazado', 'duplicado'].includes(estado));
    pasos[2].textContent = ['validado', 'rechazado', 'duplicado'].includes(estado)
      ? `3. ${etiqueta}`
      : '3. Resolución final';

    const mensajes = {
      pendiente: 'Tu reporte fue recibido correctamente y espera ser tomado por un moderador (E08).',
      en_revision: 'Un moderador está revisando la coherencia del reporte y posibles duplicados.',
      validado: 'Reporte validado y publicado en la capa ciudadana del mapa y del Tablero Analítico (E04).',
      rechazado: 'Reporte marcado como rechazado durante moderación; no aparece en la vista pública.',
      duplicado: 'Reporte agrupado como duplicado de otro incidente cercano ya registrado.',
    };
    $('res-estado-detalle').textContent = mensajes[estado] || 'Estado obtenido desde la API central VigíaSLP.';
    card.hidden = false;
  } catch (e) {
    errBox.textContent = e.status === 404
      ? `No se encontró ningún reporte registrado con el folio ${folio}.`
      : `Error al consultar la API: ${e.message}`;
    errBox.hidden = false;
  }
}

/* ---------- Datos Oficiales SESNSP (E05) ---------- */
async function cargarDatosOficialesE05() {
  oficialesCargados = true;
  try {
    const [resumen, fuentes] = await Promise.all([api.incidenciaResumen(), api.fuentesOficiales()]);

    const tbodyAnios = $('tbody-sesnsp-anios');
    tbodyAnios.replaceChildren();
    for (const fila of resumen.por_anio || []) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td><strong>${fila.anio}</strong></td><td>${fila.registros.toLocaleString('es-MX')}</td><td>${fila.incidencia.toLocaleString('es-MX')}</td>`;
      tbodyAnios.append(tr);
    }

    const tbodyTipos = $('tbody-sesnsp-tipos');
    tbodyTipos.replaceChildren();
    for (const fila of (resumen.por_tipo || []).slice(0, 10)) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td>${fila.tipo_delito_sesnsp}</td><td><strong>${fila.incidencia.toLocaleString('es-MX')}</strong></td>`;
      tbodyTipos.append(tr);
    }

    const contFuentes = $('lista-fuentes-e05');
    contFuentes.replaceChildren();
    for (const f of fuentes.datos || []) {
      const card = document.createElement('div');
      card.className = 'fuente-item';
      card.innerHTML = `<strong>${f.codigo} · ${f.nombre}</strong><div>${f.institucion}${f.version ? ` (${f.version})` : ''}</div><small>Estado: ${f.estado_validacion}</small>`;
      contFuentes.append(card);
    }
  } catch (e) {
    $('tbody-sesnsp-anios').innerHTML = `<tr><td colspan="3">Error al cargar datos E05: ${e.message}</td></tr>`;
  }
}

/* ---------- Eventos del DOM ---------- */
function enlazarEventos() {
  document.querySelectorAll('[data-vista]').forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.preventDefault();
      mostrarVista(el.dataset.vista);
    });
  });

  // Wizard E02
  $('btn-reiniciar-wizard').addEventListener('click', reiniciarWizard);
  $('btn-cambiar-desde-vfs').addEventListener('click', () => {
    estadoWizard.tipo_delito = '';
    $('panel-vfs').hidden = true;
    $('btn-p1-sig').disabled = true;
    renderizarGridDelitos();
  });
  $('btn-p1-sig').addEventListener('click', () => irAPaso(2));
  $('btn-p2-ant').addEventListener('click', () => irAPaso(1));

  $('sel-colonia-rapida').addEventListener('change', (ev) => {
    if (!ev.target.value) return;
    const [la, lo] = ev.target.value.split(',');
    $('inp-lat').value = Number(la).toFixed(6);
    $('inp-lon').value = Number(lo).toFixed(6);
    verificarGeocodificacionInversa();
  });

  $('btn-verificar-geo').addEventListener('click', verificarGeocodificacionInversa);

  $('btn-gps-web').addEventListener('click', () => {
    if (!navigator.geolocation) {
      mostrarAlertaWizard('Tu navegador no soporta geolocalización GPS. Selecciona una colonia o ingresa coordenadas.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        $('inp-lat').value = pos.coords.latitude.toFixed(6);
        $('inp-lon').value = pos.coords.longitude.toFixed(6);
        verificarGeocodificacionInversa();
      },
      () => mostrarAlertaWizard('No se obtuvo permiso de ubicación GPS. Elige una colonia de referencia o ingresa coordenadas.')
    );
  });

  $('btn-p2-sig').addEventListener('click', () => {
    const lat = Number($('inp-lat').value);
    const lon = Number($('inp-lon').value);
    const val = validarUbicacion(lat, lon);
    if (!val.valido) {
      mostrarAlertaWizard(val.error);
      return;
    }
    estadoWizard.latitud = lat;
    estadoWizard.longitud = lon;
    if (!$('inp-fecha').value) $('inp-fecha').value = fechaLocalInput();
    irAPaso(3);
  });

  $('btn-p3-ant').addEventListener('click', () => irAPaso(2));

  document.querySelectorAll('input[name="modalidad"]').forEach((r) => {
    r.addEventListener('change', () => {
      $('wrap-correo').hidden = r.value !== 'identificado' || !r.checked;
    });
  });

  $('inp-descripcion').addEventListener('input', (ev) => {
    $('desc-count').textContent = String(ev.target.value.trim().length);
  });

  $('btn-p3-sig').addEventListener('click', () => {
    const fechaVal = $('inp-fecha').value;
    const vf = validarFechaHora(fechaVal);
    if (!vf.valido) return mostrarAlertaWizard(vf.error);

    const desc = $('inp-descripcion').value.trim();
    const vd = validarDescripcion(desc);
    if (!vd.valido) return mostrarAlertaWizard(vd.error);

    const mod = document.querySelector('input[name="modalidad"]:checked')?.value || 'anonimo';
    const correo = $('inp-correo').value.trim();
    if (mod === 'identificado' && !correo.includes('@')) {
      return mostrarAlertaWizard('Ingresa un correo electrónico válido para la modalidad identificada.');
    }

    const archivos = Array.from($('inp-evidencia').files || []);
    if (archivos.length) {
      const ve = validarEvidencia(archivos);
      if (!ve.valido) return mostrarAlertaWizard(ve.error);
    }

    estadoWizard.fecha_hora = fechaVal;
    estadoWizard.descripcion = desc;
    estadoWizard.modalidad = mod;
    estadoWizard.correo_verificado = correo;
    estadoWizard.evidencias = archivos;
    irAPaso(4);
  });

  $('btn-p4-ant').addEventListener('click', () => irAPaso(3));

  $('btn-enviar-reporte').addEventListener('click', async () => {
    if (!$('chk-aviso').checked) {
      return mostrarAlertaWizard('Debes confirmar el aviso ciudadano antes de enviar.');
    }
    const btn = $('btn-enviar-reporte');
    btn.disabled = true;
    mostrarAlertaWizard('');
    try {
      const res = await api.crearReporte(estadoWizard);
      const folio = res.folio || 'SIN-FOLIO';
      $('folio-resultado').textContent = folio;
      $('panel-paso-4').hidden = true;
      $('panel-exito').hidden = false;
      $('btn-ir-consultar-folio').onclick = () => {
        $('inp-folio-consulta').value = folio;
        mostrarVista('consultar');
        ejecutarConsultaFolio(folio);
      };
    } catch (e) {
      const msg = e.status === 429
        ? 'Límite temporal de envíos alcanzado (seguridad E09: máx. 10 reportes cada 10 minutos). Intenta de nuevo en unos minutos.'
        : `No se pudo registrar el reporte: ${e.message}`;
      mostrarAlertaWizard(msg);
    } finally {
      btn.disabled = false;
    }
  });

  $('btn-copiar-folio').addEventListener('click', async () => {
    const f = $('folio-resultado').textContent;
    try {
      await navigator.clipboard.writeText(f);
      $('btn-copiar-folio').textContent = 'Copiado';
      setTimeout(() => { $('btn-copiar-folio').textContent = 'Copiar folio'; }, 1800);
    } catch { /* sin portapapeles */ }
  });

  $('btn-nuevo-reporte-despues').addEventListener('click', reiniciarWizard);

  // Consulta por folio
  $('form-consultar-folio').addEventListener('submit', (ev) => {
    ev.preventDefault();
    ejecutarConsultaFolio($('inp-folio-consulta').value);
  });
  $('btn-demo-folio').addEventListener('click', () => {
    $('inp-folio-consulta').value = 'E08-DEMO-001';
    ejecutarConsultaFolio('E08-DEMO-001');
  });

  // Controles del apartado Tablero Analítico E04
  const iframeE04 = $('iframe-tablero-e04');
  $('btn-tablero-vivo').addEventListener('click', () => { iframeE04.src = 'tablero/tablero.html'; });
  $('btn-tablero-demo').addEventListener('click', () => { iframeE04.src = 'tablero/tablero.html?fuente=demo'; });
  $('btn-tablero-recargar').addEventListener('click', () => { iframeE04.contentWindow?.location.reload(); });
}

/* ---------- Inicialización ---------- */
$('inp-fecha').value = fechaLocalInput();
enlazarEventos();

iniciarChatbot({
  api,
  alIrAReportar: (clavePre = '', descPre = '') => {
    mostrarVista('reportar');
    if (clavePre && clavePre !== 'VFS') {
      seleccionarDelito(clavePre);
      if (descPre && descPre.length >= 20) {
        $('inp-descripcion').value = descPre;
        $('desc-count').textContent = String(descPre.length);
      }
      irAPaso(2);
    } else {
      irAPaso(1);
    }
  },
  alIrATablero: () => mostrarVista('tablero'),
  alIrAConsultar: (folio) => {
    mostrarVista('consultar');
    if (folio) {
      $('inp-folio-consulta').value = folio;
      ejecutarConsultaFolio(folio);
    }
  },
});

iniciarConsolaModeracion({
  apiBase: 'api/v1',
  alCambiarDatos: () => {
    cargarResumenInicial();
    const iframe = $('iframe-tablero-e04');
    if (iframe && iframe.contentWindow) iframe.contentWindow.location.reload();
  },
});

cargarResumenInicial();
const hashInicial = (location.hash || '#inicio').replace('#', '');
mostrarVista(hashInicial);
