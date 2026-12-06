DROP DATABASE IF EXISTS carlosjr_db;
CREATE DATABASE carlosjr_db
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;
USE carlosjr_db;

CREATE TABLE usuarios (
    id_usuario INT AUTO_INCREMENT PRIMARY KEY,
    nombre_completo VARCHAR(120) NOT NULL,
    correo VARBINARY(256) NOT NULL UNIQUE,
    telefono VARBINARY(32) NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    rol ENUM('cliente', 'cocinero', 'repartidor', 'administrador') NOT NULL DEFAULT 'cliente',
    estado ENUM('activo', 'suspendido') NOT NULL DEFAULT 'activo',
    ultimo_acceso DATETIME NULL,
    fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_usuarios_nombre CHECK (CHAR_LENGTH(TRIM(nombre_completo)) >= 3),
    CONSTRAINT chk_usuarios_telefono CHECK (telefono IS NULL OR OCTET_LENGTH(telefono) > 0),
    CONSTRAINT chk_usuarios_password_hash CHECK (CHAR_LENGTH(password_hash) >= 60),
    INDEX idx_usuarios_rol_estado (rol, estado)
) ENGINE=InnoDB;

CREATE TABLE direcciones_entrega (
    id_direccion INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario INT NOT NULL,
    direccion_completa VARBINARY(512) NOT NULL,
    referencias VARBINARY(256) NULL,
    telefono_contacto VARBINARY(32) NOT NULL,
    fecha_actualizacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uq_direccion_usuario UNIQUE (id_usuario),
    FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    CONSTRAINT chk_dir_cifrada CHECK (OCTET_LENGTH(direccion_completa) > 0),
    CONSTRAINT chk_dir_telefono CHECK (OCTET_LENGTH(telefono_contacto) > 0)
) ENGINE=InnoDB;

CREATE TABLE bitacora_usuarios (
    id_bitacora INT AUTO_INCREMENT PRIMARY KEY,
    id_usuario_afectado INT NOT NULL,
    id_usuario_actor INT NULL,
    accion ENUM('registro', 'cambio_rol', 'suspension', 'reactivacion', 'actualizacion_perfil') NOT NULL,
    detalle VARCHAR(255) NOT NULL,
    fecha_evento DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (id_usuario_afectado) REFERENCES usuarios(id_usuario)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    FOREIGN KEY (id_usuario_actor) REFERENCES usuarios(id_usuario)
        ON DELETE SET NULL
        ON UPDATE CASCADE,
    INDEX idx_bitacora_fecha (fecha_evento DESC)
) ENGINE=InnoDB;

CREATE TABLE categorias (
    id_categoria INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(60) NOT NULL UNIQUE,
    orden_visualizacion INT NOT NULL DEFAULT 0,
    activa BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT chk_categorias_orden CHECK (orden_visualizacion >= 0)
) ENGINE=InnoDB;

CREATE TABLE platillos (
    id_platillo INT AUTO_INCREMENT PRIMARY KEY,
    id_categoria INT NOT NULL,
    nombre VARCHAR(80) NOT NULL,
    descripcion VARCHAR(250) NOT NULL,
    precio DECIMAL(10, 2) NOT NULL,
    imagen_url VARCHAR(255) NOT NULL,
    disponible BOOLEAN NOT NULL DEFAULT TRUE,
    es_promocion BOOLEAN NOT NULL DEFAULT FALSE,
    es_favorito BOOLEAN NOT NULL DEFAULT FALSE,
    orden_visualizacion INT NOT NULL DEFAULT 0,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    FOREIGN KEY (id_categoria) REFERENCES categorias(id_categoria)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,
    CONSTRAINT chk_platillos_nombre CHECK (CHAR_LENGTH(TRIM(nombre)) >= 3),
    CONSTRAINT chk_platillos_descripcion CHECK (CHAR_LENGTH(TRIM(descripcion)) > 0),
    CONSTRAINT chk_platillos_imagen CHECK (CHAR_LENGTH(TRIM(imagen_url)) > 0),
    CONSTRAINT chk_platillos_precio CHECK (precio > 0),
    CONSTRAINT chk_platillos_orden CHECK (orden_visualizacion >= 0),
    INDEX idx_platillos_catalogo (activo, disponible, id_categoria)
) ENGINE=InnoDB;

CREATE TABLE extras_platillo (
    id_extra INT AUTO_INCREMENT PRIMARY KEY,
    id_platillo INT NOT NULL,
    nombre VARCHAR(60) NOT NULL,
    precio_adicional DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    disponible BOOLEAN NOT NULL DEFAULT TRUE,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    FOREIGN KEY (id_platillo) REFERENCES platillos(id_platillo)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,
    CONSTRAINT chk_extras_nombre CHECK (CHAR_LENGTH(TRIM(nombre)) >= 2),
    CONSTRAINT chk_extras_precio CHECK (precio_adicional >= 0),
    INDEX idx_extras_platillo (id_platillo, activo, disponible)
) ENGINE=InnoDB;

CREATE TABLE configuracion_sistema (
    id_config TINYINT PRIMARY KEY DEFAULT 1,
    tiempo_estimado_minutos INT NOT NULL DEFAULT 67,
    umbral_retraso_minutos INT NOT NULL DEFAULT 30,
    costo_envio_fijo DECIMAL(10, 2) NOT NULL DEFAULT 35.00,
    CONSTRAINT chk_config_singleton CHECK (id_config = 1),
    CONSTRAINT chk_config_valores CHECK (
        tiempo_estimado_minutos > 0
        AND umbral_retraso_minutos > 0
        AND costo_envio_fijo >= 0
    )
) ENGINE=InnoDB;

