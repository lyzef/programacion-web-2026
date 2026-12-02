<?php

declare(strict_types=1);

/**
 * Modelo del Resumen de ventas (administrador).
 *
 * Regla contable: ingresos, pedidos completados, ticket promedio, efectivo vs transferencia
 * y Top 5 se calculan solo sobre pedidos en estado 'entregado' (vw_ventas_entregadas y
 * vw_ingresos_por_platillo, que incluye platillos + extras). Las cancelaciones se cuentan
 * aparte sobre pedidos 'cancelado'. El periodo se filtra por fecha_creacion.
 */
class ResumenVentasModel
{
    public const PERIODOS = ['hoy', '7dias', 'mes'];

    private PDO $pdo;

    public function __construct(PDO $pdo)
    {
        $this->pdo = $pdo;
    }

    public function obtenerUsuario(int $idUsuario): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id_usuario, nombre_completo, rol, estado FROM usuarios WHERE id_usuario = :id'
        );
        $stmt->execute([':id' => $idUsuario]);
        $fila = $stmt->fetch();

        return $fila ?: null;
    }

    /** Devuelve [desde (incluido), hasta (excluido), hoy] como 'Y-m-d'. */
    public function calcularRango(string $periodo): array
    {
        $hoy = new DateTimeImmutable((string) $this->pdo->query('SELECT CURDATE()')->fetchColumn());

        $desde = match ($periodo) {
            '7dias' => $hoy->modify('-6 days'),
            'mes' => $hoy->modify('first day of this month'),
            default => $hoy,
        };

        return [
            $desde->format('Y-m-d'),
            $hoy->modify('+1 day')->format('Y-m-d'),
            $hoy->format('Y-m-d'),
        ];
    }

    public function obtenerResumen(string $periodo): array
    {
        [$desde, $hasta, $hoy] = $this->calcularRango($periodo);
        $rango = [':desde' => $desde, ':hasta' => $hasta];

        return [
            'periodo' => $periodo,
            'desde' => $desde,
            'hasta' => $hoy,
            'ahora' => (string) $this->pdo->query('SELECT NOW()')->fetchColumn(),
            'kpis' => $this->kpis($rango),
            'tendencia' => $this->tendencia($periodo, $desde, $hoy, $rango),
            'top_platillos' => $this->topPlatillos($rango),
            'recientes' => $this->recientes($rango),
        ];
    }

    private function kpis(array $rango): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT metodo_pago, COUNT(*) AS pedidos, SUM(subtotal) AS subtotal,
                    SUM(costo_envio) AS envio, SUM(total) AS total
             FROM vw_ventas_entregadas
             WHERE fecha_creacion >= :desde AND fecha_creacion < :hasta
             GROUP BY metodo_pago'
        );
        $stmt->execute($rango);

        $porMetodo = [
            'efectivo' => ['ingresos' => 0.0, 'pedidos' => 0],
            'transferencia' => ['ingresos' => 0.0, 'pedidos' => 0],
        ];
        $pedidos = 0;
        $subtotal = 0.0;
        $envio = 0.0;
        $total = 0.0;
        foreach ($stmt->fetchAll() as $fila) {
            $porMetodo[$fila['metodo_pago']] = [
                'ingresos' => (float) $fila['total'],
                'pedidos' => (int) $fila['pedidos'],
            ];
            $pedidos += (int) $fila['pedidos'];
            $subtotal += (float) $fila['subtotal'];
            $envio += (float) $fila['envio'];
            $total += (float) $fila['total'];
        }

        $cancel = $this->pdo->prepare(
            "SELECT COUNT(*) FROM pedidos
             WHERE estado = 'cancelado' AND fecha_creacion >= :desde AND fecha_creacion < :hasta"
        );
        $cancel->execute($rango);

        return [
            'ingresos_totales' => round($total, 2),
            'subtotal_productos' => round($subtotal, 2),
            'costo_envio_total' => round($envio, 2),
            'pedidos_completados' => $pedidos,
            'ticket_promedio' => $pedidos > 0 ? round($total / $pedidos, 2) : 0.0,
            'efectivo' => $porMetodo['efectivo'],
            'transferencia' => $porMetodo['transferencia'],
            'cancelaciones' => (int) $cancel->fetchColumn(),
        ];
    }

    /** Hoy: ingresos por hora. 7 días y mes: ingresos por día (con ceros en días sin ventas). */
    private function tendencia(string $periodo, string $desde, string $hoy, array $rango): array
    {
        if ($periodo === 'hoy') {
            $stmt = $this->pdo->prepare(
                'SELECT HOUR(fecha_creacion) AS clave, SUM(total) AS ingresos, COUNT(*) AS pedidos
                 FROM vw_ventas_entregadas
                 WHERE fecha_creacion >= :desde AND fecha_creacion < :hasta
                 GROUP BY HOUR(fecha_creacion)'
            );
            $stmt->execute($rango);
            $datos = [];
            foreach ($stmt->fetchAll() as $fila) {
                $datos[(int) $fila['clave']] = $fila;
            }

            $horas = array_keys($datos);
            $inicio = min(12, ...($horas ?: [12]));
            $fin = max(22, ...($horas ?: [22]));
            $puntos = [];
            for ($h = $inicio; $h <= $fin; $h++) {
                $puntos[] = [
                    'clave' => sprintf('%02d:00', $h),
                    'ingresos' => round((float) ($datos[$h]['ingresos'] ?? 0), 2),
                    'pedidos' => (int) ($datos[$h]['pedidos'] ?? 0),
                ];
            }

            return ['granularidad' => 'hora', 'puntos' => $puntos];
        }

        $stmt = $this->pdo->prepare(
            'SELECT DATE(fecha_creacion) AS clave, SUM(total) AS ingresos, COUNT(*) AS pedidos
             FROM vw_ventas_entregadas
             WHERE fecha_creacion >= :desde AND fecha_creacion < :hasta
             GROUP BY DATE(fecha_creacion)'
        );
        $stmt->execute($rango);
        $datos = [];
        foreach ($stmt->fetchAll() as $fila) {
            $datos[(string) $fila['clave']] = $fila;
        }

        $puntos = [];
        $dia = new DateTimeImmutable($desde);
        $ultimo = new DateTimeImmutable($hoy);
        for (; $dia <= $ultimo; $dia = $dia->modify('+1 day')) {
            $clave = $dia->format('Y-m-d');
            $puntos[] = [
                'clave' => $clave,
                'ingresos' => round((float) ($datos[$clave]['ingresos'] ?? 0), 2),
                'pedidos' => (int) ($datos[$clave]['pedidos'] ?? 0),
            ];
        }

        return ['granularidad' => 'dia', 'puntos' => $puntos];
    }

    /** Top 5 por unidades vendidas; el ingreso incluye extras (vw_ingresos_por_platillo). */
    private function topPlatillos(array $rango): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT v.id_platillo, pl.nombre, pl.imagen_url,
                    SUM(v.cantidad) AS unidades,
                    SUM(v.ingreso_linea_con_extras) AS ingreso
             FROM vw_ingresos_por_platillo v
             INNER JOIN platillos pl ON pl.id_platillo = v.id_platillo
             WHERE v.fecha_creacion >= :desde AND v.fecha_creacion < :hasta
             GROUP BY v.id_platillo, pl.nombre, pl.imagen_url
             ORDER BY unidades DESC, ingreso DESC, pl.nombre ASC
             LIMIT 5'
        );
        $stmt->execute($rango);

        return array_map(static fn (array $f): array => [
            'id_platillo' => (int) $f['id_platillo'],
            'nombre' => $f['nombre'],
            'imagen_url' => $f['imagen_url'],
            'unidades' => (int) $f['unidades'],
            'ingreso' => round((float) $f['ingreso'], 2),
        ], $stmt->fetchAll());
    }

    private function recientes(array $rango): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id_pedido, folio, nombre_cliente, metodo_pago, total, fecha_creacion
             FROM vw_ventas_entregadas
             WHERE fecha_creacion >= :desde AND fecha_creacion < :hasta
             ORDER BY fecha_creacion DESC, id_pedido DESC
             LIMIT 8'
        );
        $stmt->execute($rango);

        return array_map(static fn (array $f): array => [
            'id_pedido' => (int) $f['id_pedido'],
            'folio' => $f['folio'],
            'nombre_cliente' => $f['nombre_cliente'],
            'metodo_pago' => $f['metodo_pago'],
            'total' => (float) $f['total'],
            'fecha_creacion' => $f['fecha_creacion'],
        ], $stmt->fetchAll());
    }
}
