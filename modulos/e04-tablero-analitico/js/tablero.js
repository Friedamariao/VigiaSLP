/* Tablero de incidencia de E04. Pide los reportes a la api del E01, calcula con Calculos y dibuja. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const graficas = {};
  let fuente, colonias, reportesPeriodo = [], periodoCargado = null;
  const cache = new Map();   // "desde|hasta" -> {hora, reportes}

  const hoy = () => new Date();
  const aISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  function elegirFuente() {
    const usarDemo = new URLSearchParams(location.search).get("fuente") === "demo";
    return usarDemo ? window.Fuentes.FuenteDemo : window.Fuentes.FuenteE01;
  }

  async function reportesDelPeriodo(desde, hasta) {
    const clave = desde + "|" + hasta;
    const guardado = cache.get(clave);
    if (guardado && Date.now() - guardado.hora < window.CONFIG.CACHE_SEGUNDOS * 1000) return guardado.reportes;
    const reportes = await fuente.reportes(desde, hasta);
    cache.set(clave, { hora: Date.now(), reportes });
    return reportes;
  }

  function dibujar(id, tipo, etiquetas, valores, opciones = {}) {
    if (graficas[id]) graficas[id].destroy();
    graficas[id] = new Chart($(id), {
      type: tipo,
      data: { labels: etiquetas, datasets: [{ label: "Reportes", data: valores, backgroundColor: "#1f3a5f", borderColor: "#1f3a5f" }] },
      options: { maintainAspectRatio: false, plugins: { legend: { display: false } }, ...opciones },
    });
  }

  // El mes de la fecha final se marca "(en curso)" si todavía no terminó.
  function etiquetaMes(mes, hasta) {
    const fin = new Date(hasta + "T00:00:00");
    const ultimoDia = new Date(fin.getFullYear(), fin.getMonth() + 1, 0).getDate();
    return mes === hasta.slice(0, 7) && fin.getDate() < ultimoDia ? `${mes} (en curso)` : mes;
  }

  function leerFiltros() {
    return { desde: $("desde").value, hasta: $("hasta").value, tipo: $("tipo").value || null };
  }

  function pintar() {
    const { desde, hasta, tipo } = leerFiltros();
    const rs = Calculos.filtrarPublicables(reportesPeriodo, desde, hasta, tipo);
    const top = Calculos.topColonias(rs, colonias, 10);
    const tendencia = Calculos.tendenciaMensual(rs);
    const porTipo = Calculos.totalesPorTipo(rs);
    const conteo = Calculos.conteoPorColoniaTipo(rs, colonias);

    dibujar("gTop", "bar", top.map((c) => c.colonia), top.map((c) => c.total),
      { indexAxis: "y", scales: { y: { ticks: { autoSkip: false } } } });
    dibujar("gTendencia", "line", tendencia.map((m) => etiquetaMes(m.mes, hasta)), tendencia.map((m) => m.total));
    dibujar("gTipo", "bar", porTipo.map((t) => t.tipo), porTipo.map((t) => t.total));

    $("tabla").tBodies[0].replaceChildren(...conteo.slice(0, 50).map((f) => {
      const tr = document.createElement("tr");
      for (const v of [f.colonia, f.tipo, f.total]) {
        const td = document.createElement("td");
        td.textContent = v;
        tr.append(td);
      }
      return tr;
    }));
    $("vacio").hidden = rs.length > 0;
    $("aviso").textContent =
      `Periodo: ${desde} a ${hasta} · Muestra: ${rs.length} reportes · Fuente: ${fuente.nombre}. ${Calculos.LEYENDA}`;
    pintar.ultimo = { conteo, desde, hasta, muestra: rs.length };
  }

  async function cargarPeriodo() {
    $("error").hidden = true;
    const { desde, hasta } = leerFiltros();
    if (desde > hasta) {
      $("error").textContent = "La fecha inicial no puede ser posterior a la final.";
      $("error").hidden = false;
      return;
    }
    try {
      if (periodoCargado !== desde + "|" + hasta) {
        reportesPeriodo = await reportesDelPeriodo(desde, hasta);
        periodoCargado = desde + "|" + hasta;
      }
      pintar();
    } catch (e) {
      $("error").textContent = "No se pudieron cargar los datos: " + e.message +
        ". Revisa que la API de E01 esté encendida (o abre la página con ?fuente=demo).";
      $("error").hidden = false;
    }
  }

  function exportarCSV() {
    if (!pintar.ultimo) return;
    const { conteo, desde, hasta, muestra } = pintar.ultimo;
    const blob = new Blob([Calculos.aCSV(conteo, desde, hasta, muestra)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "incidencia_por_colonia.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function iniciar() {
    fuente = elegirFuente();
    const fin = hoy();
    const ini = new Date(fin);
    ini.setDate(ini.getDate() - window.CONFIG.DIAS_PERIODO_DEFECTO);
    $("hasta").value = aISO(fin);
    $("desde").value = aISO(ini);
    try {
      colonias = Calculos.coloniasDeGeoJSON(await window.Fuentes.pedirJSON("datos/colonias_provisionales.geojson"));
    } catch (e) {
      $("error").textContent = "No se pudo leer el archivo de colonias: " + e.message +
        ". Abre la página desde un servidor (ver README), no con doble clic.";
      $("error").hidden = false;
      return;
    }
    try {
      for (const t of await fuente.tipos()) {
        if (t.clave !== Calculos.TIPO_EXCLUIDO) $("tipo").add(new Option(`${t.clave} · ${t.nombre}`, t.clave));
      }
    } catch (e) { /* el filtro queda solo con "Todos"; el error se muestra al cargar los datos */ }
    $("filtros").addEventListener("submit", (ev) => { ev.preventDefault(); cargarPeriodo(); });
    $("tipo").addEventListener("change", cargarPeriodo);
    $("csv").addEventListener("click", exportarCSV);
    cargarPeriodo();
  }
  iniciar();
})();