CREATE TABLE secuencia_folios (
    id_seq TINYINT PRIMARY KEY DEFAULT 1,
    ultimo_numero INT NOT NULL DEFAULT 0,
    CONSTRAINT chk_seq_singleton CHECK (id_seq = 1),
    CONSTRAINT chk_seq_valor CHECK (ultimo_numero >= 0)
) ENGINE=InnoDB;

CREATE TABLE horarios_atencion (
    id_horario INT AUTO_INCREMENT PRIMARY KEY,
    dia_semana ENUM('lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo') NOT NULL UNIQUE,
    hora_apertura TIME NOT NULL,
    hora_cierre TIME NOT NULL,
    activo BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT chk_horario_rango CHECK (hora_cierre > hora_apertura)
) ENGINE=InnoDB;


CREATE TABLE pedidos (
    id_pedido INT AUTO_INCREMENT PRIMARY KEY,
    folio VARCHAR(25) NOT NULL DEFAULT '' UNIQUE,
    id_usuario INT NOT NULL,
    clave_idempotencia CHAR(36) NULL,
    id_direccion INT NULL,
    direccion_entrega_texto VARCHAR(255) NOT NULL,
    referencias_entrega VARCHAR(150) NULL,
    telefono_contacto VARBINARY(32) NOT NULL,
    notas_entrega VARCHAR(150) NULL,
    metodo_pago ENUM('efectivo', 'transferencia') NOT NULL,
    subtotal DECIMAL(10, 2) NOT NULL,
    costo_envio DECIMAL(10, 2) NOT NULL DEFAULT 35.00,
    total DECIMAL(10, 2) NOT NULL,
    estado ENUM('pendiente', 'preparando', 'en_camino', 'entregado', 'cancelado') NOT NULL DEFAULT 'pendiente',
    motivo_cancelacion VARCHAR(200) NULL,
    id_usuario_ultimo_cambio INT NULL,
    fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fecha_entrega_estimada DATETIME NOT NULL,
    fecha_actualizacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,
    FOREIGN KEY (id_direccion) REFERENCES direcciones_entrega(id_direccion)
        ON DELETE SET NULL
        ON UPDATE CASCADE,
    FOREIGN KEY (id_usuario_ultimo_cambio) REFERENCES usuarios(id_usuario)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,
    CONSTRAINT chk_pedidos_direccion CHECK (CHAR_LENGTH(TRIM(direccion_entrega_texto)) >= 10),
    CONSTRAINT chk_pedidos_telefono CHECK (OCTET_LENGTH(telefono_contacto) > 0),
    CONSTRAINT chk_pedidos_montos CHECK (
        subtotal > 0
        AND costo_envio >= 0
        AND total = subtotal + costo_envio
    ),
    CONSTRAINT chk_pedidos_cancelacion CHECK (
        (estado <> 'cancelado' AND motivo_cancelacion IS NULL)
        OR (
            estado = 'cancelado'
            AND motivo_cancelacion IS NOT NULL
            AND CHAR_LENGTH(TRIM(motivo_cancelacion)) BETWEEN 5 AND 200
        )
    ),
    INDEX idx_pedidos_estado_fecha (estado, fecha_creacion),
    INDEX idx_pedidos_pago_fecha (metodo_pago, fecha_creacion),
    INDEX idx_pedidos_usuario_fecha (id_usuario, fecha_creacion),
    CONSTRAINT uq_pedidos_usuario_idempotencia UNIQUE (id_usuario, clave_idempotencia)
) ENGINE=InnoDB;

CREATE TABLE detalle_pedidos (
    id_detalle INT AUTO_INCREMENT PRIMARY KEY,
    id_pedido INT NOT NULL,
    id_platillo INT NOT NULL,
    nombre_platillo_historico VARCHAR(80) NOT NULL,
    cantidad INT NOT NULL,
    precio_unitario_historico DECIMAL(10, 2) NOT NULL,
    notas_cocina VARCHAR(150) NULL,
    FOREIGN KEY (id_pedido) REFERENCES pedidos(id_pedido)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    FOREIGN KEY (id_platillo) REFERENCES platillos(id_platillo)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,
    CONSTRAINT chk_detalle_cantidad CHECK (cantidad BETWEEN 1 AND 20),
    CONSTRAINT chk_detalle_precio CHECK (precio_unitario_historico > 0),
    INDEX idx_detalle_pedido (id_pedido),
    INDEX idx_detalle_platillo (id_platillo)
) ENGINE=InnoDB;

CREATE TABLE detalle_pedido_extras (
    id_detalle_extra INT AUTO_INCREMENT PRIMARY KEY,
    id_detalle INT NOT NULL,
    id_extra INT NOT NULL,
    nombre_extra_historico VARCHAR(60) NOT NULL,
    precio_adicional_historico DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    CONSTRAINT uq_detalle_extra UNIQUE (id_detalle, id_extra),
    FOREIGN KEY (id_detalle) REFERENCES detalle_pedidos(id_detalle)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    FOREIGN KEY (id_extra) REFERENCES extras_platillo(id_extra)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,
    CONSTRAINT chk_detalle_extra_precio CHECK (precio_adicional_historico >= 0),
    INDEX idx_detalle_extras_detalle (id_detalle)
) ENGINE=InnoDB;

