<?php
/**
 * Carga variables clave=valor desde el archivo .env en la raíz del proyecto.
 */
function loadEnvFile(string $path): array {
    if (!is_file($path) || !is_readable($path)) {
        return [];
    }

    $vars = [];
    $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines === false) {
        return [];
    }

    foreach ($lines as $line) {
        $trimmed = trim($line);
        if ($trimmed === '' || str_starts_with($trimmed, '#')) {
            continue;
        }
        $pos = strpos($trimmed, '=');
        if ($pos === false) {
            continue;
        }
        $key = trim(substr($trimmed, 0, $pos));
        $value = trim(substr($trimmed, $pos + 1));

        if (
            strlen($value) >= 2
            && (
                ($value[0] === '"' && $value[strlen($value) - 1] === '"')
                || ($value[0] === "'" && $value[strlen($value) - 1] === "'")
            )
        ) {
            $value = substr($value, 1, -1);
        }

        $vars[$key] = $value;
    }

    return $vars;
}

function getAppConfig(): array {
    static $cached = null;
    if ($cached !== null) {
        return $cached;
    }

    $env = loadEnvFile(dirname(__DIR__) . '/.env');

    $pick = static function (string $envKey, mixed $default = null) use ($env): mixed {
        if (array_key_exists($envKey, $env) && $env[$envKey] !== '') {
            return $env[$envKey];
        }
        $sysVal = getenv($envKey);
        if ($sysVal !== false && $sysVal !== '') {
            return $sysVal;
        }
        return $default;
    };

    $cached = [
        'db_host' => (string) $pick('DB_HOST', 'localhost'),
        'db_port' => (string) $pick('DB_PORT', '3306'),
        'db_name' => (string) $pick('DB_NAME', ''),
        'db_user' => (string) $pick('DB_USER', ''),
        'db_pass' => (string) $pick('DB_PASS', ''),
        'aes_key' => (string) $pick('AES_KEY', ''),
        'jwt_secret' => (string) $pick('JWT_SECRET', ''),
        'jwt_ttl_seconds' => (int) $pick('JWT_TTL_SECONDS', 28800),
    ];

    return $cached;
}

function getAesKey(): string {
    $cfg = getAppConfig();
    $key = $cfg['aes_key'] ?? '';
    if (!is_string($key) || strlen($key) < 8) {
        throw new RuntimeException('La clave AES_KEY no está configurada correctamente en .env.');
    }
    return $key;
}

function getDB(): PDO {
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }

    $cfg = getAppConfig();

    $host = $cfg['db_host'] ?? 'localhost';
    $port = $cfg['db_port'] ?? '3306';
    $database = $cfg['db_name'] ?? '';
    $user = $cfg['db_user'] ?? '';
    $password = $cfg['db_pass'] ?? '';

    if ($database === '' || $user === '' || !is_string($password)) {
        throw new RuntimeException('La configuración de la base de datos está incompleta. Revisa el archivo .env.');
    }

    $dsn = sprintf(
        'mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4',
        $host,
        $port,
        $database
    );

    $pdo = new PDO($dsn, $user, $password, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);

    return $pdo;
}

function conectar(): PDO {
    return getDB();
}
