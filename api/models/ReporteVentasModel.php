<?php

declare(strict_types=1);

/**
 * Modelo del Reporte de ventas (administrador).
 *
 * Regla contable: ventas, pedidos completados, ticket promedio, gráfica por día y
 * Top de platillos se calculan SOLO sobre pedidos en estado "entregado", incluyendo
 * platillos (detalle_pedidos) y extras (detalle_pedido_extras) mediante las vistas
 * vw_ventas_entregadas y vw_ingresos_por_platillo. Las cancelaciones se cuentan aparte
 * sobre pedidos en estado "cancelado". La tabla de detalle sí admite el filtro de estado.
 */
class ReporteVentasModel
{
    public const LIMITE_FILAS = 5000;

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

    /** Fecha actual del servidor de base de datos (AAAA-MM-DD). */
    public function fechaHoy(): string
    {
        return (string) $this->pdo->query('SELECT CURDATE()')->fetchColumn();
    }

    /**
     * Condiciones de rango de fechas y método de pago sobre la columna indicada.
     * Devuelve [fragmento SQL, parámetros].
     */
    private function condiciones(string $columnaFecha, string $columnaPago, string $desde, string $hasta, string $metodo): array
    {
        $sql = "$columnaFecha >= :desde AND $columnaFecha < DATE_ADD(:hasta, INTERVAL 1 DAY)";
        $params = [':desde' => $desde, ':hasta' => $hasta];
        if ($metodo !== 'todos') {
            $sql .= " AND $columnaPago = :metodo";
            $params[':metodo'] = $metodo;
        }

        return [$sql, $params];
    }

    public function obtenerResumen(string $desde, string $hasta, string $metodo): array
    {
        [$where, $params] = $this->condiciones('fecha_creacion', 'metodo_pago', $desde, $hasta, $metodo);

        // KPIs de ingresos: solo pedidos entregados.
        $stmt = $this->pdo->prepare(
            "SELECT COUNT(*) AS pedidos, COALESCE(SUM(total), 0) AS ventas,
                    COALESCE(SUM(costo_envio), 0) AS envios
             FROM vw_ventas_entregadas
             WHERE $where"
        );
        $stmt->execute($params);
        $ventas = $stmt->fetch();

        // Platillos y extras, desde el detalle de los pedidos entregados.
        $stmt = $this->pdo->prepare(
            "SELECT COALESCE(SUM(cantidad * precio_unitario_historico), 0) AS platillos,
                    COALESCE(SUM(cantidad * extras_unitario_historico), 0) AS extras
             FROM vw_ingresos_por_platillo
             WHERE $where"
        );
        $stmt->execute($params);
        $ingresos = $stmt->fetch();

        // Cancelaciones: aparte, sobre pedidos cancelados.
        [$whereCanc, $paramsCanc] = $this->condiciones('fecha_creacion', 'metodo_pago', $desde, $hasta, $metodo);
        $stmt = $this->pdo->prepare(
            "SELECT COUNT(*) AS cancelados, COALESCE(SUM(total), 0) AS monto
             FROM pedidos
             WHERE estado = 'cancelado' AND $whereCanc"
        );
        $stmt->execute($paramsCanc);
        $canceladas = $stmt->fetch();

        $completados = (int) $ventas['pedidos'];
        $cancelados = (int) $canceladas['cancelados'];
        $totalVentas = round((float) $ventas['ventas'], 2);
        $cerrados = $completados + $cancelados;

        return [
            'ventas_totales' => $totalVentas,
            'pedidos_completados' => $completados,
            'ticket_promedio' => $completados > 0 ? round($totalVentas / $completados, 2) : 0.0,
            'ingresos_platillos' => round((float) $ingresos['platillos'], 2),
            'ingresos_extras' => round((float) $ingresos['extras'], 2),
            'ingresos_envio' => round((float) $ventas['envios'], 2),
            'cancelaciones' => $cancelados,
            'monto_cancelado' => round((float) $canceladas['monto'], 2),
            'porcentaje_cancelacion' => $cerrados > 0 ? round($cancelados * 100 / $cerrados, 1) : 0.0,
        ];
    }

    public function obtenerVentasPorDia(string $desde, string $hasta, string $metodo): array
    {
        [$where, $params] = $this->condiciones('fecha_creacion', 'metodo_pago', $desde, $hasta, $metodo);
        $stmt = $this->pdo->prepare(
            "SELECT DATE(fecha_creacion) AS fecha, SUM(total) AS ventas, COUNT(*) AS pedidos
             FROM vw_ventas_entregadas
             WHERE $where
             GROUP BY DATE(fecha_creacion)
             ORDER BY fecha ASC"
        );
        $stmt->execute($params);

        $dias = [];
        foreach ($stmt->fetchAll() as $fila) {
            $dias[] = [
                'fecha' => $fila['fecha'],
                'ventas' => round((float) $fila['ventas'], 2),
                'pedidos' => (int) $fila['pedidos'],
            ];
        }

        return $dias;
    }