CREATE TABLE historial_estados_pedido (
    id_historial INT AUTO_INCREMENT PRIMARY KEY,
    id_pedido INT NOT NULL,
    id_usuario_responsable INT NOT NULL,
    estado_anterior ENUM('pendiente', 'preparando', 'en_camino', 'entregado', 'cancelado') NULL,
    estado_nuevo ENUM('pendiente', 'preparando', 'en_camino', 'entregado', 'cancelado') NOT NULL,
    observacion VARCHAR(200) NULL,
    fecha_cambio DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (id_pedido) REFERENCES pedidos(id_pedido)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    FOREIGN KEY (id_usuario_responsable) REFERENCES usuarios(id_usuario)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,
    INDEX idx_historial_pedido_fecha (id_pedido, fecha_cambio)
) ENGINE=InnoDB;

-- ============================================================================
-- TRIGGERS DE INTEGRIDAD, BITÁCORA Y TRAZABILIDAD
-- ============================================================================
DELIMITER //

DROP TRIGGER IF EXISTS trg_usuarios_before_update//
CREATE TRIGGER trg_usuarios_before_update
BEFORE UPDATE ON usuarios
FOR EACH ROW
BEGIN
    DECLARE v_admins_activos INT DEFAULT 0;
    IF OLD.rol = 'administrador' AND OLD.estado = 'activo'
       AND (NEW.rol <> 'administrador' OR NEW.estado <> 'activo') THEN
        SELECT COUNT(*) INTO v_admins_activos
        FROM usuarios
        WHERE rol = 'administrador' AND estado = 'activo' AND id_usuario <> OLD.id_usuario;
        IF v_admins_activos = 0 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'No se puede suspender ni degradar al único administrador activo del sistema.';
        END IF;
    END IF;
END//

DROP TRIGGER IF EXISTS trg_usuarios_after_insert//
CREATE TRIGGER trg_usuarios_after_insert
AFTER INSERT ON usuarios
FOR EACH ROW
BEGIN
    INSERT INTO bitacora_usuarios (id_usuario_afectado, id_usuario_actor, accion, detalle)
    VALUES (
        NEW.id_usuario,
        COALESCE(@app_user_id, NEW.id_usuario),
        'registro',
        CONCAT('Cuenta creada (', NEW.rol, ') - Estado: ', NEW.estado)
    );
END//

DROP TRIGGER IF EXISTS trg_usuarios_after_update//
CREATE TRIGGER trg_usuarios_after_update
AFTER UPDATE ON usuarios
FOR EACH ROW
BEGIN
    IF OLD.estado <> NEW.estado THEN
        INSERT INTO bitacora_usuarios (id_usuario_afectado, id_usuario_actor, accion, detalle)
        VALUES (
            NEW.id_usuario,
            COALESCE(@app_user_id, NEW.id_usuario),
            CASE
                WHEN OLD.estado = 'suspendido' AND NEW.estado = 'activo' THEN 'reactivacion'
                WHEN NEW.estado = 'suspendido' THEN 'suspension'
                ELSE 'actualizacion_perfil'
            END,
            CONCAT('Estado cambiado de ', OLD.estado, ' a ', NEW.estado)
        );
    END IF;

    IF OLD.rol <> NEW.rol THEN
        INSERT INTO bitacora_usuarios (id_usuario_afectado, id_usuario_actor, accion, detalle)
        VALUES (
            NEW.id_usuario,
            COALESCE(@app_user_id, NEW.id_usuario),
            'cambio_rol',
            CONCAT('Rol cambiado de ', OLD.rol, ' a ', NEW.rol)
        );
    END IF;
END//

DROP TRIGGER IF EXISTS trg_pedidos_before_insert//
CREATE TRIGGER trg_pedidos_before_insert
BEFORE INSERT ON pedidos
FOR EACH ROW
BEGIN
    DECLARE v_eta_min INT DEFAULT 67;
    DECLARE v_envio DECIMAL(10, 2) DEFAULT 35.00;
    DECLARE v_seq INT DEFAULT 0;
    DECLARE v_rol VARCHAR(20);
    DECLARE v_estado_usuario VARCHAR(20);
    DECLARE v_dir_owner INT;

    SELECT rol, estado INTO v_rol, v_estado_usuario
    FROM usuarios
    WHERE id_usuario = NEW.id_usuario;

    IF v_rol <> 'cliente' OR v_estado_usuario <> 'activo' THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Solo un usuario con rol cliente y estado activo puede confirmar pedidos.';
    END IF;

    IF NEW.subtotal <= 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'El subtotal debe ser mayor a 0 y abarcar al menos un producto.';
    END IF;

    IF NEW.id_direccion IS NOT NULL THEN
        SELECT id_usuario INTO v_dir_owner FROM direcciones_entrega WHERE id_direccion = NEW.id_direccion;
        IF v_dir_owner IS NULL OR v_dir_owner <> NEW.id_usuario THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'La dirección seleccionada no pertenece al usuario.';
        END IF;
    END IF;

    SELECT tiempo_estimado_minutos, costo_envio_fijo INTO v_eta_min, v_envio
    FROM configuracion_sistema
    WHERE id_config = 1;

    UPDATE secuencia_folios
    SET ultimo_numero = ultimo_numero + 1
    WHERE id_seq = 1;

    SELECT ultimo_numero INTO v_seq
    FROM secuencia_folios
    WHERE id_seq = 1;

    IF NEW.fecha_creacion IS NULL THEN
        SET NEW.fecha_creacion = CURRENT_TIMESTAMP;
    END IF;

    SET NEW.folio = CONCAT('CJR-', DATE_FORMAT(NEW.fecha_creacion, '%Y%m%d'), '-', LPAD(v_seq, 5, '0'));
    SET NEW.estado = 'pendiente';
    SET NEW.motivo_cancelacion = NULL;
    SET NEW.costo_envio = v_envio;
    SET NEW.total = NEW.subtotal + NEW.costo_envio;
    SET NEW.fecha_entrega_estimada = DATE_ADD(NEW.fecha_creacion, INTERVAL v_eta_min MINUTE);
    SET NEW.id_usuario_ultimo_cambio = NEW.id_usuario;
