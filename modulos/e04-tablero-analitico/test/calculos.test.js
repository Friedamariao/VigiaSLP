// Pruebas con conjuntos pequeños cuyo resultado se calcula a mano. Ejecutar: node --test test/
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../js/calculos.js");

// Dos colonias cuadradas: A en lon 0..1 y B en lon 1..2 (lat 0..1)
const A = { id: 1, nombre: "A", poligono: [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]] };
const B = { id: 2, nombre: "B", poligono: [[1, 0], [2, 0], [2, 1], [1, 1], [1, 0]] };
const COLONIAS = [A, B];

let n = 0;
const rep = (tipo, fecha, lat = 0.5, lon = 0.5, estado = "pendiente") =>
  ({ folio: "F" + ++n, tipo, fecha_hecho: fecha, estado, lat, lon });
const varios = (k, ...args) => Array.from({ length: k }, () => rep(...args));

test("punto dentro y fuera de un polígono", () => {
  assert.equal(C.puntoEnPoligono(0.5, 0.5, A.poligono), true);
  assert.equal(C.puntoEnPoligono(1.5, 0.5, A.poligono), false);
});

test("asigna la colonia correcta, sin coordenadas o fuera de toda colonia", () => {
  assert.equal(C.coloniaDe(0.5, 0.2, COLONIAS).nombre, "A");   // lat, lon
  assert.equal(C.coloniaDe(0.5, 1.7, COLONIAS).nombre, "B");
  assert.equal(C.coloniaDe(null, null, COLONIAS), null);
  assert.equal(C.coloniaDe(5, 5, COLONIAS), null);
});

test("el conteo oculta celdas con menos de 3 reportes", () => {
  const rs = [...varios(3, "RTR", "2026-10-01 10:00:00"), ...varios(2, "RCV", "2026-10-02 10:00:00")];
  assert.deepEqual(C.conteoPorColoniaTipo(rs, COLONIAS), [{ colonia_id: 1, colonia: "A", tipo: "RTR", total: 3 }]);
});

test("el conteo separa colonias", () => {
  const rs = [...varios(3, "RTR", "2026-10-01 10:00:00", 0.5, 0.5), ...varios(4, "RTR", "2026-10-01 10:00:00", 0.5, 1.5)];
  const filas = C.conteoPorColoniaTipo(rs, COLONIAS);
  assert.deepEqual(filas.map((f) => [f.colonia, f.total]), [["A", 3], ["B", 4]]);
});

test("VFS y rechazados no cuentan", () => {
  const a = rep("VFS", "2026-10-01 10:00:00");
  const b = rep("RTR", "2026-10-01 10:00:00", 0.5, 0.5, "rechazado");
  const c = rep("RTR", "2026-10-01 10:00:00");
  assert.deepEqual(C.filtrarPublicables([a, b, c]).map((r) => r.folio), [c.folio]);
});

test("el periodo incluye los extremos", () => {
  const a = rep("RTR", "2026-10-01 00:00:00"), b = rep("RTR", "2026-10-31 23:59:59"), c = rep("RTR", "2026-11-01 00:00:00");
  assert.deepEqual(C.filtrarPublicables([a, b, c], "2026-10-01", "2026-10-31").map((r) => r.folio), [a.folio, b.folio]);
});

test("el filtro por tipo deja solo ese tipo", () => {
  const rs = [rep("RTR", "2026-10-01 10:00:00"), rep("RCV", "2026-10-01 10:00:00")];
  assert.deepEqual(C.filtrarPublicables(rs, null, null, "RCV").map((r) => r.tipo), ["RCV"]);
});

test("el Top ordena, desempata por nombre y oculta tipos con menos de 3", () => {
  const rs = [
    ...varios(5, "RTR", "2026-10-01 10:00:00", 0.5, 1.5),   // B: 5
    ...varios(3, "RTR", "2026-10-01 10:00:00", 0.5, 0.5),   // A: 3
    ...varios(2, "RCV", "2026-10-01 10:00:00", 0.5, 0.5),   // A: +2 = 5
  ];
  const top = C.topColonias(rs, COLONIAS);
  assert.deepEqual(top.map((c) => [c.posicion, c.colonia, c.total]), [[1, "A", 5], [2, "B", 5]]);
  assert.deepEqual(top[0].por_tipo, { RTR: 3 });
});

