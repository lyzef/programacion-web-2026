<?php
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, Idempotency-Key');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function jsonResponse(array $payload, int $statusCode = 200): void {
    http_response_code($statusCode);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function getJsonBody(): array {
    $raw = file_get_contents('php://input');
    if (!$raw) {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function responder(array $datos, int $codigo = 200): void {
    jsonResponse($datos, $codigo);
}

function validarMetodo(array $permitidos): string {
    $metodo = $_SERVER['REQUEST_METHOD'] ?? '';
    if (!in_array($metodo, $permitidos, true)) {
        header('Allow: ' . implode(', ', $permitidos));
        responder(['error' => 'Método HTTP no permitido'], 405);
    }

    return $metodo;
}

function leerJsonEntrada(): array {
    $cuerpo = file_get_contents('php://input');
    if ($cuerpo === false || trim($cuerpo) === '') {
        return [];
    }

    $datos = json_decode($cuerpo, true);
    if (!is_array($datos)) {
        responder(['error' => 'El cuerpo de la petición no contiene un JSON válido'], 400);
    }

    return $datos;
}

function base64UrlEncode(string $data): string {
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function base64UrlDecode(string $data): string {
    return base64_decode(strtr($data, '-_', '+/'));
}

function generarJWT(array $usuario): string {
    $cfg = getAppConfig();
    $header = base64UrlEncode(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
    $now = time();
    $payload = base64UrlEncode(json_encode([
        'sub' => (int)$usuario['id_usuario'],
        'nombre' => $usuario['nombre_completo'],
        'rol' => $usuario['rol'],
        'iat' => $now,
        'exp' => $now + $cfg['jwt_ttl_seconds']
    ]));
    $signature = base64UrlEncode(hash_hmac('sha256', "$header.$payload", $cfg['jwt_secret'], true));
    return "$header.$payload.$signature";
}

function verificarJWT(?string $token): ?array {
    if (!$token) {
        return null;
    }
    $parts = explode('.', $token);
    if (count($parts) !== 3) {
        return null;
    }
    [$header, $payload, $signature] = $parts;
    $cfg = getAppConfig();
    $expected = base64UrlEncode(hash_hmac('sha256', "$header.$payload", $cfg['jwt_secret'], true));
    if (!hash_equals($expected, $signature)) {
        return null;
    }
    $data = json_decode(base64UrlDecode($payload), true);
    if (!is_array($data) || ($data['exp'] ?? 0) < time()) {
        return null;
    }
    return $data;
}

function getBearerToken(): ?string {
    $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if ($authHeader === '' && function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $name => $value) {
                if (strcasecmp($name, 'Authorization') === 0 && is_string($value)) {
                    $authHeader = $value;
                    break;
                }
            }
        }
    }

    if (preg_match('/Bearer\s+(\S+)/i', $authHeader, $matches)) {
        return $matches[1];
    }
    return null;
}

function requireAuth(?array $rolesPermitidos = null): array {
    $claims = verificarJWT(getBearerToken());
    if (!$claims) {
        jsonResponse(['ok' => false, 'mensaje' => 'Sesión no válida o expirada. Inicia sesión nuevamente.'], 401);
    }

    $pdo = getDB();
    $aesKey = getAesKey();
    $stmt = $pdo->prepare(
        'SELECT id_usuario, nombre_completo,
                CONVERT(AES_DECRYPT(correo, ?) USING utf8mb4) AS correo,
                CONVERT(AES_DECRYPT(telefono, ?) USING utf8mb4) AS telefono,
                rol, estado
         FROM usuarios WHERE id_usuario = ?'
    );
    $stmt->execute([$aesKey, $aesKey, $claims['sub']]);
    $user = $stmt->fetch();

    if (!$user || $user['estado'] !== 'activo') {
        jsonResponse(['ok' => false, 'mensaje' => 'Tu cuenta se encuentra suspendida o inactiva.'], 403);
    }

    if ($rolesPermitidos !== null && !in_array($user['rol'], $rolesPermitidos, true)) {
        jsonResponse(['ok' => false, 'mensaje' => 'No tienes permisos suficientes para realizar esta acción.'], 403);
    }

    return $user;
}

function handleSqlException(PDOException $e): void {
    $msg = $e->getMessage();
    if (preg_match('/1644\s+(.*)/', $msg, $m)) {
        jsonResponse(['ok' => false, 'mensaje' => trim($m[1])], 400);
    }
    if ($e->getCode() === '23000') {
        if (str_contains($msg, 'correo')) {
            jsonResponse(['ok' => false, 'mensaje' => 'Ese correo electrónico ya está registrado.'], 409);
        }
        if (str_contains($msg, 'telefono')) {
            jsonResponse(['ok' => false, 'mensaje' => 'Ese número de teléfono ya está registrado.'], 409);
        }
        jsonResponse(['ok' => false, 'mensaje' => 'Conflicto de integridad con datos existentes.'], 409);
    }
    jsonResponse(['ok' => false, 'mensaje' => 'Error de base de datos: ' . $msg], 500);
}