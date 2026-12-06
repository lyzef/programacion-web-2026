<?php

declare(strict_types=1);

require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/models/ReporteVentasModel.php';

/**
 * Endpoint del Reporte de ventas (solo rol administrador). Solo lectura.
 *
 *   GET reporte_ventas.php?desde=AAAA-MM-DD&hasta=AAAA-MM-DD[&metodo_pago=...][&estado=...]
 *       -> KPIs, ventas por día, Top 5 de platillos y tabla de ventas del periodo.
 *          Sin fechas: del primer día del mes en curso a hoy.
 *   GET reporte_ventas.php?id=N
 *       -> platillos y extras de un folio.
 *
 * Autenticación: token JWT en la cabecera Authorization (ver requireAuth() en helpers.php).
 * El rol y el estado del usuario se consultan en la base de datos en cada petición.
 */

const METODOS_PAGO = ['todos', 'efectivo', 'transferencia'];
const ESTADOS_PEDIDO = ['todos', 'pendiente', 'preparando', 'en_camino', 'entregado', 'cancelado'];
const MAX_DIAS_RANGO = 366;

function exigirAdministrador(ReporteVentasModel $modelo): array
{
    // Autenticación por token JWT (Authorization: Bearer). requireAuth() de helpers.php valida
    // la firma, que el usuario siga activo y su rol; responde 401/403 por sí misma.
    $usuario = requireAuth(['administrador']);

    return $usuario;
}

function leerFecha(string $clave, string $porDefecto): string
{
    $valor = isset($_GET[$clave]) && is_string($_GET[$clave]) ? trim($_GET[$clave]) : '';
    if ($valor === '') {
        return $porDefecto;
    }

    $partes = [];
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $valor, $partes)
        || !checkdate((int) $partes[2], (int) $partes[3], (int) $partes[1])) {
        responder(['error' => 'La fecha debe tener un formato válido (AAAA-MM-DD)'], 422);
    }

    return $valor;
}

function leerOpcion(string $clave, array $permitidas): string
{
    $valor = isset($_GET[$clave]) && is_string($_GET[$clave]) ? trim($_GET[$clave]) : 'todos';
    if (!in_array($valor, $permitidas, true)) {
        responder(['error' => "El valor de «$clave» no es válido"], 422);
    }

    return $valor;
}

validarMetodo(['GET']);
header('Cache-Control: no-store');

try {
    $modelo = new ReporteVentasModel(conectar());
} catch (Throwable $error) {
    error_log('No se pudo conectar a la base de datos desde reporte_ventas.php: ' . $error->getMessage());
    responder(['error' => 'No se pudo conectar con la base de datos. Revisa el archivo .env.'], 500);
}

$usuario = exigirAdministrador($modelo);

try {
    $idPedido = isset($_GET['id']) ? (int) $_GET['id'] : 0;
    if ($idPedido > 0) {
        $detalle = $modelo->obtenerDetalle($idPedido);
        if (!$detalle) {
            responder(['error' => 'Pedido no encontrado'], 404);
        }
        responder($detalle);
    }

    $hoy = $modelo->fechaHoy();
    $desde = leerFecha('desde', substr($hoy, 0, 8) . '01');
    $hasta = leerFecha('hasta', $hoy);
    $metodo = leerOpcion('metodo_pago', METODOS_PAGO);
    $estado = leerOpcion('estado', ESTADOS_PEDIDO);

    if ($desde > $hasta) {
        responder(['error' => 'La fecha de inicio no puede ser posterior a la fecha de fin'], 422);
    }
    $dias = (int) ((strtotime($hasta) - strtotime($desde)) / 86400) + 1;
    if ($dias > MAX_DIAS_RANGO) {
        responder(['error' => 'El rango de fechas no puede superar ' . MAX_DIAS_RANGO . ' días'], 422);
    }

    [$ventas, $truncado] = $modelo->listarVentas($desde, $hasta, $metodo, $estado);

    responder([
        'hoy' => $hoy,
        'filtros' => ['desde' => $desde, 'hasta' => $hasta, 'metodo_pago' => $metodo, 'estado' => $estado],
        'usuario' => [
            'id_usuario' => (int) $usuario['id_usuario'],
            'nombre' => $usuario['nombre_completo'],
            'rol' => $usuario['rol'],
        ],
        'kpis' => $modelo->obtenerResumen($desde, $hasta, $metodo),
        'ventas_por_dia' => $modelo->obtenerVentasPorDia($desde, $hasta, $metodo),
        'top_platillos' => $modelo->obtenerTopPlatillos($desde, $hasta, $metodo),
        'ventas' => $ventas,
        'ventas_truncadas' => $truncado,
    ]);
} catch (PDOException $error) {
    error_log('Error en reporte_ventas.php: ' . $error->getMessage());
    responder(['error' => 'Error interno al procesar la solicitud'], 500);
}
