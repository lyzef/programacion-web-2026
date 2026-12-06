<?php

declare(strict_types=1);

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/models/SeguimientoModel.php';

/**
 * Endpoint de la pantalla de Seguimiento de pedido.
 *
 *   GET  pedido.php?id=N        (o ?folio=CJR-AAAAMMDD-00001)
 *        -> pedido con items, extras e historial. Solo el cliente dueño o un administrador.
 *   PUT  pedido.php?id=N        -> cancela el pedido (solo administrador).
 *        Cuerpo: {"estado_nuevo": "cancelado", "motivo_cancelacion": "5 a 200 caracteres"}
 *
 * La autenticación usa el JWT (Authorization: Bearer) del módulo de login; requireAuth()
 * vuelve a consultar rol y estado del usuario en la base de datos en cada petición.
 */

const MOTIVO_MIN = 5;
const MOTIVO_MAX = 200;

function resolverIdPedido(SeguimientoModel $modelo): int
{
    $folio = isset($_GET['folio']) && is_string($_GET['folio']) ? trim($_GET['folio']) : '';
    if ($folio !== '') {
        $id = $modelo->buscarIdPorFolio($folio);
        return $id ?? 0;
    }

    $id = isset($_GET['id']) ? (int) $_GET['id'] : 0;
    if ($id <= 0) {
        responder(['error' => 'Debes especificar el parámetro ?id= o ?folio= en la URL'], 422);
    }

    return $id;
}

/**
 * Devuelve el pedido solo si el usuario puede verlo. Para un cliente que no es el
 * dueño responde igual que si no existiera, para no revelar qué folios existen.
 */
function cargarPedidoAutorizado(SeguimientoModel $modelo, int $idPedido, array $usuario): array
{
    $esAdmin = $usuario['rol'] === 'administrador';
    $datos = $idPedido > 0 ? $modelo->obtenerPedidoCompleto($idPedido, $esAdmin) : null;

    if (!$datos || (!$esAdmin && (int) $datos['pedido']['id_usuario'] !== (int) $usuario['id_usuario'])) {
        responder(['error' => 'Pedido no encontrado'], 404);
    }

    return $datos;
}

function armarRespuesta(array $datos, array $usuario): array
{
    $esAdmin = $usuario['rol'] === 'administrador';
    $pedido = $datos['pedido'];
    unset($pedido['id_usuario']);

    return [
        'ahora' => $datos['ahora'],
        'usuario' => [
            'id_usuario' => (int) $usuario['id_usuario'],
            'nombre' => $usuario['nombre_completo'],
            'rol' => $usuario['rol'],
        ],
        'puede_cancelar' => $esAdmin && in_array($pedido['estado'], ['pendiente', 'preparando', 'en_camino'], true),
        'pedido' => $pedido,
    ];
}

$metodo = validarMetodo(['GET', 'PUT']);
header('Cache-Control: no-store');

try {
    $modelo = new SeguimientoModel(conectar());
} catch (Throwable $error) {
    error_log('No se pudo conectar a la base de datos desde pedido.php: ' . $error->getMessage());
    responder(['error' => 'No se pudo conectar con la base de datos. Revisa el archivo .env.'], 500);
}

$usuario = requireAuth();

try {
    $idPedido = resolverIdPedido($modelo);

    if ($metodo === 'GET') {
        $datos = cargarPedidoAutorizado($modelo, $idPedido, $usuario);
        responder(armarRespuesta($datos, $usuario));
    }

    // PUT: solo el administrador puede cancelar desde esta pantalla.
    if ($usuario['rol'] !== 'administrador') {
        responder(['error' => 'Solo el administrador puede cancelar pedidos.'], 403);
    }

    $entrada = leerJsonEntrada();
    if (($entrada['estado_nuevo'] ?? null) !== 'cancelado') {
        responder(['error' => 'Desde esta pantalla solo se permite cambiar el estado a cancelado'], 422);
    }

    $motivo = $entrada['motivo_cancelacion'] ?? null;
    if (!is_string($motivo)) {
        responder(['error' => 'El motivo de cancelación es obligatorio'], 422);
    }
    $motivo = trim($motivo);
    $largo = mb_strlen($motivo);
    if ($largo < MOTIVO_MIN || $largo > MOTIVO_MAX) {
        responder(['error' => 'El motivo de cancelación debe tener entre 5 y 200 caracteres'], 422);
    }

    $datos = cargarPedidoAutorizado($modelo, $idPedido, $usuario);
    if (!$modelo->cancelar($idPedido, $motivo, (int) $usuario['id_usuario'])) {
        $actual = $datos['pedido']['estado'];
        responder([
            'error' => $actual === 'entregado'
                ? 'El pedido ya fue entregado y no se puede cancelar.'
                : 'El pedido ya cambió de estado. Se actualizará la pantalla.',
            'estado_actual' => $actual,
        ], 409);
    }

    responder(armarRespuesta(cargarPedidoAutorizado($modelo, $idPedido, $usuario), $usuario));
} catch (PDOException $error) {
    // Los triggers de la BD rechazan operaciones inválidas con SQLSTATE 45000.
    if (($error->errorInfo[0] ?? '') === '45000') {
        responder(['error' => (string) ($error->errorInfo[2] ?? 'Operación no permitida')], 409);
    }
    error_log('Error en pedido.php: ' . $error->getMessage());
    responder(['error' => 'Error interno al procesar la solicitud'], 500);
}
