<?php

declare(strict_types=1);

/**
 * Modelo de la pantalla de seguimiento de pedido: consulta del pedido con su
 * detalle, extras e historial, y cancelación por parte del administrador.
 */
class SeguimientoModel
{
    private const ESTADOS_CANCELABLES = ['pendiente', 'preparando', 'en_camino'];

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

    public function buscarIdPorFolio(string $folio): ?int
    {
        $stmt = $this->pdo->prepare('SELECT id_pedido FROM pedidos WHERE folio = :folio');
        $stmt->execute([':folio' => $folio]);
        $id = $stmt->fetchColumn();

        return $id === false ? null : (int) $id;
    }

    /**
     * Devuelve el pedido completo (cabecera, items con extras e historial) o null.
     * $incluirResponsables solo debe ser true para el administrador.
     */
    public function obtenerPedidoCompleto(int $idPedido, bool $incluirResponsables): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT p.id_pedido, p.id_usuario, p.folio, p.estado, p.motivo_cancelacion,
                    p.direccion_entrega_texto, p.referencias_entrega,
                    CONVERT(AES_DECRYPT(p.telefono_contacto, :aes_key) USING utf8mb4) AS telefono_contacto,
                    p.notas_entrega, p.metodo_pago, p.subtotal, p.costo_envio, p.total,
                    p.fecha_creacion, p.fecha_entrega_estimada, p.fecha_actualizacion,
                    u.nombre_completo AS nombre_cliente, NOW() AS ahora
             FROM pedidos p
             INNER JOIN usuarios u ON u.id_usuario = p.id_usuario
             WHERE p.id_pedido = :id'
        );
        $stmt->execute([':aes_key' => getAesKey(), ':id' => $idPedido]);
        $fila = $stmt->fetch();
        if (!$fila) {
            return null;
        }

        return [
            'ahora' => (string) $fila['ahora'],
            'pedido' => [
                'id_pedido' => (int) $fila['id_pedido'],
                'id_usuario' => (int) $fila['id_usuario'],
                'folio' => $fila['folio'],
                'estado' => $fila['estado'],
                'motivo_cancelacion' => $fila['motivo_cancelacion'],
                'nombre_cliente' => $fila['nombre_cliente'],
                'direccion_entrega_texto' => $fila['direccion_entrega_texto'],
                'referencias_entrega' => $fila['referencias_entrega'],
                'telefono_contacto' => $fila['telefono_contacto'],
                'notas_entrega' => $fila['notas_entrega'],
                'metodo_pago' => $fila['metodo_pago'],
                'subtotal' => (float) $fila['subtotal'],
                'costo_envio' => (float) $fila['costo_envio'],
                'total' => (float) $fila['total'],
                'fecha_creacion' => $fila['fecha_creacion'],
                'fecha_entrega_estimada' => $fila['fecha_entrega_estimada'],
                'fecha_actualizacion' => $fila['fecha_actualizacion'],
                'items' => $this->cargarItems($idPedido),
                'historial' => $this->cargarHistorial($idPedido, $incluirResponsables),
            ],
        ];
    }

    /**
     * Cancela el pedido registrando quién lo hizo. Los triggers de la base de datos
     * validan el rol y escriben historial_estados_pedido.
     * Devuelve false si el pedido ya estaba entregado/cancelado (o lo movió otro usuario).
     */
    public function cancelar(int $idPedido, string $motivo, int $idUsuario): bool
    {
        $marcas = implode(',', array_fill(0, count(self::ESTADOS_CANCELABLES), '?'));
        $stmt = $this->pdo->prepare(
            "UPDATE pedidos
             SET estado = 'cancelado', motivo_cancelacion = ?, id_usuario_ultimo_cambio = ?
             WHERE id_pedido = ? AND estado IN ($marcas)"
        );
        $stmt->execute(array_merge([$motivo, $idUsuario, $idPedido], self::ESTADOS_CANCELABLES));

        return $stmt->rowCount() === 1;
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

    private function cargarHistorial(int $idPedido, bool $incluirResponsables): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT h.estado_anterior, h.estado_nuevo, h.observacion, h.fecha_cambio,
                    u.nombre_completo AS responsable
             FROM historial_estados_pedido h
             INNER JOIN usuarios u ON u.id_usuario = h.id_usuario_responsable
             WHERE h.id_pedido = :id
             ORDER BY h.fecha_cambio ASC, h.id_historial ASC'
        );
        $stmt->execute([':id' => $idPedido]);

        $historial = [];
        foreach ($stmt->fetchAll() as $fila) {
            $registro = [
                'estado_anterior' => $fila['estado_anterior'],
                'estado_nuevo' => $fila['estado_nuevo'],
                'observacion' => $fila['observacion'],
                'fecha_cambio' => $fila['fecha_cambio'],
            ];
            if ($incluirResponsables) {
                $registro['responsable'] = $fila['responsable'];
            }
            $historial[] = $registro;
        }

        return $historial;
    }
}