END//

DROP TRIGGER IF EXISTS trg_pedidos_after_insert//
CREATE TRIGGER trg_pedidos_after_insert
AFTER INSERT ON pedidos
FOR EACH ROW
BEGIN
    INSERT INTO historial_estados_pedido (
        id_pedido, id_usuario_responsable, estado_anterior, estado_nuevo, observacion
    ) VALUES (
        NEW.id_pedido, NEW.id_usuario, NULL, NEW.estado, 'Pedido registrado en Checkout'
    );
END//

DROP TRIGGER IF EXISTS trg_detalle_pedidos_before_insert//
CREATE TRIGGER trg_detalle_pedidos_before_insert
BEFORE INSERT ON detalle_pedidos
FOR EACH ROW
BEGIN
    DECLARE v_activo BOOLEAN DEFAULT FALSE;
    DECLARE v_disponible BOOLEAN DEFAULT FALSE;
    SELECT activo, disponible INTO v_activo, v_disponible
    FROM platillos
    WHERE id_platillo = NEW.id_platillo;
    IF v_activo <> TRUE OR v_disponible <> TRUE THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Solo se pueden ordenar platillos activos y disponibles.';
    END IF;
END//

DROP TRIGGER IF EXISTS trg_detalle_extras_before_insert//
CREATE TRIGGER trg_detalle_extras_before_insert
BEFORE INSERT ON detalle_pedido_extras
FOR EACH ROW
BEGIN
    DECLARE v_extra_platillo INT;
    DECLARE v_detalle_platillo INT;
    DECLARE v_activo BOOLEAN DEFAULT FALSE;
    DECLARE v_disponible BOOLEAN DEFAULT FALSE;
    SELECT id_platillo INTO v_detalle_platillo
    FROM detalle_pedidos
    WHERE id_detalle = NEW.id_detalle;
    SELECT id_platillo, activo, disponible INTO v_extra_platillo, v_activo, v_disponible
    FROM extras_platillo
    WHERE id_extra = NEW.id_extra;
    IF v_activo <> TRUE OR v_disponible <> TRUE THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Solo se pueden incluir extras activos y disponibles.';
    END IF;
    IF v_extra_platillo <> v_detalle_platillo THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'El extra seleccionado no corresponde al platillo del pedido.';
    END IF;
END//

DROP TRIGGER IF EXISTS trg_pedidos_before_update//
CREATE TRIGGER trg_pedidos_before_update
BEFORE UPDATE ON pedidos
FOR EACH ROW
BEGIN
    DECLARE v_rol VARCHAR(20);
    DECLARE v_estado_usuario VARCHAR(20);
    IF OLD.estado <> NEW.estado THEN
        IF OLD.estado IN ('entregado', 'cancelado') THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'No se puede modificar el estado de un pedido entregado o cancelado.';
        END IF;
        IF NEW.estado <> 'cancelado' AND NOT (
            (OLD.estado = 'pendiente' AND NEW.estado = 'preparando')
            OR (OLD.estado = 'preparando' AND NEW.estado = 'en_camino')
            OR (OLD.estado = 'en_camino' AND NEW.estado = 'entregado')
        ) THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Los pedidos solo pueden transicionar hacia adelante paso a paso o cancelarse.';
        END IF;
        IF NEW.id_usuario_ultimo_cambio IS NULL THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Debe especificarse id_usuario_ultimo_cambio para auditar la transición.';
        END IF;
        SELECT rol, estado INTO v_rol, v_estado_usuario
        FROM usuarios
        WHERE id_usuario = NEW.id_usuario_ultimo_cambio;
        IF v_estado_usuario <> 'activo' THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Un usuario suspendido no puede modificar el estado de un pedido.';
        END IF;
        IF NEW.estado = 'cancelado' AND v_rol <> 'administrador' THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Solo el rol administrador puede cancelar pedidos.';
        END IF;
        IF NEW.estado <> 'cancelado' THEN
            SET NEW.motivo_cancelacion = NULL;
        END IF;
        IF v_rol = 'cocinero' THEN
            IF NOT (
                (OLD.estado = 'pendiente' AND NEW.estado = 'preparando')
                OR (OLD.estado = 'preparando' AND NEW.estado = 'en_camino')
            ) THEN
                SIGNAL SQLSTATE '45000'
                    SET MESSAGE_TEXT = 'Transición no permitida para el rol cocinero.';
            END IF;
        END IF;
        IF v_rol = 'repartidor' THEN
            IF NOT (OLD.estado = 'en_camino' AND NEW.estado = 'entregado') THEN
                SIGNAL SQLSTATE '45000'
                    SET MESSAGE_TEXT = 'El repartidor solo puede confirmar pedidos en estado en_camino hacia entregado.';
            END IF;
        END IF;
        IF v_rol = 'cliente' THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'El rol cliente no tiene permisos para cambiar el estado de un pedido.';
        END IF;
    END IF;
