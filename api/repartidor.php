<?php

declare(strict_types=1);

require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/models/RepartidorModel.php';

/**
 * Endpoint de la Pantalla de repartidor (roles repartidor y administrador).
 *
 *   GET  repartidor.php?estado=en_camino|entregado   (por defecto en_camino)
 *   PUT  repartidor.php?id=N     -> termina la entrega (en_camino -> entregado)
 *                                   Cuerpo: {"estado_nuevo": "entregado"}
 *
 * Autenticación: token JWT en la cabecera Authorization (ver requireAuth() en helpers.php).
 * El rol y el estado del usuario se consultan en la base de datos en cada petición.
 */

function exigirRepartidor(RepartidorModel $modelo): array
{
    // Autenticación por token JWT (Authorization: Bearer). requireAuth() de helpers.php valida
    // la firma, que el usuario siga activo y su rol; responde 401/403 por sí misma.
    $usuario = requireAuth(['repartidor', 'administrador']);

    return $usuario;
}

$metodo = validarMetodo(['GET', 'PUT']);

try {
    $modelo = new RepartidorModel(conectar());
} catch (Throwable $error) {
    error_log('No se pudo conectar a la base de datos desde repartidor.php: ' . $error->getMessage());
    responder(['error' => 'No se pudo conectar con la base de datos. Revisa el archivo .env.'], 500);
}

$usuario = exigirRepartidor($modelo);

try {
    if ($metodo === 'GET') {
        $estado = $_GET['estado'] ?? 'en_camino';
        if (!in_array($estado, ['en_camino', 'entregado'], true)) {
            responder(['error' => 'El estado debe ser en_camino o entregado'], 422);
        }

        $listado = $modelo->listarPedidos($estado, $usuario);
        responder([
            'ahora' => $listado['ahora'],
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
    if (($entrada['estado_nuevo'] ?? null) !== 'entregado') {
        responder(['error' => 'El repartidor solo puede marcar pedidos como entregado'], 422);
    }

    $pedido = $modelo->obtenerPedido($idPedido);
    if (!$pedido) {
        responder(['error' => 'Pedido no encontrado'], 404);
    }
    if ($pedido['estado'] !== 'en_camino') {
        responder(['error' => 'Este pedido ya no está en camino. Se actualizará la pantalla.'], 409);
    }

    if (!$modelo->terminarEntrega($idPedido, (int) $usuario['id_usuario'])) {
        responder(['error' => 'Otro usuario ya movió este pedido. Se actualizará la pantalla.'], 409);
    }

    responder(['id_pedido' => $idPedido, 'estado' => 'entregado']);
} catch (PDOException $error) {
    // Los triggers de la BD rechazan transiciones inválidas con SQLSTATE 45000.
    if (($error->errorInfo[0] ?? '') === '45000') {
        responder(['error' => (string) ($error->errorInfo[2] ?? 'Operación no permitida')], 409);
    }
    error_log('Error en repartidor.php: ' . $error->getMessage());
    responder(['error' => 'Error interno al procesar la solicitud'], 500);
}
