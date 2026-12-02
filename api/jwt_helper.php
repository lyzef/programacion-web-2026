<?php
// api/jwt_helper.php
function base64UrlEncode(string $data): string {
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function base64UrlDecode(string $data): string {
    return base64_decode(strtr($data, '-_', '+/'));
}

function generarJWT(array $payload, string $secret, int $expSegundos = 28800): string {
    $header = base64UrlEncode(json_encode(['typ' => 'JWT', 'alg' => 'HS256']));
    $payload['iat'] = time();
    $payload['exp'] = time() + $expSegundos;
    $body = base64UrlEncode(json_encode($payload));
    $firma = base64UrlEncode(hash_hmac('sha256', "$header.$body", $secret, true));
    return "$header.$body.$firma";
}

function verificarJWT(string $token, string $secret): ?array {
    $partes = explode('.', $token);
    if (count($partes) !== 3) return null;
    [$header, $body, $firma] = $partes;
    $firmaEsperada = base64UrlEncode(hash_hmac('sha256', "$header.$body", $secret, true));
    if (!hash_equals($firmaEsperada, $firma)) return null;
    $datos = json_decode(base64UrlDecode($body), true);
    if (!$datos || ($datos['exp'] ?? 0) < time()) return null;
    return $datos;
}

function requerirAuth(array $config, array $rolesPermitidos = []): array {
    $headers = getallheaders();
    $auth = $headers['Authorization'] ?? $headers['authorization'] ?? '';
    if (!preg_match('/Bearer\s+(.*)$/i', $auth, $matches)) {
        http_response_code(401);
        echo json_encode(['ok' => false, 'mensaje' => 'Token no proporcionado']);
        exit;
    }
    $usuario = verificarJWT(trim($matches[1]), $config['jwt_secret']);
    if (!$usuario) {
        http_response_code(401);
        echo json_encode(['ok' => false, 'mensaje' => 'Sesión expirada o inválida']);
        exit;
    }
    if (!empty($rolesPermitidos) && !in_array($usuario['rol'], $rolesPermitidos, true)) {
        http_response_code(403);
        echo json_encode(['ok' => false, 'mensaje' => 'No tienes permisos para realizar esta acción']);
        exit;
    }
    return $usuario;
}