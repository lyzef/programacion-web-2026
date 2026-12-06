<?php

declare(strict_types=1);

require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/models/SupervisionModel.php';

/**
 * Endpoint de la pantalla de Supervisión de pedidos (solo rol administrador).
 *
 *   GET  supervision.php[?fecha=AAAA-MM-DD]
 *        -> pedidos de esa fecha (por defecto hoy; hoy incluye activos de días anteriores),
 *           umbral de retraso y usuario en sesión.
 *   GET  supervision.php?id=N     -> detalle del pedido con trazabilidad (historial).
 *   PUT  supervision.php?id=N     -> avanza el estado un solo paso.
 *        Cuerpo: {"estado_nuevo": "preparando" | "en_camino" | "entregado"}
 *        La cancelación NO se hace aquí: se captura el motivo en seguimiento-pedido.html.
 *
 * Autenticación: token JWT en la cabecera Authorization (ver requireAuth() en helpers.php).
 * El rol y el estado del usuario se consultan en la base de datos en cada petición.
 */

const SIGUIENTE_ESTADO = [
    'pendiente' => 'preparando',
    'preparando' => 'en_camino',
    'en_camino' => 'entregado',
];

function exigirAdministrador(SupervisionModel $modelo): array
{
    // Autenticación por token JWT (Authorization: Bearer). requireAuth() de helpers.php valida
    // la firma, que el usuario siga activo y su rol; responde 401/403 por sí misma.
    $usuario = requireAuth(['administrador']);

    return $usuario;
}

function leerFechaFiltro(SupervisionModel $modelo): string
{
    $fecha = isset($_GET['fecha']) && is_string($_GET['fecha']) ? trim($_GET['fecha']) : '';
    if ($fecha === '') {
        return $modelo->fechaHoy();
    }

    $partes = [];
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $fecha, $partes)
        || !checkdate((int) $partes[2], (int) $partes[3], (int) $partes[1])) {
        responder(['error' => 'La fecha debe tener el formato AAAA-MM-DD'], 422);
    }

    return $fecha;
}

$metodo = validarMetodo(['GET', 'PUT']);
header('Cache-Control: no-store');

try {
    $modelo = new SupervisionModel(conectar());
} catch (Throwable $error) {
    error_log('No se pudo conectar a la base de datos desde supervision.php: ' . $error->getMessage());
    responder(['error' => 'No se pudo conectar con la base de datos. Revisa el archivo .env.'], 500);
}

$usuario = exigirAdministrador($modelo);
$idPedido = isset($_GET['id']) ? (int) $_GET['id'] : 0;

try {
    if ($metodo === 'GET' && $idPedido <= 0) {
        $fecha = leerFechaFiltro($modelo);
        $listado = $modelo->listarPedidos($fecha);
        responder([
            'ahora' => $listado['ahora'],
            'fecha' => $fecha,
            'hoy' => $modelo->fechaHoy(),
            'umbral_retraso_minutos' => $modelo->obtenerUmbralRetraso(),
            'usuario' => [
                'id_usuario' => (int) $usuario['id_usuario'],
                'nombre' => $usuario['nombre_completo'],
                'rol' => $usuario['rol'],
            ],
            'pedidos' => $listado['pedidos'],
        ]);
    }

    if ($metodo === 'GET') {
        $detalle = $modelo->obtenerDetalle($idPedido);
        if (!$detalle) {
            responder(['error' => 'Pedido no encontrado'], 404);
        }
        responder($detalle);
    }

    // PUT: avance de estado, estrictamente hacia adelante y de uno en uno.
    if ($idPedido <= 0) {
        responder(['error' => 'Debes especificar el parámetro ?id= en la URL'], 422);
    }

    $entrada = leerJsonEntrada();
    $estadoNuevo = $entrada['estado_nuevo'] ?? null;
    if (!is_string($estadoNuevo)) {
        responder(['error' => 'Debes indicar el estado_nuevo del pedido'], 422);
    }
    if ($estadoNuevo === 'cancelado') {
        responder(['error' => 'Para cancelar un pedido usa la pantalla de seguimiento, donde se captura el motivo.'], 422);
    }

    $pedido = $modelo->obtenerPedido($idPedido);
    if (!$pedido) {
        responder(['error' => 'Pedido no encontrado'], 404);
    }

    if ((SIGUIENTE_ESTADO[$pedido['estado']] ?? null) !== $estadoNuevo) {
        responder([
            'error' => 'Este pedido ya cambió de estado. Se actualizará el tablero.',
            'estado_actual' => $pedido['estado'],
        ], 409);
    }

    if (!$modelo->avanzarEstado($idPedido, $pedido['estado'], $estadoNuevo, (int) $usuario['id_usuario'])) {
        responder(['error' => 'Otro usuario ya movió este pedido. Se actualizará el tablero.'], 409);
    }

    responder(['id_pedido' => $idPedido, 'estado' => $estadoNuevo]);
} catch (PDOException $error) {
    // Los triggers de la BD rechazan transiciones inválidas con SQLSTATE 45000.
    if (($error->errorInfo[0] ?? '') === '45000') {
        responder(['error' => (string) ($error->errorInfo[2] ?? 'Operación no permitida')], 409);
    }
    error_log('Error en supervision.php: ' . $error->getMessage());
    responder(['error' => 'Error interno al procesar la solicitud'], 500);
}