END//

DROP TRIGGER IF EXISTS trg_pedidos_after_update//
CREATE TRIGGER trg_pedidos_after_update
AFTER UPDATE ON pedidos
FOR EACH ROW
BEGIN
    IF OLD.estado <> NEW.estado THEN
        INSERT INTO historial_estados_pedido (
            id_pedido, id_usuario_responsable, estado_anterior, estado_nuevo, observacion
        ) VALUES (
            NEW.id_pedido,
            NEW.id_usuario_ultimo_cambio,
            OLD.estado,
            NEW.estado,
            IF(NEW.estado = 'cancelado', NEW.motivo_cancelacion, NULL)
        );
    END IF;
END//

-- ============================================================================
-- PROCEDIMIENTOS ALMACENADOS Y TRANSACCIONES ACID
-- ============================================================================
DROP PROCEDURE IF EXISTS sp_registrar_cliente//
CREATE PROCEDURE sp_registrar_cliente(
    IN p_nombre VARCHAR(120),
    IN p_correo VARCHAR(120),
    IN p_telefono CHAR(10),
    IN p_password_hash VARCHAR(255),
    IN p_direccion VARCHAR(255),
    IN p_referencias VARCHAR(150),
    IN p_clave_cifrado VARCHAR(64),
    OUT p_id_usuario INT
)
BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    IF p_clave_cifrado IS NULL OR CHAR_LENGTH(p_clave_cifrado) < 8 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Se requiere una clave de cifrado AES válida para registrar al usuario.';
    END IF;

    START TRANSACTION;
        SET @app_user_id = NULL;
        INSERT INTO usuarios (nombre_completo, correo, telefono, password_hash, rol, estado)
        VALUES (
            TRIM(p_nombre),
            AES_ENCRYPT(LOWER(TRIM(p_correo)), p_clave_cifrado),
            AES_ENCRYPT(p_telefono, p_clave_cifrado),
            p_password_hash,
            'cliente',
            'activo'
        );

        SET p_id_usuario = LAST_INSERT_ID();

        IF p_direccion IS NOT NULL AND CHAR_LENGTH(TRIM(p_direccion)) >= 10 THEN
            INSERT INTO direcciones_entrega (id_usuario, direccion_completa, referencias, telefono_contacto)
            VALUES (
                p_id_usuario,
                AES_ENCRYPT(TRIM(p_direccion), p_clave_cifrado),
                IF(NULLIF(TRIM(p_referencias), '') IS NOT NULL, AES_ENCRYPT(TRIM(p_referencias), p_clave_cifrado), NULL),
                AES_ENCRYPT(p_telefono, p_clave_cifrado)
            );
        END IF;
    COMMIT;
END//

DROP PROCEDURE IF EXISTS sp_cambiar_estado_usuario//
CREATE PROCEDURE sp_cambiar_estado_usuario(
    IN p_id_admin INT,
    IN p_id_usuario_objetivo INT,
    IN p_nuevo_estado VARCHAR(20)
)
BEGIN
    DECLARE v_rol_admin VARCHAR(20);
    DECLARE v_estado_admin VARCHAR(20);

    SELECT rol, estado INTO v_rol_admin, v_estado_admin
    FROM usuarios WHERE id_usuario = p_id_admin;

    IF v_rol_admin <> 'administrador' OR v_estado_admin <> 'activo' THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Solo un administrador activo puede modificar el estado de usuarios.';
    END IF;

    IF p_nuevo_estado NOT IN ('activo', 'suspendido') THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Estado destino no permitido.';
    END IF;

    SET @app_user_id = p_id_admin;
    UPDATE usuarios
    SET estado = p_nuevo_estado
    WHERE id_usuario = p_id_usuario_objetivo;
END//

DROP PROCEDURE IF EXISTS sp_guardar_direccion_usuario//
CREATE PROCEDURE sp_guardar_direccion_usuario(
    IN p_id_usuario INT,
    IN p_direccion VARCHAR(255),
    IN p_referencias VARCHAR(150),
    IN p_telefono CHAR(10),
    IN p_clave_cifrado VARCHAR(64)
)
BEGIN
    IF p_direccion IS NULL OR CHAR_LENGTH(TRIM(p_direccion)) < 10 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'La dirección debe contener al menos 10 caracteres.';
    END IF;

    IF p_clave_cifrado IS NULL OR CHAR_LENGTH(p_clave_cifrado) < 8 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Se requiere una clave de cifrado AES válida.';
    END IF;

    INSERT INTO direcciones_entrega (id_usuario, direccion_completa, referencias, telefono_contacto)
    VALUES (
        p_id_usuario,
        AES_ENCRYPT(TRIM(p_direccion), p_clave_cifrado),
        IF(NULLIF(TRIM(p_referencias), '') IS NOT NULL, AES_ENCRYPT(TRIM(p_referencias), p_clave_cifrado), NULL),
        AES_ENCRYPT(p_telefono, p_clave_cifrado)
    )
    ON DUPLICATE KEY UPDATE
        direccion_completa = VALUES(direccion_completa),
        referencias = VALUES(referencias),
        telefono_contacto = VALUES(telefono_contacto),
        fecha_actualizacion = NOW();
END//

