<?php
class UsuarioModel {
    private PDO $pdo;

    public function __construct(PDO $pdo) {
        $this->pdo = $pdo;
    }

    public function registrarCliente(array $data): array {
        $hash = password_hash($data['password'], PASSWORD_BCRYPT);
        $stmt = $this->pdo->prepare('CALL sp_registrar_cliente(?, ?, ?, ?, ?, ?, ?, @nuevo_id)');
        $stmt->execute([
            $data['nombre_completo'],
            $data['correo'],
            $data['telefono'],
            $hash,
            $data['direccion'] ?? null,
            $data['referencias'] ?? null,
            getAesKey()
        ]);
        $stmt->closeCursor();

        $id = (int)$this->pdo->query('SELECT @nuevo_id AS id')->fetch()['id'];
        return $this->obtenerPorId($id);
    }

    public function autenticar(string $correo, string $password): ?array {
        $claveAes = getAesKey();
        $stmt = $this->pdo->prepare(
            'SELECT id_usuario, nombre_completo,
                    CONVERT(AES_DECRYPT(correo, ?) USING utf8mb4) AS correo,
                    CONVERT(AES_DECRYPT(telefono, ?) USING utf8mb4) AS telefono,
                    password_hash, rol, estado
             FROM usuarios WHERE correo = AES_ENCRYPT(?, ?)'
        );
        $stmt->execute([$claveAes, $claveAes, strtolower(trim($correo)), $claveAes]);
        $user = $stmt->fetch();

        if (!$user || $user['estado'] !== 'activo' || !$user['password_hash']) {
            return null;
        }
        if (!password_verify($password, $user['password_hash'])) {
            return null;
        }

        $upd = $this->pdo->prepare('UPDATE usuarios SET ultimo_acceso = NOW() WHERE id_usuario = ?');
        $upd->execute([$user['id_usuario']]);

        unset($user['password_hash']);
        return $user;
    }

    public function obtenerPorId(int $idUsuario): ?array {
        $stmt = $this->pdo->prepare(
            'SELECT id_usuario, nombre_completo,
                    CONVERT(AES_DECRYPT(correo, ?) USING utf8mb4) AS correo,
                    CONVERT(AES_DECRYPT(telefono, ?) USING utf8mb4) AS telefono,
                    rol, estado, ultimo_acceso, fecha_registro
             FROM usuarios WHERE id_usuario = ?'
        );
        $claveAes = getAesKey();
        $stmt->execute([$claveAes, $claveAes, $idUsuario]);
        return $stmt->fetch() ?: null;
    }

    public function obtenerPerfilCompleto(int $idUsuario): array {
        $usuario = $this->obtenerPorId($idUsuario);

        $stmtDir = $this->pdo->prepare('CALL sp_obtener_direccion_usuario(?, ?)');
        $stmtDir->execute([$idUsuario, getAesKey()]);
        $direccion = $stmtDir->fetch() ?: null;
        $stmtDir->closeCursor();

        $stmtPed = $this->pdo->prepare(
            'SELECT id_pedido, folio, direccion_entrega_texto, metodo_pago, subtotal, costo_envio, total, estado, fecha_creacion
             FROM pedidos WHERE id_usuario = ? ORDER BY fecha_creacion DESC LIMIT 20'
        );
        $stmtPed->execute([$idUsuario]);
        $pedidos = $stmtPed->fetchAll();

        return [
            'usuario' => $usuario,
            'direccion' => $direccion,
            'pedidos' => $pedidos
        ];
    }