test("el Top respeta el límite", () => {
  const rs = [...varios(3, "RTR", "2026-10-01 10:00:00", 0.5, 0.5), ...varios(4, "RTR", "2026-10-01 10:00:00", 0.5, 1.5)];
  assert.equal(C.topColonias(rs, COLONIAS, 1).length, 1);
});

test("tendencia: meses vacíos y variación no definida tras un mes con 0", () => {
  const rs = [...varios(4, "RTR", "2026-08-05 10:00:00"), ...varios(6, "RTR", "2026-10-05 10:00:00")];
  assert.deepEqual(C.tendenciaMensual(rs), [
    { mes: "2026-08", total: 4, variacion_pct: null },
    { mes: "2026-09", total: 0, variacion_pct: -100 },
    { mes: "2026-10", total: 6, variacion_pct: null },
  ]);
});

test("tendencia: variación positiva y cambio de año", () => {
  const rs = [...varios(4, "RTR", "2026-12-05 10:00:00"), ...varios(5, "RTR", "2027-01-05 10:00:00")];
  assert.deepEqual(C.tendenciaMensual(rs)[1], { mes: "2027-01", total: 5, variacion_pct: 25 });
});

test("tendencia sin datos", () => assert.deepEqual(C.tendenciaMensual([]), []));

test("FRA sin coordenadas cuenta en totales por tipo, pero no en ninguna colonia", () => {
  const rs = varios(4, "FRA", "2026-10-01 10:00:00", null, null);
  assert.deepEqual(C.totalesPorTipo(rs), [{ tipo: "FRA", total: 4 }]);
  assert.deepEqual(C.conteoPorColoniaTipo(rs, COLONIAS), []);
  assert.deepEqual(C.agregadosPorColonia(rs, COLONIAS), []);
});

test("agregados por colonia", () => {
  const rs = [...varios(3, "RTR", "2026-10-01 10:00:00", 0.5, 0.5), ...varios(2, "RCV", "2026-10-01 10:00:00", 0.5, 1.5)];
  assert.deepEqual(C.agregadosPorColonia(rs, COLONIAS), [{ colonia_id: 1, colonia: "A", total: 3 }]);
});

test("el CSV trae periodo, muestra, leyenda y los mismos valores que el conteo", () => {
  const rs = [...varios(3, "RTR", "2026-10-05 10:00:00"), ...varios(2, "RCV", "2026-10-05 10:00:00")];
  const lineas = C.aCSV(C.conteoPorColoniaTipo(rs, COLONIAS), "2026-10-01", "2026-10-31", 5).replace("﻿", "").trim().split("\r\n");
  assert.equal(lineas[0], "Periodo,2026-10-01 a 2026-10-31");
  assert.equal(lineas[1], "Muestra,5");
  assert.match(lineas[2], /no constituyen una cifra oficial/);
  assert.deepEqual(lineas.slice(4), ["Colonia,Tipo,Total", "A,RTR,3"]);
});

test("con los datos de demostración, PROV-08 y PROV-21 encabezan el Top", () => {
  const fs = require("fs"), path = require("path");
  const demo = JSON.parse(fs.readFileSync(path.join(__dirname, "../datos/reportes_demo.json"), "utf8"));
  const colonias = C.coloniasDeGeoJSON(JSON.parse(fs.readFileSync(path.join(__dirname, "../datos/colonias_provisionales.geojson"), "utf8")));
  const rs = C.filtrarPublicables(demo.reportes.datos, "2026-06-01", "2026-12-31");
  const top = C.topColonias(rs, colonias);
  assert.deepEqual(top.slice(0, 2).map((c) => c.colonia), ["PROV-08", "PROV-21"]);
});
