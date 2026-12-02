<?php
// Uso: php tests/test_api.php http://localhost/vigiaslp/api/v1
// Crea un reporte sintético en cada ejecución.
$base = rtrim($argv[1] ?? 'http://localhost/vigiaslp/api/v1', '/');
$fallas = 0;

function pedir(string $url, string $metodo = 'GET', ?array $cuerpo = null, string $extra = ''): array {
    $ctx = stream_context_create(['http' => [
        'method' => $metodo, 'ignore_errors' => true, 'timeout' => 10,
        'header' => "Content-Type: application/json\r\n" . ($extra === '' ? '' : "$extra\r\n"),
        'content' => $cuerpo === null ? '' : json_encode($cuerpo)]]);
    $r = @file_get_contents($url, false, $ctx);
    if ($r === false) { echo "Sin conexión: $url\n"; exit(1); }
    preg_match('/\s(\d{3})/', $http_response_header[0], $m);
    return [(int)$m[1], json_decode($r, true)];
}

function revisar(string $nombre, bool $ok): void {
    global $fallas;
    echo ($ok ? 'OK    ' : 'FALLA ') . $nombre . PHP_EOL;
    if (!$ok) $fallas++;
}

[$c] = pedir("$base/health");
revisar('health', $c === 200);
[$c, $r] = pedir("$base/version");
revisar('version', $c === 200 && $r['api'] === 'v1');
[$c, $r] = pedir("$base/catalogos/tipos-delito");
revisar('catálogo', $c === 200 && count($r['datos']) >= 12);
// Requiere php -S en localhost. Estas comprobaciones no cambian el catálogo.
[$c] = pedir("$base/catalogos/tipos-delito", 'POST', ['clave' => 'ZZZ']);
revisar('alta local permitida (datos incompletos = 400)', $c === 400);
[$c] = pedir("$base/catalogos/tipos-delito/QQQ", 'DELETE');
revisar('baja local permitida (inexistente = 404)', $c === 404);
[$c] = pedir("$base/catalogos/tipos-delito", 'POST', ['clave' => 'ZZZ'], 'Origin: http://otro.example');
revisar('otro origen sin clave = 403', $c === 403);

$nuevo = ['tipo' => 'RTR', 'lat' => 22.151234, 'lon' => -100.971234,
    'fecha_hecho' => '2026-11-01 10:00:00', 'descripcion' => 'Dato sintético', 'canal' => 'web'];
[$c, $r] = pedir("$base/reportes", 'POST', $nuevo);
revisar('crear reporte', $c === 201 && isset($r['folio']));
[$c] = pedir("$base/reportes", 'POST', ['lat' => 99] + $nuevo);
revisar('latitud inválida = 400', $c === 400);
[$c] = pedir("$base/reportes", 'POST', ['fecha_hecho' => '2999-01-01 00:00:00'] + $nuevo);
revisar('fecha futura = 400', $c === 400);
[$c, $r] = pedir("$base/reportes", 'POST', ['tipo' => 'VFS']);
revisar('VFS no se registra', $c === 200 && $r['registrado'] === false);

[$c, $r] = pedir("$base/reportes/radio?lat=22.15&lon=-100.97&metros=2000");
revisar('radio', $c === 200 && $r['meta']['total'] > 0);
revisar('no expone descripción', !isset($r['datos'][0]['descripcion']));
[$c] = pedir("$base/reportes/radio?lat=abc&lon=-100.97");
revisar('radio inválido = 400', $c === 400);
[$c, $r] = pedir("$base/reportes?bbox=-101.03,22.10,-100.90,22.20&por_pagina=5");
revisar('bbox y paginación', $c === 200 && count($r['datos']) === 5);
$p = rawurlencode('-101.03 22.10,-100.90 22.10,-100.90 22.20,-101.03 22.20,-101.03 22.10');
[$c, $r] = pedir("$base/reportes?poligono=$p");
revisar('polígono', $c === 200 && $r['meta']['total'] > 0);
[$c, $r] = pedir("$base/reportes?colonia=1&tipo=FRA&por_pagina=100");
revisar('FRA por colonia sin coordenadas', $c === 200 && count($r['datos']) > 0
    && count(array_filter($r['datos'], fn($f) => $f['lat'] !== null || $f['lon'] !== null)) === 0);
[$c, $r] = pedir("$base/reportes?desde=2026-11-01&hasta=2026-11-01&tipo=RTR");
revisar('fechas y tipo', $c === 200 && $r['meta']['total'] > 0);
[$c] = pedir("$base/reportes?desde=ayer");
revisar('fecha mal escrita = 400', $c === 400);
[$c, $r] = pedir("$base/geo/inversa?lat=22.15&lon=-100.99");
revisar('geocodificación inversa', $c === 200 && $r['colonia'] !== null && $r['ageb'] !== null);
[$c, $r] = pedir("$base/nada");
revisar('404 con formato estándar', $c === 404 && isset($r['error']['codigo']));

echo $fallas === 0 ? "Todas las pruebas pasaron\n" : "Fallas: $fallas\n";
exit($fallas ? 1 : 0);