DROP PROCEDURE IF EXISTS sp_obtener_direccion_usuario//
CREATE PROCEDURE sp_obtener_direccion_usuario(
    IN p_id_usuario INT,
    IN p_clave_cifrado VARCHAR(64)
)
BEGIN
    SELECT
        id_direccion,
        id_usuario,
        CONVERT(AES_DECRYPT(direccion_completa, p_clave_cifrado) USING utf8mb4) AS direccion_completa,
        CONVERT(AES_DECRYPT(referencias, p_clave_cifrado) USING utf8mb4) AS referencias,
        CONVERT(AES_DECRYPT(telefono_contacto, p_clave_cifrado) USING utf8mb4) AS telefono_contacto,
        fecha_actualizacion
    FROM direcciones_entrega
    WHERE id_usuario = p_id_usuario;
END//

DROP PROCEDURE IF EXISTS sp_obtener_datos_repetir_pedido//
CREATE PROCEDURE sp_obtener_datos_repetir_pedido(
    IN p_id_usuario INT,
    IN p_id_pedido INT
)
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pedidos WHERE id_pedido = p_id_pedido AND id_usuario = p_id_usuario
    ) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'El pedido solicitado no pertenece al usuario autenticado.';
    END IF;

    -- Primer resultset: platillos del pedido histórico vs disponibilidad y precio actual
    SELECT
        dp.id_detalle,
        dp.id_platillo,
        dp.nombre_platillo_historico,
        pl.nombre AS nombre_actual,
        pl.precio AS precio_actual,
        pl.imagen_url,
        dp.cantidad,
        dp.notas_cocina,
        (pl.id_platillo IS NOT NULL AND pl.activo = TRUE AND pl.disponible = TRUE) AS platillo_disponible
    FROM detalle_pedidos dp
    LEFT JOIN platillos pl ON pl.id_platillo = dp.id_platillo
    WHERE dp.id_pedido = p_id_pedido;

    -- Segundo resultset: extras asociados a cada línea
    SELECT
        dpe.id_detalle,
        dpe.id_extra,
        dpe.nombre_extra_historico,
        ep.nombre AS nombre_extra_actual,
        ep.precio_adicional AS precio_extra_actual,
        (ep.id_extra IS NOT NULL AND ep.activo = TRUE AND ep.disponible = TRUE) AS extra_disponible
    FROM detalle_pedido_extras dpe
    INNER JOIN detalle_pedidos dp ON dp.id_detalle = dpe.id_detalle
    LEFT JOIN extras_platillo ep ON ep.id_extra = dpe.id_extra
    WHERE dp.id_pedido = p_id_pedido;
END//

DELIMITER ;

-- ============================================================================
-- 7. VISTAS SQL 
-- ============================================================================
-- Oculta password_hash de la tabla usuarios
CREATE OR REPLACE SQL SECURITY INVOKER VIEW vw_usuarios_admin AS
SELECT
    u.id_usuario,
    u.nombre_completo,
    u.correo,
    u.telefono,
    u.rol,
    u.estado,
    u.ultimo_acceso,
    u.fecha_registro,
    (d.id_direccion IS NOT NULL) AS tiene_direccion,
    COUNT(p.id_pedido) AS total_pedidos
FROM usuarios u
LEFT JOIN direcciones_entrega d ON d.id_usuario = u.id_usuario
LEFT JOIN pedidos p ON p.id_usuario = u.id_usuario
GROUP BY
    u.id_usuario, u.nombre_completo, u.correo, u.telefono,
    u.rol, u.estado, u.ultimo_acceso, u.fecha_registro, d.id_direccion;

CREATE OR REPLACE SQL SECURITY INVOKER VIEW vw_estado_tienda_hoy AS
SELECT
    h.id_horario,
    h.dia_semana,
    h.hora_apertura,
    h.hora_cierre,
    h.activo AS dia_activo,
    (h.activo = TRUE AND CURTIME() BETWEEN h.hora_apertura AND h.hora_cierre) AS abierto_ahora,
    c.tiempo_estimado_minutos,
    c.costo_envio_fijo
FROM horarios_atencion h
CROSS JOIN configuracion_sistema c
WHERE h.dia_semana = ELT(
    WEEKDAY(CURDATE()) + 1,
    'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'
);

CREATE OR REPLACE SQL SECURITY INVOKER VIEW vw_pedidos_monitoreo AS
SELECT
    p.id_pedido,
    p.folio,
    p.id_usuario,
    u.nombre_completo AS nombre_cliente,
    p.direccion_entrega_texto,
    p.referencias_entrega,
    p.telefono_contacto,
    p.notas_entrega,
    p.metodo_pago,
    p.subtotal,
    p.costo_envio,
    p.total,
    p.estado,
    p.motivo_cancelacion,
    p.fecha_creacion,
    p.fecha_entrega_estimada,
    TIMESTAMPDIFF(MINUTE, p.fecha_creacion, NOW()) AS minutos_transcurridos,
    CASE
        WHEN p.estado NOT IN ('entregado', 'cancelado')
             AND TIMESTAMPDIFF(MINUTE, p.fecha_creacion, NOW()) >= c.umbral_retraso_minutos
        THEN TRUE
        ELSE FALSE
    END AS esta_retrasado
FROM pedidos p
INNER JOIN usuarios u ON u.id_usuario = p.id_usuario
CROSS JOIN configuracion_sistema c;

