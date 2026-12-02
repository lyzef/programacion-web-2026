<?php

declare(strict_types=1);

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/models/PedidoModel.php';

/**
 * Valida y normaliza la carga útil de creación de un pedido en Checkout.
 */
function validarEntradaPedido(array $body): array
{
    $direccion = trim((string) ($body['direccion_entrega_texto'] ?? ''));
    if (mb_strlen($direccion) < 10 || mb_strlen($direccion) > 255) {
        jsonResponse([
            'ok' => false,
            'mensaje' => 'La dirección de entrega debe tener entre 10 y 255 caracteres.',
        ], 422);
    }

    $referenciasRaw = trim((string) ($body['referencias_entrega'] ?? ''));
    if (mb_strlen($referenciasRaw) > 150) {
        jsonResponse([
            'ok' => false,
            'mensaje' => 'Las referencias de entrega no pueden exceder 150 caracteres.',
        ], 422);
    }
    $referencias = $referenciasRaw !== '' ? $referenciasRaw : null;

    $telefono = preg_replace('/\D/', '', (string) ($body['telefono_contacto'] ?? ''));
    if (!preg_match('/^[0-9]{10}$/', $telefono)) {
        jsonResponse([
            'ok' => false,
            'mensaje' => 'El teléfono de contacto debe tener exactamente 10 dígitos.',
        ], 422);
    }

    $notasEntregaRaw = trim((string) ($body['notas_entrega'] ?? ''));
    if (mb_strlen($notasEntregaRaw) > 150) {
        jsonResponse([
            'ok' => false,
            'mensaje' => 'Las notas generales de entrega no pueden exceder 150 caracteres.',
        ], 422);
    }
    $notasEntrega = $notasEntregaRaw !== '' ? $notasEntregaRaw : null;

    $metodoPago = strtolower(trim((string) ($body['metodo_pago'] ?? '')));
    if (!in_array($metodoPago, ['efectivo', 'transferencia'], true)) {
        jsonResponse([
            'ok' => false,
            'mensaje' => 'Selecciona un método de pago válido (efectivo o transferencia).',
        ], 422);
    }

    $itemsEntrada = $body['items'] ?? null;
    if (!is_array($itemsEntrada) || $itemsEntrada === []) {
        jsonResponse([
            'ok' => false,
            'mensaje' => 'Tu carrito está vacío. Agrega al menos un platillo para confirmar.',
        ], 422);
    }

    $itemsNormalizados = [];
    foreach ($itemsEntrada as $indice => $item) {
        if (!is_array($item)) {
            jsonResponse([
                'ok' => false,
                'mensaje' => 'Uno de los productos del pedido tiene un formato inválido.',
            ], 422);
        }

        $idPlatillo = filter_var($item['id_platillo'] ?? null, FILTER_VALIDATE_INT);
        if ($idPlatillo === false || $idPlatillo <= 0) {
            jsonResponse([
                'ok' => false,
                'mensaje' => 'Todos los productos deben especificar un id_platillo válido.',
            ], 422);
        }

        $cantidad = filter_var($item['cantidad'] ?? null, FILTER_VALIDATE_INT);
        if ($cantidad === false || $cantidad < 1 || $cantidad > 20) {
            jsonResponse([
                'ok' => false,
                'mensaje' => sprintf(
                    'La cantidad del producto #%d debe ser un entero entre 1 y 20.',
                    $indice + 1
                ),
            ], 422);
        }

        $notasCocinaRaw = trim((string) ($item['notas_cocina'] ?? ''));
        if (mb_strlen($notasCocinaRaw) > 150) {
            jsonResponse([
                'ok' => false,
                'mensaje' => 'Las notas para cocina no pueden exceder 150 caracteres.',
            ], 422);
        }

        $extrasIds = [];
        if (isset($item['extras'])) {
            if (!is_array($item['extras'])) {
                jsonResponse([
                    'ok' => false,
                    'mensaje' => 'El formato de extras seleccionados es inválido.',
                ], 422);
            }
            foreach ($item['extras'] as $extra) {
                $rawId = is_array($extra) ? ($extra['id_extra'] ?? null) : $extra;
                $idExtra = filter_var($rawId, FILTER_VALIDATE_INT);
                if ($idExtra === false || $idExtra <= 0) {
                    jsonResponse([
                        'ok' => false,
                        'mensaje' => 'Uno de los extras seleccionados tiene un identificador inválido.',
                    ], 422);
                }
                $extrasIds[] = $idExtra;
            }
        }

        $itemsNormalizados[] = [
            'id_platillo' => $idPlatillo,
            'cantidad' => $cantidad,
            'notas_cocina' => $notasCocinaRaw !== '' ? $notasCocinaRaw : null,
            'extras' => array_values(array_unique($extrasIds)),
        ];
    }

    return [
        'direccion_entrega_texto' => $direccion,
        'referencias_entrega' => $referencias,
        'telefono_contacto' => $telefono,
        'notas_entrega' => $notasEntrega,
        'metodo_pago' => $metodoPago,
        'items' => $itemsNormalizados,
    ];
}

