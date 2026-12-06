<?php

declare(strict_types=1);

/**
 * Modelo del dominio Pedidos (creación transaccional, consulta y trazabilidad).
 */
class PedidoModel
{
    private PDO $pdo;

    public function __construct(PDO $pdo)
    {
        $this->pdo = $pdo;
    }

    public function crearPedido(int $idUsuario, array $datos, string $claveIdempotencia): array
    {
        $pedidoExistente = $this->obtenerPorClaveIdempotencia($idUsuario, $claveIdempotencia);
        if ($pedidoExistente) {
            return $pedidoExistente;
        }

        $itemsSolicitados = $datos['items'] ?? [];
        if (!is_array($itemsSolicitados) || $itemsSolicitados === []) {
            throw new DomainException('El pedido debe contener al menos un platillo.');
        }

        $this->pdo->beginTransaction();

        try {
            $platillosMap = $this->cargarPlatillosParaPedido(
                array_column($itemsSolicitados, 'id_platillo')
            );

            $todosExtrasIds = [];
            foreach ($itemsSolicitados as $item) {
                foreach ($item['extras'] ?? [] as $idExtra) {
                    $todosExtrasIds[] = (int) $idExtra;
                }
            }
            $extrasMap = $this->cargarExtrasParaPedido($todosExtrasIds);

            $lineasPreparadas = [];
            $subtotal = 0.0;

            foreach ($itemsSolicitados as $item) {
                $idPlatillo = (int) $item['id_platillo'];
                $cantidad = (int) $item['cantidad'];
                $platillo = $platillosMap[$idPlatillo] ?? null;

                if (!$platillo) {
                    throw new DomainException("El platillo con ID {$idPlatillo} no existe.");
                }

                if (
                    !(bool) $platillo['activo']
                    || !(bool) $platillo['disponible']
                    || !(bool) $platillo['categoria_activa']
                ) {
                    throw new DomainException(
                        "El platillo «{$platillo['nombre']}» no está disponible actualmente."
                    );
                }

                $extrasLinea = [];
                $sumaExtras = 0.0;
                $extrasVistos = [];

                foreach ($item['extras'] ?? [] as $rawIdExtra) {
                    $idExtra = (int) $rawIdExtra;
                    if (isset($extrasVistos[$idExtra])) {
                        continue;
                    }
                    $extrasVistos[$idExtra] = true;

                    $extra = $extrasMap[$idExtra] ?? null;
                    if (!$extra) {
                        throw new DomainException(
                            "Uno de los extras seleccionados para «{$platillo['nombre']}» no existe."
                        );
                    }

                    if (!(bool) $extra['activo'] || !(bool) $extra['disponible']) {
                        throw new DomainException(
                            "El extra «{$extra['nombre']}» de «{$platillo['nombre']}» ya no está disponible."
                        );
                    }

                    if ((int) $extra['id_platillo'] !== $idPlatillo) {
                        throw new DomainException(
                            "El extra «{$extra['nombre']}» no corresponde al platillo «{$platillo['nombre']}»."
                        );
                    }

                    $precioExtra = round((float) $extra['precio_adicional'], 2);
                    $sumaExtras += $precioExtra;
                    $extrasLinea[] = [
                        'id_extra' => $idExtra,
                        'nombre' => $extra['nombre'],
                        'precio_adicional' => $precioExtra,
                    ];
                }

                $precioUnitario = round((float) $platillo['precio'], 2);
                $subtotalLinea = round(($precioUnitario + $sumaExtras) * $cantidad, 2);
                $subtotal = round($subtotal + $subtotalLinea, 2);

                $lineasPreparadas[] = [
                    'id_platillo' => $idPlatillo,
                    'nombre_platillo' => $platillo['nombre'],
                    'cantidad' => $cantidad,
                    'precio_unitario' => $precioUnitario,
                    'notas_cocina' => $item['notas_cocina'] ?? null,
                    'extras' => $extrasLinea,
                ];
            }

            if ($subtotal <= 0) {
                throw new DomainException('El subtotal calculado debe ser mayor a 0.');
            }

            $config = $this->pdo->query(
                'SELECT costo_envio_fijo, tiempo_estimado_minutos
                 FROM configuracion_sistema
                 WHERE id_config = 1'
            )->fetch();

            $costoEnvio = round((float) ($config['costo_envio_fijo'] ?? 35.00), 2);
            $total = round($subtotal + $costoEnvio, 2);

            $stmtDir = $this->pdo->prepare('CALL sp_guardar_direccion_usuario(?, ?, ?, ?, ?)');
            $stmtDir->execute([
                $idUsuario,
                $datos['direccion_entrega_texto'],
                $datos['referencias_entrega'],
                $datos['telefono_contacto'],
                getAesKey(),
            ]);
            $stmtDir->closeCursor();

            $stmtIdDir = $this->pdo->prepare(
                'SELECT id_direccion FROM direcciones_entrega WHERE id_usuario = ?'
            );
            $stmtIdDir->execute([$idUsuario]);
            $idDireccion = (int) $stmtIdDir->fetchColumn();

            $stmtPedido = $this->pdo->prepare(
                "INSERT INTO pedidos (
                    id_usuario, clave_idempotencia, id_direccion, direccion_entrega_texto,
                    referencias_entrega, telefono_contacto, notas_entrega,
                    metodo_pago, subtotal, costo_envio, total,
                    estado, fecha_entrega_estimada
                ) VALUES (?, ?, ?, ?, ?, AES_ENCRYPT(?, ?), ?, ?, ?, ?, ?, 'pendiente', NOW())"
            );
            $stmtPedido->execute([
                $idUsuario,
                $claveIdempotencia,
                $idDireccion > 0 ? $idDireccion : null,
                $datos['direccion_entrega_texto'],
                $datos['referencias_entrega'],
                $datos['telefono_contacto'],
                getAesKey(),
                $datos['notas_entrega'],
                $datos['metodo_pago'],
                $subtotal,
                $costoEnvio,
                $total,
            ]);

            $idPedido = (int) $this->pdo->lastInsertId();

            $stmtDetalle = $this->pdo->prepare(
                'INSERT INTO detalle_pedidos (
                    id_pedido, id_platillo, nombre_platillo_historico,
                    cantidad, precio_unitario_historico, notas_cocina
                ) VALUES (?, ?, ?, ?, ?, ?)'
            );

