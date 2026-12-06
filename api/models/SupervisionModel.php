<?php

declare(strict_types=1);

/**
 * Modelo de la pantalla de Supervisión de pedidos (administrador):
 * listado con tiempos, detalle con trazabilidad y avance de estado.
 */
class SupervisionModel
{
    private const LIMITE_PEDIDOS = 500;

    private PDO $pdo;

    public function __construct(PDO $pdo)
    {
        $this->pdo = $pdo;
    }

    public function obtenerUsuario(int $idUsuario): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id_usuario, nombre_completo, rol, estado
             FROM usuarios
             WHERE id_usuario = :id'
        );
        $stmt->execute([':id' => $idUsuario]);
        $fila = $stmt->fetch();

        return $fila ?: null;
    }

    public function obtenerUmbralRetraso(): int
    {
        $valor = $this->pdo
            ->query('SELECT umbral_retraso_minutos FROM configuracion_sistema WHERE id_config = 1')
            ->fetchColumn();

        return $valor === false ? 30 : (int) $valor;
    }

    /** Fecha actual del servidor de base de datos (AAAA-MM-DD). */
    public function fechaHoy(): string
    {
        return (string) $this->pdo->query('SELECT CURDATE()')->fetchColumn();
    }

    /**
     * Pedidos creados en $fecha (todos los estados). Si $fecha es hoy, se incluyen
     * también los pedidos activos de días anteriores, porque siguen en operación
     * y son los que más probablemente estén retrasados.
     */
    public function listarPedidos(string $fecha): array
    {
        $stmt = $this->pdo->prepare(
            "SELECT p.id_pedido, p.folio, u.nombre_completo AS nombre_cliente, p.estado,
                    p.metodo_pago, p.total, p.fecha_creacion, p.fecha_actualizacion,
                    p.fecha_entrega_estimada, NOW() AS ahora
             FROM pedidos p
             INNER JOIN usuarios u ON u.id_usuario = p.id_usuario
             WHERE (p.fecha_creacion >= :desde AND p.fecha_creacion < DATE_ADD(:hasta, INTERVAL 1 DAY))
                OR (:hoy = CURDATE() AND p.estado IN ('pendiente', 'preparando', 'en_camino'))
             ORDER BY p.fecha_creacion DESC, p.id_pedido DESC
             LIMIT " . self::LIMITE_PEDIDOS
        );
        $stmt->execute([':desde' => $fecha, ':hasta' => $fecha, ':hoy' => $fecha]);
        $filas = $stmt->fetchAll();

        $ahora = $filas[0]['ahora'] ?? $this->pdo->query('SELECT NOW()')->fetchColumn();

        $pedidos = [];
        foreach ($filas as $fila) {
            $esFinal = in_array($fila['estado'], ['entregado', 'cancelado'], true);
            $pedidos[] = [
                'id_pedido' => (int) $fila['id_pedido'],
                'folio' => $fila['folio'],
                'nombre_cliente' => $fila['nombre_cliente'],
                'estado' => $fila['estado'],
                'metodo_pago' => $fila['metodo_pago'],
                'total' => (float) $fila['total'],
                'fecha_creacion' => $fila['fecha_creacion'],
                // Para pedidos cerrados, el tiempo se mide hasta su último cambio.
                'fecha_fin' => $esFinal ? $fila['fecha_actualizacion'] : null,
                'fecha_entrega_estimada' => $fila['fecha_entrega_estimada'],
            ];
        }

        return ['ahora' => (string) $ahora, 'pedidos' => $pedidos];
    }

    public function obtenerPedido(int $idPedido): ?array
    {
        $stmt = $this->pdo->prepare('SELECT id_pedido, estado FROM pedidos WHERE id_pedido = :id');
        $stmt->execute([':id' => $idPedido]);
        $fila = $stmt->fetch();

        return $fila ?: null;
    }

    /**
     * Cambia el estado registrando quién lo hizo. Los triggers de la base de datos
     * validan el flujo y escriben historial_estados_pedido.
     * Devuelve false si el pedido ya no estaba en $estadoActual (otro usuario lo movió).
     */
    public function avanzarEstado(int $idPedido, string $estadoActual, string $estadoNuevo, int $idUsuario): bool
    {
        $stmt = $this->pdo->prepare(
            'UPDATE pedidos
             SET estado = :nuevo, id_usuario_ultimo_cambio = :usuario
             WHERE id_pedido = :id AND estado = :actual'
        );
        $stmt->execute([
            ':nuevo' => $estadoNuevo,
            ':usuario' => $idUsuario,
            ':id' => $idPedido,
            ':actual' => $estadoActual,
        ]);

        return $stmt->rowCount() === 1;
    }

    /** Pedido completo con cliente, entrega, platillos, extras e historial de estados. */
    public function obtenerDetalle(int $idPedido): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT p.id_pedido, p.folio, p.estado, p.motivo_cancelacion, p.metodo_pago,
                    p.subtotal, p.costo_envio, p.total, p.direccion_entrega_texto,
                    p.referencias_entrega,
                    CONVERT(AES_DECRYPT(p.telefono_contacto, :aes_key_phone) USING utf8mb4) AS telefono_contacto,
                    p.notas_entrega,
                    p.fecha_creacion, p.fecha_actualizacion, p.fecha_entrega_estimada,
                    u.nombre_completo AS nombre_cliente,
                    CONVERT(AES_DECRYPT(u.correo, :aes_key_email) USING utf8mb4) AS correo_cliente
             FROM pedidos p
             INNER JOIN usuarios u ON u.id_usuario = p.id_usuario
             WHERE p.id_pedido = :id'
        );
        $stmt->execute([
            ':aes_key_phone' => getAesKey(),
            ':aes_key_email' => getAesKey(),
            ':id' => $idPedido,
        ]);
        $fila = $stmt->fetch();
        if (!$fila) {
            return null;
        }

        $esFinal = in_array($fila['estado'], ['entregado', 'cancelado'], true);

        return [
            'id_pedido' => (int) $fila['id_pedido'],
            'folio' => $fila['folio'],
            'estado' => $fila['estado'],
            'motivo_cancelacion' => $fila['motivo_cancelacion'],
            'metodo_pago' => $fila['metodo_pago'],
            'subtotal' => (float) $fila['subtotal'],
            'costo_envio' => (float) $fila['costo_envio'],
            'total' => (float) $fila['total'],
            'nombre_cliente' => $fila['nombre_cliente'],
            'correo_cliente' => $fila['correo_cliente'],
            'direccion_entrega_texto' => $fila['direccion_entrega_texto'],
            'referencias_entrega' => $fila['referencias_entrega'],
            'telefono_contacto' => $fila['telefono_contacto'],
            'notas_entrega' => $fila['notas_entrega'],
            'fecha_creacion' => $fila['fecha_creacion'],
            'fecha_fin' => $esFinal ? $fila['fecha_actualizacion'] : null,
            'fecha_entrega_estimada' => $fila['fecha_entrega_estimada'],
            'items' => $this->cargarItems($idPedido),
            'historial' => $this->cargarHistorial($idPedido),
        ];
    }

    private function cargarItems(int $idPedido): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id_detalle, nombre_platillo_historico, cantidad,
                    precio_unitario_historico, notas_cocina
             FROM detalle_pedidos
             WHERE id_pedido = :id
             ORDER BY id_detalle ASC'
        );
        $stmt->execute([':id' => $idPedido]);
        $detalles = $stmt->fetchAll();
        if ($detalles === []) {
            return [];
        }

        $idsDetalle = array_map('intval', array_column($detalles, 'id_detalle'));
        $marcas = implode(',', array_fill(0, count($idsDetalle), '?'));
        $stmtExtras = $this->pdo->prepare(
            "SELECT id_detalle, nombre_extra_historico, precio_adicional_historico
             FROM detalle_pedido_extras
             WHERE id_detalle IN ($marcas)
             ORDER BY id_detalle_extra ASC"
        );
        $stmtExtras->execute($idsDetalle);

        $extrasPorDetalle = [];
        foreach ($stmtExtras->fetchAll() as $extra) {
            $extrasPorDetalle[(int) $extra['id_detalle']][] = [
                'nombre' => $extra['nombre_extra_historico'],
                'precio' => (float) $extra['precio_adicional_historico'],
            ];
        }

        $items = [];
        foreach ($detalles as $detalle) {
            $items[] = [
                'nombre' => $detalle['nombre_platillo_historico'],
                'cantidad' => (int) $detalle['cantidad'],
                'precio_unitario' => (float) $detalle['precio_unitario_historico'],
                'notas_cocina' => $detalle['notas_cocina'],
                'extras' => $extrasPorDetalle[(int) $detalle['id_detalle']] ?? [],
            ];
        }

        return $items;
    }

    private function cargarHistorial(int $idPedido): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT h.estado_anterior, h.estado_nuevo, h.observacion, h.fecha_cambio,
                    u.nombre_completo AS responsable, u.rol AS rol_responsable
             FROM historial_estados_pedido h
             INNER JOIN usuarios u ON u.id_usuario = h.id_usuario_responsable
             WHERE h.id_pedido = :id
             ORDER BY h.fecha_cambio ASC, h.id_historial ASC'
        );
        $stmt->execute([':id' => $idPedido]);

        return $stmt->fetchAll();
    }
}