-- Solo expone pedidos entregados
CREATE OR REPLACE SQL SECURITY INVOKER VIEW vw_ventas_entregadas AS
SELECT
    p.id_pedido,
    p.folio,
    p.id_usuario,
    u.nombre_completo AS nombre_cliente,
    p.metodo_pago,
    p.subtotal,
    p.costo_envio,
    p.total,
    p.fecha_creacion
FROM pedidos p
INNER JOIN usuarios u ON u.id_usuario = p.id_usuario
WHERE p.estado = 'entregado';

CREATE OR REPLACE SQL SECURITY INVOKER VIEW vw_ingresos_por_platillo AS
SELECT
    p.id_pedido,
    p.fecha_creacion,
    p.metodo_pago,
    dp.id_detalle,
    dp.id_platillo,
    dp.nombre_platillo_historico,
    dp.cantidad,
    dp.precio_unitario_historico,
    COALESCE(ex.total_extras_unitario, 0.00) AS extras_unitario_historico,
    dp.cantidad * (dp.precio_unitario_historico + COALESCE(ex.total_extras_unitario, 0.00)) AS ingreso_linea_con_extras
FROM pedidos p
INNER JOIN detalle_pedidos dp ON dp.id_pedido = p.id_pedido
LEFT JOIN (
    SELECT id_detalle, SUM(precio_adicional_historico) AS total_extras_unitario
    FROM detalle_pedido_extras
    GROUP BY id_detalle
) ex ON ex.id_detalle = dp.id_detalle
WHERE p.estado = 'entregado';

-- ============================================================================
-- 8. CARGA INICIAL DE CATÁLOGOS, USUARIOS SEMILLA Y PARÁMETROS FIJOS
-- ============================================================================
INSERT INTO configuracion_sistema (id_config, tiempo_estimado_minutos, umbral_retraso_minutos, costo_envio_fijo)
VALUES (1, 67, 30, 35.00);

INSERT INTO secuencia_folios (id_seq, ultimo_numero)
VALUES (1, 0);

-- Contraseña de prueba para todas las cuentas semilla activas: Admin1234!
-- Hash generado con PHP password_hash('Admin1234!', PASSWORD_BCRYPT)
SET @hash_demo = '$2y$10$bgSsoaENOkyUgjLbJXPuAOQV8PSvn6m7639xlY7T/Gj7BGGaPZxIi';
SET @clave_aes_demo = 'CJR_AES_2026_ClaveSecreta!';

INSERT INTO usuarios (id_usuario, nombre_completo, correo, telefono, password_hash, rol, estado, ultimo_acceso) VALUES
    (1, 'Ana Martínez', AES_ENCRYPT('admin@carlosjr.com', @clave_aes_demo), AES_ENCRYPT('6121000001', @clave_aes_demo), @hash_demo, 'administrador', 'activo', NOW()),
    (2, 'Carlos Ruiz', AES_ENCRYPT('cocina@carlosjr.com', @clave_aes_demo), AES_ENCRYPT('6121000002', @clave_aes_demo), @hash_demo, 'cocinero', 'activo', NOW()),
    (3, 'Lucía Fernández', AES_ENCRYPT('reparto@carlosjr.com', @clave_aes_demo), AES_ENCRYPT('6121000003', @clave_aes_demo), @hash_demo, 'repartidor', 'activo', NOW()),
    (4, 'Dereck Cliente Demo', AES_ENCRYPT('cliente@carlosjr.com', @clave_aes_demo), AES_ENCRYPT('6121000004', @clave_aes_demo), @hash_demo, 'cliente', 'activo', NOW());

INSERT INTO direcciones_entrega (id_usuario, direccion_completa, referencias, telefono_contacto) VALUES
    (
        4,
        AES_ENCRYPT('Blvd. Forjadores 1240, Col. Bellavista, La Paz, BCS', @clave_aes_demo),
        AES_ENCRYPT('Casa color crema con portón negro frente al parque', @clave_aes_demo),
        AES_ENCRYPT('6121000004', @clave_aes_demo)
    );

INSERT INTO categorias (nombre, orden_visualizacion) VALUES
    ('Hamburguesas', 1),
    ('Combos', 2),
    ('Snacks / Acompañamientos', 3),
    ('Bebidas', 4);

INSERT INTO platillos (
    id_platillo, id_categoria, nombre, descripcion, precio, imagen_url, es_promocion, es_favorito, orden_visualizacion
) VALUES
    (1, 1, 'Paceña', 'Carne a la parrilla, queso, aguacate y salsa de la casa.', 99.00, '../assets/images/menu/clasico-con-papas-2.jpg', FALSE, TRUE, 1),
    (2, 1, 'Psicologa', 'Doble carne, tocino crujiente, queso y salsa BBQ.', 115.00, '../assets/images/menu/clasico-con-papas-2.jpg', TRUE, FALSE, 2),
    (3, 1, 'Doblecarne', 'Dos carnes, queso amarillo, cebolla y aderezo especial.', 129.00, '../assets/images/menu/clasica-con-papas.jpg', FALSE, TRUE, 3),
    (4, 2, 'Combo clasico', 'Hamburguesa clásica, papas doradas y bebida.', 159.00, '../assets/images/menu/clasica-con-papas.jpg', TRUE, FALSE, 4),
    (5, 2, 'Combo Familiar', 'Cuatro hamburguesas, cuatro papas y cuatro bebidas.', 399.00, '../assets/images/menu/combo-familiar.png', FALSE, FALSE, 5),
    (6, 2, 'Combo Pareja', 'Dos hamburguesas, papas grandes y dos bebidas.', 219.00, '../assets/images/menu/combo-familiar.png', FALSE, FALSE, 6),
    (7, 3, 'Papas con Queso', 'Papas crujientes con queso fundido y un toque de especias.', 57.00, '../assets/images/menu/papas-480w.webp', FALSE, FALSE, 7),
    (8, 3, 'Aros de Cebolla', 'Aros dorados y crujientes, recién preparados.', 49.00, '../assets/images/menu/papas-480w.webp', FALSE, FALSE, 8),
    (9, 3, 'Boneless de la Casa', 'Pollo empanizado bañado en salsa BBQ o búfalo.', 79.00, '../assets/images/menu/papas-480w.webp', FALSE, FALSE, 9),
    (10, 4, 'Limonada Fresca', 'Limonada preparada al momento, servida bien fría.', 32.00, '../assets/images/menu/limonada_fresca.jpg', FALSE, FALSE, 10),
    (11, 4, 'Agua de Jamaica', 'Agua fresca de jamaica, ligeramente endulzada.', 28.00, '../assets/images/menu/bebida_jamaica.jpg', FALSE, FALSE, 11),
    (12, 4, 'Carlos Milkshake', 'Malteada cremosa con sabor a elegir, servida bien fría.', 55.00, '../assets/images/menu/bebida.webp', FALSE, FALSE, 12);

