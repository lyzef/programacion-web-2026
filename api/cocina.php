<?php

declare(strict_types=1);

require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/models/CocinaModel.php';

/**
 * Endpoint de la Pantalla de cocina (solo roles cocinero y administrador).
 *
 *   GET  cocina.php            -> pedidos activos + entregados del día + usuario y umbral de retraso
 *   PUT  cocina.php?id=N       -> avanza el estado. Cuerpo: {"estado_nuevo": "preparando" | "en_camino"}
 *
 * Autenticación: token JWT en la cabecera Authorization (ver requireAuth() en helpers.php).
 * El rol y el estado del usuario se consultan en la base de datos en cada petición.
 */

const SIGUIENTE_ESTADO = [
    'pendiente' => 'preparando',
    'preparando' => 'en_camino',
];

function exigirPersonalDeCocina(CocinaModel $cocina): array
{
    // Autenticación por token JWT (Authorization: Bearer). requireAuth() de helpers.php valida
    // la firma, que el usuario siga activo y su rol; responde 401/403 por sí misma.
    $usuario = requireAuth(['cocinero', 'administrador']);

    return $usuario;
}

$metodo = validarMetodo(['GET', 'PUT']);

try {
    $cocina = new CocinaModel(conectar());
} catch (Throwable $error) {
    error_log('No se pudo conectar a la base de datos desde cocina.php: ' . $error->getMessage());
    responder(['error' => 'No se pudo conectar con la base de datos. Revisa el archivo .env.'], 500);
}

$usuario = exigirPersonalDeCocina($cocina);

try {
    if ($metodo === 'GET') {
        $listado = $cocina->listarPedidos();
        responder([
            'ahora' => $listado['ahora'],
            'umbral_retraso_minutos' => $cocina->obtenerUmbralRetraso(),
            'usuario' => [
                'id_usuario' => (int) $usuario['id_usuario'],
                'nombre' => $usuario['nombre_completo'],
                'rol' => $usuario['rol'],
            ],
            'pedidos' => $listado['pedidos'],
        ]);
    }

    $idPedido = isset($_GET['id']) ? (int) $_GET['id'] : 0;
    if ($idPedido <= 0) {
        responder(['error' => 'Debes especificar el parámetro ?id= en la URL'], 422);
    }

    $entrada = leerJsonEntrada();
    $estadoNuevo = $entrada['estado_nuevo'] ?? null;
    if (!is_string($estadoNuevo)) {
        responder(['error' => 'Debes indicar el estado_nuevo del pedido'], 422);
    }

    $pedido = $cocina->obtenerPedido($idPedido);
    if (!$pedido) {
        responder(['error' => 'Pedido no encontrado'], 404);
    }

    // La cocina solo avanza hacia adelante: pendiente -> preparando -> en_camino.
    if ((SIGUIENTE_ESTADO[$pedido['estado']] ?? null) !== $estadoNuevo) {
        responder([
            'error' => 'Este pedido ya cambió de estado. Se actualizará la pantalla.',
            'estado_actual' => $pedido['estado'],
        ], 409);
    }

    $aplicado = $cocina->avanzarEstado($idPedido, $pedido['estado'], $estadoNuevo, (int) $usuario['id_usuario']);
    if (!$aplicado) {
        responder(['error' => 'Otro usuario ya movió este pedido. Se actualizará la pantalla.'], 409);
    }

    responder(['id_pedido' => $idPedido, 'estado' => $estadoNuevo]);
} catch (PDOException $error) {
    // Los triggers de la BD rechazan transiciones inválidas con SQLSTATE 45000.
    if (($error->errorInfo[0] ?? '') === '45000') {
        responder(['error' => (string) ($error->errorInfo[2] ?? 'Operación no permitida')], 409);
    }
    error_log('Error en cocina.php: ' . $error->getMessage());
    responder(['error' => 'Error interno al procesar la solicitud'], 500);
}
