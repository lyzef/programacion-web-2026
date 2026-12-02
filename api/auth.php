<?php
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/models/UsuarioModel.php';

$pdo = getDB();
$model = new UsuarioModel($pdo);
$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';

try {
    if ($method === 'POST' && $action === 'register') {
        $body = getJsonBody();
        $nombre = trim($body['nombre_completo'] ?? '');
        $correo = strtolower(trim($body['correo'] ?? ''));
        $telefono = preg_replace('/\D/', '', $body['telefono'] ?? '');
        $password = $body['password'] ?? '';
        $direccion = trim($body['direccion'] ?? '');
        $referencias = trim($body['referencias'] ?? '');

        if (mb_strlen($nombre) < 3) {
            jsonResponse(['ok' => false, 'mensaje' => 'El nombre completo debe tener al menos 3 caracteres.'], 422);
        }
        if (!filter_var($correo, FILTER_VALIDATE_EMAIL)) {
            jsonResponse(['ok' => false, 'mensaje' => 'Ingresa un correo electrónico válido.'], 422);
        }
        if (!preg_match('/^[0-9]{10}$/', $telefono)) {
            jsonResponse(['ok' => false, 'mensaje' => 'El teléfono debe contener exactamente 10 dígitos.'], 422);
        }
        if (strlen($password) < 8) {
            jsonResponse(['ok' => false, 'mensaje' => 'La contraseña debe tener al menos 8 caracteres.'], 422);
        }

        $usuario = $model->registrarCliente([
            'nombre_completo' => $nombre,
            'correo' => $correo,
            'telefono' => $telefono,
            'password' => $password,
            'direccion' => $direccion,
            'referencias' => $referencias
        ]);

        $token = generarJWT($usuario);
        jsonResponse([
            'ok' => true,
            'mensaje' => 'Cuenta registrada correctamente.',
            'token' => $token,
            'usuario' => $usuario
        ], 201);
    }

    if ($method === 'POST' && $action === 'login') {
        $body = getJsonBody();
        $correo = $body['correo'] ?? '';
        $password = $body['password'] ?? '';

        if (!$correo || !$password) {
            jsonResponse(['ok' => false, 'mensaje' => 'Ingresa correo y contraseña.'], 422);
        }

        $usuario = $model->autenticar($correo, $password);
        if (!$usuario) {
            jsonResponse(['ok' => false, 'mensaje' => 'Credenciales incorrectas o cuenta inactiva.'], 401);
        }

        $token = generarJWT($usuario);
        jsonResponse([
            'ok' => true,
            'mensaje' => 'Bienvenido, ' . $usuario['nombre_completo'],
            'token' => $token,
            'usuario' => $usuario
        ]);
    }

    if ($method === 'GET' && $action === 'me') {
        $usuario = requireAuth();
        jsonResponse(['ok' => true, 'usuario' => $usuario]);
    }

    jsonResponse(['ok' => false, 'mensaje' => 'Ruta de autenticación no válida.'], 404);
} catch (PDOException $e) {
    handleSqlException($e);
} catch (Throwable $e) {
    jsonResponse(['ok' => false, 'mensaje' => $e->getMessage()], 400);
}