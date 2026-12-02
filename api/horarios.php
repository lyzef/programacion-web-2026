<?php
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/helpers.php';

$pdo = getDB();
$method = $_SERVER['REQUEST_METHOD'];

try {
    if ($method === 'GET') {
        $estadoHoy = $pdo->query('SELECT * FROM vw_estado_tienda_hoy')->fetch();
        $horarios = $pdo->query(
            "SELECT id_horario, dia_semana,
                    TIME_FORMAT(hora_apertura, '%H:%i') AS hora_apertura,
                    TIME_FORMAT(hora_cierre, '%H:%i') AS hora_cierre,
                    activo
             FROM horarios_atencion
             ORDER BY FIELD(dia_semana, 'lunes','martes','miercoles','jueves','viernes','sabado','domingo')"
        )->fetchAll();

        $config = $pdo->query('SELECT * FROM configuracion_sistema WHERE id_config = 1')->fetch();

        jsonResponse([
            'ok' => true,
            'estado_hoy' => [
                'abierto_ahora' => (bool)($estadoHoy['abierto_ahora'] ?? false),
                'dia_semana' => $estadoHoy['dia_semana'] ?? '',
                'hora_apertura' => substr($estadoHoy['hora_apertura'] ?? '12:00:00', 0, 5),
                'hora_cierre' => substr($estadoHoy['hora_cierre'] ?? '22:00:00', 0, 5),
                'tiempo_estimado_minutos' => (int)($config['tiempo_estimado_minutos'] ?? 67),
                'costo_envio_fijo' => (float)($config['costo_envio_fijo'] ?? 35.00),
            ],
            'horarios' => $horarios,
            'configuracion' => $config
        ]);
    }

    if ($method === 'PUT') {
        requireAuth(['administrador']);
        $body = getJsonBody();

        $pdo->beginTransaction();
        if (!empty($body['horarios']) && is_array($body['horarios'])) {
            $stmt = $pdo->prepare(
                'UPDATE horarios_atencion SET hora_apertura = ?, hora_cierre = ?, activo = ? WHERE dia_semana = ?'
            );
            foreach ($body['horarios'] as $h) {
                $stmt->execute([
                    $h['hora_apertura'],
                    $h['hora_cierre'],
                    !empty($h['activo']) ? 1 : 0,
                    $h['dia_semana']
                ]);
            }
        }

        if (!empty($body['configuracion'])) {
            $c = $body['configuracion'];
            $stmtCfg = $pdo->prepare(
                'UPDATE configuracion_sistema
                 SET tiempo_estimado_minutos = ?, umbral_retraso_minutos = ?, costo_envio_fijo = ?
                 WHERE id_config = 1'
            );
            $stmtCfg->execute([
                (int)$c['tiempo_estimado_minutos'],
                (int)$c['umbral_retraso_minutos'],
                (float)$c['costo_envio_fijo']
            ]);
        }
        $pdo->commit();

        jsonResponse(['ok' => true, 'mensaje' => 'Horarios y parámetros actualizados correctamente.']);
    }

    jsonResponse(['ok' => false, 'mensaje' => 'Método no permitido.'], 405);
} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    handleSqlException($e);
}