    public function actualizarPerfil(int $idUsuario, string $nombre, string $telefono, ?string $nuevaPassword = null): array {
        $this->pdo->beginTransaction();
        try {
            $stmtActor = $this->pdo->prepare('SET @app_user_id = ?');
            $stmtActor->execute([$idUsuario]);

            if ($nuevaPassword !== null && $nuevaPassword !== '') {
                $hash = password_hash($nuevaPassword, PASSWORD_BCRYPT);
                $stmt = $this->pdo->prepare(
                    'UPDATE usuarios SET nombre_completo = ?, telefono = AES_ENCRYPT(?, ?), password_hash = ? WHERE id_usuario = ?'
                );
                $stmt->execute([trim($nombre), trim($telefono), getAesKey(), $hash, $idUsuario]);
            } else {
                $stmt = $this->pdo->prepare(
                    'UPDATE usuarios SET nombre_completo = ?, telefono = AES_ENCRYPT(?, ?) WHERE id_usuario = ?'
                );
                $stmt->execute([trim($nombre), trim($telefono), getAesKey(), $idUsuario]);
            }
            $this->pdo->commit();
            return $this->obtenerPorId($idUsuario);
        } catch (Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function guardarDireccionUnica(int $idUsuario, string $direccion, ?string $referencias, string $telefono): array {
        $claveAes = getAesKey();
        $stmt = $this->pdo->prepare('CALL sp_guardar_direccion_usuario(?, ?, ?, ?, ?)');
        $stmt->execute([$idUsuario, $direccion, $referencias, $telefono, $claveAes]);
        $stmt->closeCursor();

        $stmtDir = $this->pdo->prepare('CALL sp_obtener_direccion_usuario(?, ?)');
        $stmtDir->execute([$idUsuario, $claveAes]);
        $fila = $stmtDir->fetch();
        $stmtDir->closeCursor();
        return $fila ?: [];
    }

    public function prepararRepetirPedido(int $idUsuario, int $idPedido): array {
        $stmt = $this->pdo->prepare('CALL sp_obtener_datos_repetir_pedido(?, ?)');
        $stmt->execute([$idUsuario, $idPedido]);
        $platillos = $stmt->fetchAll();
        $stmt->nextRowset();
        $extras = $stmt->fetchAll();
        $stmt->closeCursor();

        $extrasPorDetalle = [];
        foreach ($extras as $ex) {
            $extrasPorDetalle[$ex['id_detalle']][] = $ex;
        }

        $itemsValidos = [];
        $advertencias = [];

        foreach ($platillos as $pl) {
            if (!(bool)$pl['platillo_disponible']) {
                $advertencias[] = "El platillo «{$pl['nombre_platillo_historico']}» ya no está disponible y fue omitido.";
                continue;
            }

            $extrasItem = [];
            foreach ($extrasPorDetalle[$pl['id_detalle']] ?? [] as $ex) {
                if ((bool)$ex['extra_disponible']) {
                    $extrasItem[] = [
                        'id_extra' => (int)$ex['id_extra'],
                        'nombre' => $ex['nombre_extra_actual'],
                        'precio' => (float)$ex['precio_extra_actual']
                    ];
                } else {
                    $advertencias[] = "El extra «{$ex['nombre_extra_historico']}» en {$pl['nombre_actual']} no está disponible.";
                }
            }

            $itemsValidos[] = [
                'id_platillo' => (int)$pl['id_platillo'],
                'nombre' => $pl['nombre_actual'],
                'precio' => (float)$pl['precio_actual'],
                'imagen_url' => $pl['imagen_url'],
                'cantidad' => (int)$pl['cantidad'],
                'notas_cocina' => $pl['notas_cocina'] ?? '',
                'extras' => $extrasItem
            ];
        }

        return [
            'items' => $itemsValidos,
            'advertencias' => $advertencias
        ];
    }

    // --- MÉTODOS ADMINISTRATIVOS (VISTA 3.11 CONTROL DE USUARIOS) ---

    public function listarUsuariosAdmin(string $busqueda = '', string $rol = '', string $estado = '', bool $soloPersonal = true): array {
        $where = [];
        $params = [];

        if ($soloPersonal) {
            $where[] = "rol <> 'cliente'";
        }
        if ($busqueda !== '') {
            $where[] = '(nombre_completo LIKE ? OR CONVERT(AES_DECRYPT(correo, ?) USING utf8mb4) LIKE ?)';
            $like = '%' . $busqueda . '%';
            $params[] = $like;
            $params[] = getAesKey();
            $params[] = $like;
        }
        if ($rol !== '' && $rol !== 'todos') {
            $where[] = 'rol = ?';
            $params[] = $rol;
        }
        if ($estado !== '' && $estado !== 'todos') {
            $where[] = 'estado = ?';
            $params[] = $estado;
        }

        $sqlWhere = $where ? 'WHERE ' . implode(' AND ', $where) : '';
        $claveAes = getAesKey();
        $stmt = $this->pdo->prepare(
            "SELECT id_usuario, nombre_completo,
                    CONVERT(AES_DECRYPT(correo, ?) USING utf8mb4) AS correo,
                    CONVERT(AES_DECRYPT(telefono, ?) USING utf8mb4) AS telefono,
                    rol, estado, ultimo_acceso, fecha_registro, tiene_direccion, total_pedidos
             FROM vw_usuarios_admin $sqlWhere ORDER BY fecha_registro DESC"
        );
        $stmt->execute(array_merge([$claveAes, $claveAes], $params));
        $lista = $stmt->fetchAll();

        $kpiSql = $soloPersonal
            ? "SELECT
                COUNT(*) AS total,
                SUM(estado = 'activo') AS activas,
                SUM(estado = 'suspendido') AS suspendidas
               FROM usuarios WHERE rol <> 'cliente'"
            : "SELECT
                COUNT(*) AS total,
                SUM(estado = 'activo') AS activas,
                SUM(estado = 'suspendido') AS suspendidas
               FROM usuarios";
        $kpis = $this->pdo->query($kpiSql)->fetch();

        $stmtBitacora = $this->pdo->prepare(
            'SELECT b.id_bitacora, b.accion, b.detalle, b.fecha_evento,
                    ua.nombre_completo AS afectado_nombre,
                    CONVERT(AES_DECRYPT(ua.correo, ?) USING utf8mb4) AS afectado_correo,
                    ac.nombre_completo AS actor_nombre
             FROM bitacora_usuarios b
             INNER JOIN usuarios ua ON ua.id_usuario = b.id_usuario_afectado
             LEFT JOIN usuarios ac ON ac.id_usuario = b.id_usuario_actor
             ORDER BY b.fecha_evento DESC LIMIT 50'
        );
        $stmtBitacora->execute([$claveAes]);
        $bitacora = $stmtBitacora->fetchAll();

        return [
            'usuarios' => $lista,
            'kpis' => [
                'total' => (int)($kpis['total'] ?? 0),
                'activas' => (int)($kpis['activas'] ?? 0),
                'suspendidas' => (int)($kpis['suspendidas'] ?? 0),
            ],
            'bitacora' => $bitacora
        ];
    }

    public function crearPersonal(
        int $idAdmin,
        string $nombre,
        string $correo,
        ?string $telefono,
        string $password,
        string $rol
    ): array {
        $passwordHash = password_hash($password, PASSWORD_BCRYPT);
        $this->pdo->beginTransaction();
        try {
            $stmtActor = $this->pdo->prepare('SET @app_user_id = ?');
            $stmtActor->execute([$idAdmin]);

            $stmt = $this->pdo->prepare(
                "INSERT INTO usuarios (
                    nombre_completo, correo, telefono, password_hash, rol, estado
                ) VALUES (?, AES_ENCRYPT(?, ?), AES_ENCRYPT(?, ?), ?, ?, 'activo')"
            );
            $stmt->execute([
                trim($nombre),
                strtolower(trim($correo)),
                getAesKey(),
                $telefono,
                getAesKey(),
                $passwordHash,
                $rol,
            ]);
            $idUsuario = (int)$this->pdo->lastInsertId();
            $this->pdo->commit();

            $usuario = $this->obtenerPorId($idUsuario);
            if (!$usuario) {
                throw new RuntimeException('No se pudo recuperar la cuenta recién creada.');
            }

            return $usuario;
        } catch (Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function cambiarEstadoUsuario(int $idAdmin, int $idObjetivo, string $nuevoEstado): void {
        $stmt = $this->pdo->prepare('CALL sp_cambiar_estado_usuario(?, ?, ?)');
        $stmt->execute([$idAdmin, $idObjetivo, $nuevoEstado]);
        $stmt->closeCursor();
    }

    public function cambiarRolUsuario(int $idAdmin, int $idObjetivo, string $nuevoRol): void {
        $stmtActor = $this->pdo->prepare('SET @app_user_id = ?');
        $stmtActor->execute([$idAdmin]);

        $stmt = $this->pdo->prepare('UPDATE usuarios SET rol = ? WHERE id_usuario = ?');
        $stmt->execute([$nuevoRol, $idObjetivo]);
    }
}