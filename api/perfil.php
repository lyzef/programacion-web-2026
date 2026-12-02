<?php
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/models/UsuarioModel.php';

$pdo = getDB();
$model = new UsuarioModel($pdo);
$usuarioAuth = requireAuth();
$idUsuario = (int)$usuarioAuth['id_usuario'];

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';

try {
    if ($method === 'GET' && $action === 'repetir_pedido') {
        $idPedido = (int)($_GET['id_pedido'] ?? 0);
        if ($idPedido <= 0) {
            jsonResponse(['ok' => false, 'mensaje' => 'ID de pedido inválido.'], 422);
        }
        $resultado = $model->prepararRepetirPedido($idUsuario, $idPedido);
        jsonResponse([
            'ok' => true,
            'items' => $resultado['items'],
            'advertencias' => $resultado['advertencias']
        ]);
    }

    if ($method === 'GET') {
        $perfil = $model->obtenerPerfilCompleto($idUsuario);
        jsonResponse(['ok' => true] + $perfil);
    }

    if ($method === 'PUT' && $action === 'direccion') {
        $body = getJsonBody();
        $direccion = trim($body['direccion_completa'] ?? '');
        $referencias = trim($body['referencias'] ?? '');
        $telefono = preg_replace('/\D/', '', $body['telefono_contacto'] ?? '');

        if (mb_strlen($direccion) < 10) {
            jsonResponse(['ok' => false, 'mensaje' => 'La dirección debe tener al menos 10 caracteres.'], 422);
        }
        if (!preg_match('/^[0-9]{10}$/', $telefono)) {
            jsonResponse(['ok' => false, 'mensaje' => 'El teléfono de contacto debe tener 10 dígitos.'], 422);
        }

        $guardada = $model->guardarDireccionUnica($idUsuario, $direccion, $referencias, $telefono);
        jsonResponse([
            'ok' => true,
            'mensaje' => 'Dirección de entrega actualizada.',
            'direccion' => $guardada
        ]);
    }

    if ($method === 'PUT') {
        $body = getJsonBody();
        $nombre = trim($body['nombre_completo'] ?? '');
        $telefono = preg_replace('/\D/', '', $body['telefono'] ?? '');
        $password = $body['password'] ?? null;

        if (mb_strlen($nombre) < 3) {
            jsonResponse(['ok' => false, 'mensaje' => 'El nombre debe tener al menos 3 caracteres.'], 422);
        }
        if (!preg_match('/^[0-9]{10}$/', $telefono)) {
            jsonResponse(['ok' => false, 'mensaje' => 'El teléfono debe tener 10 dígitos.'], 422);
        }
        if ($password !== null && $password !== '' && strlen($password) < 8) {
            jsonResponse(['ok' => false, 'mensaje' => 'La nueva contraseña debe tener al menos 8 caracteres.'], 422);
        }

        $actualizado = $model->actualizarPerfil($idUsuario, $nombre, $telefono, $password);
        jsonResponse([
            'ok' => true,
            'mensaje' => 'Datos del perfil actualizados.',
            'usuario' => $actualizado
        ]);
    }

    jsonResponse(['ok' => false, 'mensaje' => 'Acción no reconocida.'], 400);
} catch (PDOException $e) {
    handleSqlException($e);
}