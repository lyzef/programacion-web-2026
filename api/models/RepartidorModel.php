<?php

declare(strict_types=1);

/**
 * Modelo de la pantalla de repartidor: pedidos en camino, entregados del día
 * y cierre de la entrega.
 */
class RepartidorModel
{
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

    /**
     * $estado: 'en_camino' (todos los que están en reparto) o
     * 'entregado' (entregados hoy; un repartidor solo ve los que él entregó).
     */
    public function listarPedidos(string $estado, array $usuario): array
    {
        $sql = 'SELECT p.id_pedido, p.folio, u.nombre_completo AS nombre_cliente,
                       p.direccion_entrega_texto, p.referencias_entrega,
                       CONVERT(AES_DECRYPT(p.telefono_contacto, :aes_key) USING utf8mb4) AS telefono_contacto,
                       p.notas_entrega, p.metodo_pago, p.subtotal, p.costo_envio, p.total,
                       p.estado, p.fecha_creacion, p.fecha_entrega_estimada, p.fecha_actualizacion,
                       NOW() AS ahora
                FROM pedidos p
                INNER JOIN usuarios u ON u.id_usuario = p.id_usuario
                WHERE p.estado = :estado';
        $parametros = [':aes_key' => getAesKey(), ':estado' => $estado];

        if ($estado === 'entregado') {
            $sql .= ' AND DATE(p.fecha_actualizacion) = CURDATE()';
            if ($usuario['rol'] === 'repartidor') {
                $sql .= ' AND p.id_usuario_ultimo_cambio = :repartidor';
                $parametros[':repartidor'] = (int) $usuario['id_usuario'];
            }
            $sql .= ' ORDER BY p.fecha_actualizacion DESC, p.id_pedido DESC';
        } else {
            $sql .= ' ORDER BY p.fecha_creacion ASC, p.id_pedido ASC';
        }

        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($parametros);
        $pedidos = $stmt->fetchAll();

        $ahora = $pedidos[0]['ahora'] ?? (string) $this->pdo->query('SELECT NOW()')->fetchColumn();
        if ($pedidos === []) {
            return ['ahora' => $ahora, 'pedidos' => []];
        }

        $items = $this->cargarItems(array_map('intval', array_column($pedidos, 'id_pedido')));

        $resultado = [];
        foreach ($pedidos as $fila) {
            $id = (int) $fila['id_pedido'];
            $resultado[] = [
                'id_pedido' => $id,
                'folio' => $fila['folio'],
                'nombre_cliente' => $fila['nombre_cliente'],
                'direccion_entrega' => $fila['direccion_entrega_texto'],
                'referencias_entrega' => $fila['referencias_entrega'],
                'telefono_contacto' => $fila['telefono_contacto'],
                'notas_entrega' => $fila['notas_entrega'],
                'metodo_pago' => $fila['metodo_pago'],
                'subtotal' => (float) $fila['subtotal'],
                'costo_envio' => (float) $fila['costo_envio'],
                'total' => (float) $fila['total'],
                'estado' => $fila['estado'],
                'fecha_creacion' => $fila['fecha_creacion'],
                'fecha_entrega_estimada' => $fila['fecha_entrega_estimada'],
                'fecha_actualizacion' => $fila['fecha_actualizacion'],
                'items' => $items[$id] ?? [],
            ];
        }

        return ['ahora' => (string) $ahora, 'pedidos' => $resultado];
    }

    public function obtenerPedido(int $idPedido): ?array
    {
        $stmt = $this->pdo->prepare('SELECT id_pedido, estado FROM pedidos WHERE id_pedido = :id');
        $stmt->execute([':id' => $idPedido]);
        $fila = $stmt->fetch();

        return $fila ?: null;
    }

    /**
     * en_camino -> entregado registrando quién lo hizo. Los triggers validan el flujo
     * y escriben historial_estados_pedido. false si otro usuario ya lo movió.
     */
    public function terminarEntrega(int $idPedido, int $idUsuario): bool
    {
        $stmt = $this->pdo->prepare(
            "UPDATE pedidos
             SET estado = 'entregado', id_usuario_ultimo_cambio = :usuario
             WHERE id_pedido = :id AND estado = 'en_camino'"
        );
        $stmt->execute([':usuario' => $idUsuario, ':id' => $idPedido]);

        return $stmt->rowCount() === 1;
    }

    private function cargarItems(array $idsPedido): array
    {
        $marcas = implode(',', array_fill(0, count($idsPedido), '?'));
        $stmt = $this->pdo->prepare(
            "SELECT id_pedido, nombre_platillo_historico, cantidad
             FROM detalle_pedidos
             WHERE id_pedido IN ($marcas)
             ORDER BY id_detalle ASC"
        );
        $stmt->execute($idsPedido);

        $items = [];
        foreach ($stmt->fetchAll() as $fila) {
            $items[(int) $fila['id_pedido']][] = [
                'nombre' => $fila['nombre_platillo_historico'],
                'cantidad' => (int) $fila['cantidad'],
            ];
        }

        return $items;
    }
}