            $stmtDetalleExtra = $this->pdo->prepare(
                'INSERT INTO detalle_pedido_extras (
                    id_detalle, id_extra, nombre_extra_historico, precio_adicional_historico
                ) VALUES (?, ?, ?, ?)'
            );

            foreach ($lineasPreparadas as $linea) {
                $stmtDetalle->execute([
                    $idPedido,
                    $linea['id_platillo'],
                    $linea['nombre_platillo'],
                    $linea['cantidad'],
                    $linea['precio_unitario'],
                    $linea['notas_cocina'],
                ]);
                $idDetalle = (int) $this->pdo->lastInsertId();

                foreach ($linea['extras'] as $extra) {
                    $stmtDetalleExtra->execute([
                        $idDetalle,
                        $extra['id_extra'],
                        $extra['nombre'],
                        $extra['precio_adicional'],
                    ]);
                }
            }

            $this->pdo->commit();

            $pedido = $this->obtenerPedidoDetalle($idPedido, $idUsuario, 'cliente');
            if (!$pedido) {
                throw new RuntimeException('No se pudo recuperar el pedido recién creado.');
            }

            return $pedido;
        } catch (PDOException $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }

            if ($e->getCode() === '23000') {
                $pedidoExistente = $this->obtenerPorClaveIdempotencia(
                    $idUsuario,
                    $claveIdempotencia
                );
                if ($pedidoExistente) {
                    return $pedidoExistente;
                }
            }

            throw $e;
        } catch (Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    private function obtenerPorClaveIdempotencia(int $idUsuario, string $clave): ?array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id_pedido
             FROM pedidos
             WHERE id_usuario = :id_usuario AND clave_idempotencia = :clave'
        );
        $stmt->execute([
            ':id_usuario' => $idUsuario,
            ':clave' => $clave,
        ]);
        $idPedido = $stmt->fetchColumn();

        return $idPedido === false
            ? null
            : $this->obtenerPedidoDetalle((int) $idPedido, $idUsuario, 'cliente');
    }

    public function obtenerPedidoDetalle(int $idPedido, int $idUsuario, string $rol): ?array
    {
        $sql = 'SELECT p.*,
                       CONVERT(AES_DECRYPT(p.telefono_contacto, :clave_telefono) USING utf8mb4) AS telefono_contacto_descifrado,
                       u.nombre_completo AS nombre_cliente,
                       CONVERT(AES_DECRYPT(u.correo, :clave_correo) USING utf8mb4) AS correo_cliente
                FROM pedidos p
                INNER JOIN usuarios u ON u.id_usuario = p.id_usuario
                WHERE p.id_pedido = :id_pedido';
        $params = [
            ':clave_telefono' => getAesKey(),
            ':clave_correo' => getAesKey(),
            ':id_pedido' => $idPedido,
        ];

        if ($rol !== 'administrador') {
            $sql .= ' AND p.id_usuario = :id_usuario';
            $params[':id_usuario'] = $idUsuario;
        }

        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        $cabecera = $stmt->fetch();

        return $cabecera ? $this->hidratarPedido($cabecera) : null;
    }

    public function obtenerPedidoPorFolio(string $folio, int $idUsuario, string $rol): ?array
    {
        $sql = 'SELECT p.*,
                       CONVERT(AES_DECRYPT(p.telefono_contacto, :clave_telefono) USING utf8mb4) AS telefono_contacto_descifrado,
                       u.nombre_completo AS nombre_cliente,
                       CONVERT(AES_DECRYPT(u.correo, :clave_correo) USING utf8mb4) AS correo_cliente
                FROM pedidos p
                INNER JOIN usuarios u ON u.id_usuario = p.id_usuario
                WHERE p.folio = :folio';
        $params = [
            ':clave_telefono' => getAesKey(),
            ':clave_correo' => getAesKey(),
            ':folio' => trim($folio),
        ];

        if ($rol !== 'administrador') {
            $sql .= ' AND p.id_usuario = :id_usuario';
            $params[':id_usuario'] = $idUsuario;
        }

        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        $cabecera = $stmt->fetch();

        return $cabecera ? $this->hidratarPedido($cabecera) : null;
    }

    public function listarPedidosPorUsuario(int $idUsuario): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id_pedido, folio, direccion_entrega_texto, referencias_entrega,
                    CONVERT(AES_DECRYPT(telefono_contacto, ?) USING utf8mb4) AS telefono_contacto,
                    notas_entrega, metodo_pago, subtotal,
                    costo_envio, total, estado, motivo_cancelacion,
                    fecha_creacion, fecha_entrega_estimada
             FROM pedidos
             WHERE id_usuario = ?
             ORDER BY fecha_creacion DESC
             LIMIT 30'
        );
        $stmt->execute([getAesKey(), $idUsuario]);

        return array_map(static function (array $fila): array {
            return [
                'id_pedido' => (int) $fila['id_pedido'],
                'folio' => $fila['folio'],
                'direccion_entrega_texto' => $fila['direccion_entrega_texto'],
                'referencias_entrega' => $fila['referencias_entrega'],
                'telefono_contacto' => $fila['telefono_contacto'],
                'notas_entrega' => $fila['notas_entrega'],
                'metodo_pago' => $fila['metodo_pago'],
                'subtotal' => (float) $fila['subtotal'],
                'costo_envio' => (float) $fila['costo_envio'],
                'total' => (float) $fila['total'],
                'estado' => $fila['estado'],
                'motivo_cancelacion' => $fila['motivo_cancelacion'],
                'fecha_creacion' => $fila['fecha_creacion'],
                'fecha_entrega_estimada' => $fila['fecha_entrega_estimada'],
            ];
        }, $stmt->fetchAll());
    }

    private function cargarPlatillosParaPedido(array $ids): array
    {
        $ids = array_values(array_unique(array_filter(array_map('intval', $ids), static fn (int $id): bool => $id > 0)));
        if ($ids === []) {
            return [];
        }

        $placeholders = implode(', ', array_fill(0, count($ids), '?'));
        $stmt = $this->pdo->prepare(
            "SELECT p.id_platillo, p.nombre, p.precio, p.disponible, p.activo,
                    c.activa AS categoria_activa
             FROM platillos p
             INNER JOIN categorias c ON c.id_categoria = p.id_categoria
             WHERE p.id_platillo IN ($placeholders)"
        );
        $stmt->execute($ids);

        $mapa = [];
        foreach ($stmt->fetchAll() as $fila) {
            $mapa[(int) $fila['id_platillo']] = $fila;
        }
        return $mapa;
    }

    private function cargarExtrasParaPedido(array $ids): array
    {
        $ids = array_values(array_unique(array_filter(array_map('intval', $ids), static fn (int $id): bool => $id > 0)));
        if ($ids === []) {
            return [];
        }

        $placeholders = implode(', ', array_fill(0, count($ids), '?'));
        $stmt = $this->pdo->prepare(
            "SELECT id_extra, id_platillo, nombre, precio_adicional, disponible, activo
             FROM extras_platillo
             WHERE id_extra IN ($placeholders)"
        );
        $stmt->execute($ids);

        $mapa = [];
        foreach ($stmt->fetchAll() as $fila) {
            $mapa[(int) $fila['id_extra']] = $fila;
        }
        return $mapa;
    }

    private function hidratarPedido(array $cabecera): array
    {
        $idPedido = (int) $cabecera['id_pedido'];

        $stmtItems = $this->pdo->prepare(
            'SELECT dp.id_detalle, dp.id_platillo, dp.nombre_platillo_historico,
                    dp.cantidad, dp.precio_unitario_historico, dp.notas_cocina,
                    pl.imagen_url
             FROM detalle_pedidos dp
             LEFT JOIN platillos pl ON pl.id_platillo = dp.id_platillo
             WHERE dp.id_pedido = ?
             ORDER BY dp.id_detalle ASC'
        );
        $stmtItems->execute([$idPedido]);
        $detalles = $stmtItems->fetchAll();

        $extrasPorDetalle = [];
        $idsDetalle = array_map(static fn (array $d): int => (int) $d['id_detalle'], $detalles);
        if ($idsDetalle !== []) {
            $placeholders = implode(', ', array_fill(0, count($idsDetalle), '?'));
            $stmtExtras = $this->pdo->prepare(
                "SELECT id_detalle_extra, id_detalle, id_extra,
                        nombre_extra_historico, precio_adicional_historico
                 FROM detalle_pedido_extras
                 WHERE id_detalle IN ($placeholders)
                 ORDER BY id_detalle_extra ASC"
            );
            $stmtExtras->execute($idsDetalle);

            foreach ($stmtExtras->fetchAll() as $ex) {
                $extrasPorDetalle[(int) $ex['id_detalle']][] = [
                    'id_detalle_extra' => (int) $ex['id_detalle_extra'],
                    'id_extra' => (int) $ex['id_extra'],
                    'nombre' => $ex['nombre_extra_historico'],
                    'precio_adicional' => (float) $ex['precio_adicional_historico'],
                ];
            }
        }

        $items = [];
        foreach ($detalles as $d) {
            $idDetalle = (int) $d['id_detalle'];
            $extras = $extrasPorDetalle[$idDetalle] ?? [];
            $sumaExtras = array_reduce(
                $extras,
                static fn (float $acc, array $ex): float => $acc + $ex['precio_adicional'],
                0.0
            );
            $precioBase = (float) $d['precio_unitario_historico'];
            $cantidad = (int) $d['cantidad'];

            $items[] = [
                'id_detalle' => $idDetalle,
                'id_platillo' => (int) $d['id_platillo'],
                'nombre' => $d['nombre_platillo_historico'],
                'imagen_url' => $d['imagen_url'],
                'cantidad' => $cantidad,
                'precio_unitario' => $precioBase,
                'notas_cocina' => $d['notas_cocina'],
                'extras' => $extras,
                'subtotal_linea' => round(($precioBase + $sumaExtras) * $cantidad, 2),
            ];
        }

        $stmtHist = $this->pdo->prepare(
            'SELECT h.id_historial, h.estado_anterior, h.estado_nuevo,
                    h.observacion, h.fecha_cambio, u.nombre_completo AS responsable
             FROM historial_estados_pedido h
             INNER JOIN usuarios u ON u.id_usuario = h.id_usuario_responsable
             WHERE h.id_pedido = ?
             ORDER BY h.fecha_cambio ASC, h.id_historial ASC'
        );
        $stmtHist->execute([$idPedido]);

        return [
            'id_pedido' => $idPedido,
            'folio' => $cabecera['folio'],
            'id_usuario' => (int) $cabecera['id_usuario'],
            'nombre_cliente' => $cabecera['nombre_cliente'] ?? null,
            'correo_cliente' => $cabecera['correo_cliente'] ?? null,
            'id_direccion' => $cabecera['id_direccion'] !== null ? (int) $cabecera['id_direccion'] : null,
            'direccion_entrega_texto' => $cabecera['direccion_entrega_texto'],
            'referencias_entrega' => $cabecera['referencias_entrega'],
            'telefono_contacto' => $cabecera['telefono_contacto_descifrado'],
            'notas_entrega' => $cabecera['notas_entrega'],
            'metodo_pago' => $cabecera['metodo_pago'],
            'subtotal' => (float) $cabecera['subtotal'],
            'costo_envio' => (float) $cabecera['costo_envio'],
            'total' => (float) $cabecera['total'],
            'estado' => $cabecera['estado'],
            'motivo_cancelacion' => $cabecera['motivo_cancelacion'],
            'fecha_creacion' => $cabecera['fecha_creacion'],
            'fecha_entrega_estimada' => $cabecera['fecha_entrega_estimada'],
            'items' => $items,
            'historial' => $stmtHist->fetchAll(),
        ];
    }
}