INSERT INTO horarios_atencion (dia_semana, hora_apertura, hora_cierre, activo) VALUES
    ('lunes',     '12:00:00', '22:00:00', TRUE),
    ('martes',    '12:00:00', '22:00:00', TRUE),
    ('miercoles', '12:00:00', '22:00:00', TRUE),
    ('jueves',    '12:00:00', '22:00:00', TRUE),
    ('viernes',   '12:00:00', '23:00:00', TRUE),
    ('sabado',    '12:00:00', '23:00:00', TRUE),
    ('domingo',   '12:00:00', '21:00:00', TRUE);

-- ============================================================================
-- 9. CONTROL DE ACCESO
-- ============================================================================
DROP USER IF EXISTS 'carlosjr_app'@'localhost';
CREATE USER 'carlosjr_app'@'localhost' IDENTIFIED BY 'CJR_App_2026#Secure';

-- Permisos sobre tablas
GRANT SELECT, INSERT, UPDATE         ON carlosjr_db.usuarios                 TO 'carlosjr_app'@'localhost';
GRANT SELECT, INSERT, UPDATE, DELETE ON carlosjr_db.direcciones_entrega      TO 'carlosjr_app'@'localhost';
GRANT SELECT                         ON carlosjr_db.bitacora_usuarios        TO 'carlosjr_app'@'localhost';
GRANT SELECT, INSERT, UPDATE         ON carlosjr_db.categorias               TO 'carlosjr_app'@'localhost';
GRANT SELECT, INSERT, UPDATE         ON carlosjr_db.platillos                TO 'carlosjr_app'@'localhost';
GRANT SELECT, INSERT, UPDATE         ON carlosjr_db.extras_platillo          TO 'carlosjr_app'@'localhost';
GRANT SELECT, UPDATE                 ON carlosjr_db.configuracion_sistema    TO 'carlosjr_app'@'localhost';
GRANT SELECT, UPDATE                 ON carlosjr_db.secuencia_folios         TO 'carlosjr_app'@'localhost';
GRANT SELECT, UPDATE                 ON carlosjr_db.horarios_atencion        TO 'carlosjr_app'@'localhost';
GRANT SELECT, INSERT, UPDATE         ON carlosjr_db.pedidos                  TO 'carlosjr_app'@'localhost';
GRANT SELECT, INSERT                 ON carlosjr_db.detalle_pedidos          TO 'carlosjr_app'@'localhost';
GRANT SELECT, INSERT                 ON carlosjr_db.detalle_pedido_extras    TO 'carlosjr_app'@'localhost';
GRANT SELECT                         ON carlosjr_db.historial_estados_pedido TO 'carlosjr_app'@'localhost';

-- Permisos de lectura sobre vistas
GRANT SELECT ON carlosjr_db.vw_usuarios_admin        TO 'carlosjr_app'@'localhost';
GRANT SELECT ON carlosjr_db.vw_estado_tienda_hoy     TO 'carlosjr_app'@'localhost';
GRANT SELECT ON carlosjr_db.vw_pedidos_monitoreo     TO 'carlosjr_app'@'localhost';
GRANT SELECT ON carlosjr_db.vw_ventas_entregadas     TO 'carlosjr_app'@'localhost';
GRANT SELECT ON carlosjr_db.vw_ingresos_por_platillo TO 'carlosjr_app'@'localhost';

-- Permisos de ejecución sobre procedimientos almacenados
GRANT EXECUTE ON PROCEDURE carlosjr_db.sp_registrar_cliente            TO 'carlosjr_app'@'localhost';
GRANT EXECUTE ON PROCEDURE carlosjr_db.sp_cambiar_estado_usuario       TO 'carlosjr_app'@'localhost';
GRANT EXECUTE ON PROCEDURE carlosjr_db.sp_guardar_direccion_usuario    TO 'carlosjr_app'@'localhost';
GRANT EXECUTE ON PROCEDURE carlosjr_db.sp_obtener_direccion_usuario    TO 'carlosjr_app'@'localhost';
GRANT EXECUTE ON PROCEDURE carlosjr_db.sp_obtener_datos_repetir_pedido TO 'carlosjr_app'@'localhost';

FLUSH PRIVILEGES;
