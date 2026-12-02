<?php
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/models/UsuarioModel.php';

$pdo = getDB();
$model = new UsuarioModel($pdo);
$admin = requireAuth(['administrador']);
$idAdmin = (int)$admin['id_usuario'];

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';

try {
    if ($method === 'GET') {
        $busqueda = trim($_GET['q'] ?? '');
        $rol = trim($_GET['rol'] ?? 'todos');
        $estado = trim($_GET['estado'] ?? 'todos');
        $soloPersonal = ($_GET['incluir_clientes'] ?? '0') !== '1';

        $data = $model->listarUsuariosAdmin($busqueda, $rol, $estado, $soloPersonal);
        jsonResponse(['ok' => true] + $data);
    }

    if ($method === 'POST' && $action === '') {
        $body = getJsonBody();
        $nombre = trim($body['nombre'] ?? '');
        $apellidos = trim($body['apellidos'] ?? '');
        $nombreCompleto = trim("$nombre $apellidos");
        $correoEntrada = $body['correo'] ?? '';
        $correo = is_string($correoEntrada) ? strtolower(trim($correoEntrada)) : '';
        $telefonoEntrada = $body['telefono'] ?? '';
        $telefono = is_string($telefonoEntrada)
            ? preg_replace('/\D/', '', $telefonoEntrada)
            : null;
        $password = $body['password'] ?? null;
        $rol = trim($body['rol'] ?? '');

        if (mb_strlen($nombreCompleto) < 3) {
            jsonResponse(['ok' => false, 'mensaje' => 'Nombre y apellidos obligatorios (mínimo 3 caracteres).'], 422);
        }
        if (!filter_var($correo, FILTER_VALIDATE_EMAIL)) {
            jsonResponse(['ok' => false, 'mensaje' => 'Correo corporativo inválido.'], 422);
        }
        if (!in_array($rol, ['administrador', 'cocinero', 'repartidor'], true)) {
            jsonResponse(['ok' => false, 'mensaje' => 'Selecciona un rol operativo válido.'], 422);
        }
        if ($telefono === null || ($telefono !== '' && !preg_match('/^[0-9]{10}$/', $telefono))) {
            jsonResponse(['ok' => false, 'mensaje' => 'El teléfono debe contener exactamente 10 dígitos.'], 422);
        }
        if (!is_string($password) || strlen($password) < 8) {
            jsonResponse(['ok' => false, 'mensaje' => 'La contraseña debe tener al menos 8 caracteres.'], 422);
        }

        $usuario = $model->crearPersonal(
            $idAdmin,
            $nombreCompleto,
            $correo,
            $telefono !== '' ? $telefono : null,
            $password,
            $rol
        );
        jsonResponse([
            'ok' => true,
            'mensaje' => 'Cuenta de personal creada correctamente.',
            'usuario' => $usuario
        ], 201);
    }

    if ($method === 'PATCH' && $action === 'estado') {
        $body = getJsonBody();
        $idObjetivo = (int)($body['id_usuario'] ?? 0);
        $nuevoEstado = $body['estado'] ?? '';

        if ($idObjetivo <= 0 || !in_array($nuevoEstado, ['activo', 'suspendido'], true)) {
            jsonResponse(['ok' => false, 'mensaje' => 'Parámetros inválidos para cambiar estado.'], 422);
        }

        $model->cambiarEstadoUsuario($idAdmin, $idObjetivo, $nuevoEstado);
        jsonResponse([
            'ok' => true,
            'mensaje' => $nuevoEstado === 'suspendido'
                ? 'Cuenta suspendida correctamente. Sus datos e historial se conservan.'
                : 'Cuenta reactivada correctamente.'
        ]);
    }

    if ($method === 'PUT' && $action === 'rol') {
        $body = getJsonBody();
        $idObjetivo = (int)($body['id_usuario'] ?? 0);
        $nuevoRol = $body['rol'] ?? '';
        $model->cambiarRolUsuario($idAdmin, $idObjetivo, $nuevoRol);

        jsonResponse(['ok' => true, 'mensaje' => 'Rol actualizado correctamente.']);
    }

    jsonResponse(['ok' => false, 'mensaje' => 'Operación no soportada.'], 405);
} catch (PDOException $e) {
    handleSqlException($e);
} catch (Throwable $e) {
    jsonResponse(['ok' => false, 'mensaje' => $e->getMessage()], 400);
}