$metodo = validarMetodo(['GET', 'POST']);

try {
    $pdo = getDB();
    $model = new PedidoModel($pdo);

    if ($metodo === 'POST') {
        $usuario = requireAuth(['cliente']);
        $claveIdempotencia = $_SERVER['HTTP_IDEMPOTENCY_KEY'] ?? '';
        if (
            !is_string($claveIdempotencia)
            || !preg_match(
                '/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i',
                $claveIdempotencia
            )
        ) {
            jsonResponse([
                'ok' => false,
                'mensaje' => 'La solicitud debe incluir una clave Idempotency-Key válida.',
            ], 422);
        }

        $datos = validarEntradaPedido(leerJsonEntrada());
        $pedido = $model->crearPedido(
            (int) $usuario['id_usuario'],
            $datos,
            strtolower($claveIdempotencia)
        );

        jsonResponse([
            'ok' => true,
            'mensaje' => 'Pedido confirmado correctamente.',
            'pedido' => $pedido,
        ], 201);
    }

    if ($metodo === 'GET') {
        $usuario = requireAuth(['cliente', 'administrador']);
        $idUsuario = (int) $usuario['id_usuario'];
        $rol = (string) $usuario['rol'];

        $folio = trim((string) ($_GET['folio'] ?? ''));
        if ($folio !== '') {
            $pedido = $model->obtenerPedidoPorFolio($folio, $idUsuario, $rol);
            if (!$pedido) {
                jsonResponse(['ok' => false, 'mensaje' => 'Pedido no encontrado.'], 404);
            }
            jsonResponse(['ok' => true, 'pedido' => $pedido]);
        }

        if (isset($_GET['id'])) {
            $idPedido = filter_var($_GET['id'], FILTER_VALIDATE_INT);
            if ($idPedido === false || $idPedido <= 0) {
                jsonResponse(['ok' => false, 'mensaje' => 'ID de pedido inválido.'], 422);
            }
            $pedido = $model->obtenerPedidoDetalle($idPedido, $idUsuario, $rol);
            if (!$pedido) {
                jsonResponse(['ok' => false, 'mensaje' => 'Pedido no encontrado.'], 404);
            }
            jsonResponse(['ok' => true, 'pedido' => $pedido]);
        }

        jsonResponse([
            'ok' => true,
            'pedidos' => $model->listarPedidosPorUsuario($idUsuario),
        ]);
    }
} catch (DomainException $e) {
    jsonResponse(['ok' => false, 'mensaje' => $e->getMessage()], 409);
} catch (PDOException $e) {
    handleSqlException($e);
} catch (Throwable $e) {
    error_log('Error en api/pedidos.php: ' . $e->getMessage());
    jsonResponse(['ok' => false, 'mensaje' => 'No se pudo procesar la solicitud del pedido.'], 500);
}