    /** Top 5 de platillos por unidades vendidas (con ingreso incluyendo extras). */
    public function obtenerTopPlatillos(string $desde, string $hasta, string $metodo): array
    {
        [$where, $params] = $this->condiciones('fecha_creacion', 'metodo_pago', $desde, $hasta, $metodo);
        $stmt = $this->pdo->prepare(
            "SELECT id_platillo, MAX(nombre_platillo_historico) AS nombre,
                    SUM(cantidad) AS cantidad, SUM(ingreso_linea_con_extras) AS ingreso
             FROM vw_ingresos_por_platillo
             WHERE $where
             GROUP BY id_platillo
             ORDER BY cantidad DESC, ingreso DESC, id_platillo ASC
             LIMIT 5"
        );
        $stmt->execute($params);

        $top = [];
        foreach ($stmt->fetchAll() as $fila) {
            $top[] = [
                'id_platillo' => (int) $fila['id_platillo'],
                'nombre' => $fila['nombre'],
                'cantidad' => (int) $fila['cantidad'],
                'ingreso' => round((float) $fila['ingreso'], 2),
            ];
        }

        return $top;
    }

    /**
     * Catálogo de pedidos filtrado por fechas, método de pago y estado.
     * Devuelve [filas, truncado].
     */
    public function listarVentas(string $desde, string $hasta, string $metodo, string $estado): array
    {
        [$where, $params] = $this->condiciones('p.fecha_creacion', 'p.metodo_pago', $desde, $hasta, $metodo);
        if ($estado !== 'todos') {
            $where .= ' AND p.estado = :estado';
            $params[':estado'] = $estado;
        }

        $stmt = $this->pdo->prepare(
            "SELECT p.id_pedido, p.folio, p.fecha_creacion, u.nombre_completo AS nombre_cliente,
                    p.metodo_pago, p.estado, p.total
             FROM pedidos p
             INNER JOIN usuarios u ON u.id_usuario = p.id_usuario
             WHERE $where
             ORDER BY p.fecha_creacion DESC, p.id_pedido DESC
             LIMIT " . (self::LIMITE_FILAS + 1)
        );
        $stmt->execute($params);
        $filas = $stmt->fetchAll();

        $truncado = count($filas) > self::LIMITE_FILAS;
        if ($truncado) {
            array_pop($filas);
        }

        $ventas = [];
        foreach ($filas as $fila) {
            $ventas[] = [
                'id_pedido' => (int) $fila['id_pedido'],
                'folio' => $fila['folio'],
                'fecha_creacion' => $fila['fecha_creacion'],
                'nombre_cliente' => $fila['nombre_cliente'],
                'metodo_pago' => $fila['metodo_pago'],
                'estado' => $fila['estado'],
                'total' => (float) $fila['total'],
            ];
        }

        return [$ventas, $truncado];
    }

    /** Platillos y extras de un folio (para desplegar la fila de la tabla). */
    public function obtenerDetalle(int $idPedido): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id_pedido, folio, estado, metodo_pago, subtotal, costo_envio, total
             FROM pedidos
             WHERE id_pedido = :id'
        );
        $stmt->execute([':id' => $idPedido]);
        $pedido = $stmt->fetch();
        if (!$pedido) {
            return null;
        }

        $stmt = $this->pdo->prepare(
            'SELECT id_detalle, nombre_platillo_historico, cantidad,
                    precio_unitario_historico, notas_cocina
             FROM detalle_pedidos
             WHERE id_pedido = :id
             ORDER BY id_detalle ASC'
        );
        $stmt->execute([':id' => $idPedido]);
        $detalles = $stmt->fetchAll();

        $extrasPorDetalle = [];
        if ($detalles !== []) {
            $ids = array_map('intval', array_column($detalles, 'id_detalle'));
            $marcas = implode(',', array_fill(0, count($ids), '?'));
            $stmtExtras = $this->pdo->prepare(
                "SELECT id_detalle, nombre_extra_historico, precio_adicional_historico
                 FROM detalle_pedido_extras
                 WHERE id_detalle IN ($marcas)
                 ORDER BY id_detalle_extra ASC"
            );
            $stmtExtras->execute($ids);
            foreach ($stmtExtras->fetchAll() as $extra) {
                $extrasPorDetalle[(int) $extra['id_detalle']][] = [
                    'nombre' => $extra['nombre_extra_historico'],
                    'precio' => (float) $extra['precio_adicional_historico'],
                ];
            }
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

        return [
            'id_pedido' => (int) $pedido['id_pedido'],
            'folio' => $pedido['folio'],
            'estado' => $pedido['estado'],
            'metodo_pago' => $pedido['metodo_pago'],
            'subtotal' => (float) $pedido['subtotal'],
            'costo_envio' => (float) $pedido['costo_envio'],
            'total' => (float) $pedido['total'],
            'items' => $items,
        ];
    }
}
