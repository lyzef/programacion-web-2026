<?php

declare(strict_types=1);

/**
 * Modelo de la pantalla de cocina: pedidos activos, detalle y avance de estado.
 */
class CocinaModel
{
    private const ESTADOS_ACTIVOS = ['pendiente', 'preparando', 'en_camino'];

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

    /**
     * Pedidos activos (pendiente, preparando, en_camino) y entregados del día,
     * ordenados cronológicamente, con platillos, extras y notas de cocina.
     */
    public function listarPedidos(): array
    {
        $stmt = $this->pdo->query(
            "SELECT id_pedido, folio, nombre_cliente, estado, fecha_creacion,
                    minutos_transcurridos, esta_retrasado, NOW() AS ahora
             FROM vw_pedidos_monitoreo
             WHERE estado IN ('pendiente', 'preparando', 'en_camino')
                OR (estado = 'entregado' AND DATE(fecha_creacion) = CURDATE())
             ORDER BY fecha_creacion ASC, id_pedido ASC"
        );
        $pedidos = $stmt->fetchAll();
        $ahora = $pedidos[0]['ahora'] ?? $this->pdo->query('SELECT NOW()')->fetchColumn();

        if ($pedidos === []) {
            return ['ahora' => (string) $ahora, 'pedidos' => []];
        }

        $items = $this->cargarItems(array_map('intval', array_column($pedidos, 'id_pedido')));

        $resultado = [];
        foreach ($pedidos as $fila) {
            $id = (int) $fila['id_pedido'];
            $resultado[] = [
                'id_pedido' => $id,
                'folio' => $fila['folio'],
                'nombre_cliente' => $fila['nombre_cliente'],
                'estado' => $fila['estado'],
                'fecha_creacion' => $fila['fecha_creacion'],
                'minutos_transcurridos' => (int) $fila['minutos_transcurridos'],
                'esta_retrasado' => (bool) $fila['esta_retrasado'],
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

    private function cargarItems(array $idsPedido): array
    {
        $marcas = implode(',', array_fill(0, count($idsPedido), '?'));

        $stmt = $this->pdo->prepare(
            "SELECT id_detalle, id_pedido, nombre_platillo_historico, cantidad, notas_cocina
             FROM detalle_pedidos
             WHERE id_pedido IN ($marcas)
             ORDER BY id_detalle ASC"
        );
        $stmt->execute($idsPedido);
        $detalles = $stmt->fetchAll();

        $extrasPorDetalle = [];
        if ($detalles !== []) {
            $idsDetalle = array_map('intval', array_column($detalles, 'id_detalle'));
            $marcasDetalle = implode(',', array_fill(0, count($idsDetalle), '?'));
            $stmtExtras = $this->pdo->prepare(
                "SELECT id_detalle, nombre_extra_historico
                 FROM detalle_pedido_extras
                 WHERE id_detalle IN ($marcasDetalle)
                 ORDER BY id_detalle_extra ASC"
            );
            $stmtExtras->execute($idsDetalle);
            foreach ($stmtExtras->fetchAll() as $extra) {
                $extrasPorDetalle[(int) $extra['id_detalle']][] = $extra['nombre_extra_historico'];
            }
        }

        $items = [];
        foreach ($detalles as $detalle) {
            $items[(int) $detalle['id_pedido']][] = [
                'nombre' => $detalle['nombre_platillo_historico'],
                'cantidad' => (int) $detalle['cantidad'],
                'notas_cocina' => $detalle['notas_cocina'],
                'extras' => $extrasPorDetalle[(int) $detalle['id_detalle']] ?? [],
            ];
        }

        return $items;
    }
}
