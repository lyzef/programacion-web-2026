<?php

declare(strict_types=1);

require_once __DIR__ . '/helpers.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/models/ResumenVentasModel.php';

/**
 * Endpoint del Resumen de ventas (solo rol administrador).
 *
 *   GET resumen-ventas.php?periodo=hoy|7dias|mes   (por defecto hoy)
 *
 * Autenticación: token JWT en la cabecera Authorization (ver requireAuth() en helpers.php).
 * El rol y el estado del usuario se consultan en la base de datos en cada petición.
 */

function exigirAdministrador(ResumenVentasModel $modelo): array
{
    // Autenticación por token JWT (Authorization: Bearer). requireAuth() de helpers.php valida
    // la firma, que el usuario siga activo y su rol; responde 401/403 por sí misma.
    $usuario = requireAuth(['administrador']);

    return $usuario;
}

validarMetodo(['GET']);

try {
    $modelo = new ResumenVentasModel(conectar());
} catch (Throwable $error) {
    error_log('No se pudo conectar a la base de datos desde resumen-ventas.php: ' . $error->getMessage());
    responder(['error' => 'No se pudo conectar con la base de datos. Revisa el archivo .env.'], 500);
}

$usuario = exigirAdministrador($modelo);

$periodo = $_GET['periodo'] ?? 'hoy';
if (!is_string($periodo) || !in_array($periodo, ResumenVentasModel::PERIODOS, true)) {
    responder(['error' => 'El periodo debe ser hoy, 7dias o mes'], 422);
}

try {
    $resumen = $modelo->obtenerResumen($periodo);
    $resumen['usuario'] = [
        'id_usuario' => (int) $usuario['id_usuario'],
        'nombre' => $usuario['nombre_completo'],
        'rol' => $usuario['rol'],
    ];
    responder($resumen);
} catch (PDOException $error) {
    error_log('Error en resumen-ventas.php: ' . $error->getMessage());
    responder(['error' => 'Error interno al calcular el resumen de ventas'], 500);
}
