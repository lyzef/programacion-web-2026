<?php
function getDB(): PDO {
    static $pdo = null;
    if ($pdo !== null) {
        return $pdo;
    }

    $configPath = __DIR__ . '/config.php';
    if (!file_exists($configPath)) {
        $configPath = __DIR__ . '/config.example.php';
    }
    $cfg = require $configPath;

    $host = $cfg['db_host'] ?? $cfg['host'] ?? '127.0.0.1';
    $port = $cfg['db_port'] ?? '3306';
    $database = $cfg['db_name'] ?? $cfg['db'] ?? null;
    $user = $cfg['db_user'] ?? $cfg['user'] ?? null;
    $password = $cfg['db_pass'] ?? $cfg['pass'] ?? null;

    if (!is_string($database) || $database === '' || !is_string($user) || !is_string($password)) {
        throw new RuntimeException('La configuración de la base de datos está incompleta.');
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

function getAppConfig(): array {
    $configPath = file_exists(__DIR__ . '/config.php')
        ? __DIR__ . '/config.php'
        : __DIR__ . '/config.example.php';
    return require $configPath;
}