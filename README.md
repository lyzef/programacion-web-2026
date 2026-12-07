# Carlos JR — Proyecto Final

Aplicación web escolar desarrollada a partir de las necesidades de un restaurante ficticio de comida rápida con servicio a domicilio (**Carlos JR**). Integra una tienda web y paneles internos (cocina, reparto y administración) conectados a una base de datos en MySQL/MariaDB.

**Integrantes del equipo:**

- Miguel Angel Bautista Ortega
- Carlos Alberto Camargo Montoya
- Dereck Hernández Sandoval

---

## 1. Descripción del Problema y Alcance del Sistema

### 1.1 Descripción del problema

Los restaurantes de comida rápida que gestionan pedidos a domicilio mediante llamadas telefónicas o aplicaciones de mensajería enfrentan deficiencias operativas y de seguridad recurrentes. Entre los problemas más críticos se encuentran los errores de captura manual en productos y extras, la pérdida de integridad cuando los precios del menú cambian con el tiempo, la ausencia de trazabilidad entre las áreas de cocina y reparto, la carencia de reportes contables confiables que permitan obtener información importante y filtrada así como la exposición de información personal sensible dentro de la organización.

Para atender esta problemática, desarrollamos **Carlos JR**, un sitio web ficticio que integra una aplicación web completa con una base de datos relacional diseñada según las reglas de negocio, la validación de estados, la auditoría de cambios, el cifrado de datos personales y las transacciones seguras.

### 1.2 Alcance del sistema y roles operativos

El sistema cubre el ciclo completo de un pedido a domicilio, desde la exploración del menú hasta la entrega confirmada y la analítica administrativa, operando mediante cuatro roles diferenciados y validados tanto en el backend como por disparadores en MySQL:

- **Cliente:** Registro y autenticación segura, consulta de catálogo y estado en vivo de la tienda (abierto/cerrado), gestión de carrito y checkout idempotente con extras, administración de dirección de entrega cifrada, seguimiento en tiempo real de su pedido y repetición de pedidos históricos verificando disponibilidad y precios actuales.
- **Cocinero:** Tablero operativo de cocina en tiempo real que muestra pedidos activos, notas de cocina, extras seleccionados y alertas automáticas de retraso, permitiendo únicamente transiciones válidas (`pendiente` → `preparando` → `en_camino`).
- **Repartidor:** Panel de entregas con datos de dirección, referencias, teléfono de contacto descifrado bajo demanda y método de pago, habilitado exclusivamente para confirmar entregas efectivas (`en_camino` → `entregado`).
- **Administrador:** Administración de categorías, platillos, extras y horarios de atención; supervisión y cancelación justificada de pedidos, alta, cambio de rol y suspensión/reactivación de personal con bitácora y tableros de resumen y reporte de ventas.

---

## 2. Diagrama Entidad-Relación (DER)

La base de datos `carlosjr_db` (en `CarlosJR_DB.sql`) cuenta con **13 tablas** organizadas en cuatro áreas:

- **Usuarios y auditoría:** `usuarios`, `direcciones_entrega`, `bitacora_usuarios`.
- **Catálogo del menú:** `categorias`, `platillos`, `extras_platillo`.
- **Pedidos y seguimiento:** `pedidos`, `detalle_pedidos`, `detalle_pedido_extras`, `historial_estados_pedido`.
- **Configuración operativa:** `configuracion_sistema`, `secuencia_folios`, `horarios_atencion`.

![Diagrama Entidad-Relación de carlosjr_db](docs/der_carlosjr.png)

---

## 3. Seguridad y Control de Acceso

- **Contraseñas seguras:** Ninguna contraseña se guarda en texto plano; todas se protegen con `bcrypt` antes de guardarse y se validan al iniciar sesión.
- **Datos personales cifrados:** El correo, teléfono, dirección y referencias de entrega se almacenan cifrados mediante AES usando la clave configurada en `.env`.
- **Protección en consultas y sesiones:** El backend usa consultas preparadas con PDO para evitar inyección SQL y valida cada petición mediante tokens de sesión (JWT) según el rol y estado de la cuenta.
- **Usuario de mínimo privilegio:** La base de datos se crea con un usuario administrador, pero la página web se conecta únicamente con `'carlosjr_app'@'localhost'`, el cual solo tiene permisos para leer, insertar, actualizar y ejecutar procedimientos necesarios. No tiene permisos para crear, modificar ni eliminar tablas (`CREATE`, `ALTER`, `DROP`, `GRANT`, etc.).

## 4. Programación en el Servidor de Base de Datos

Para mantener el orden y las reglas del negocio directamente desde MySQL, se implementaron vistas, procedimientos almacenados, disparadores y transacciones:

### 4.1 Vistas (5)

- `vw_usuarios_admin`: Muestra la lista de usuarios, si tienen dirección guardada y cuántos pedidos han realizado, ocultando sus contraseñas.
- `vw_estado_tienda_hoy`: Revisa el horario del día actual para indicar si el restaurante se encuentra abierto o cerrado en ese momento.
- `vw_pedidos_monitoreo`: Calcula el tiempo transcurrido de cada pedido activo y marca automáticamente si presenta retraso en cocina.
- `vw_ventas_entregadas`: Filtra únicamente los pedidos que ya fueron entregados para calcular las ventas reales del negocio.
- `vw_ingresos_por_platillo`: Suma los platillos y extras de los pedidos entregados para generar reportes y obtener el Top 5 más vendidos.

### 4.2 Procedimientos almacenados (5)

- `sp_registrar_cliente`: Registra a un cliente nuevo junto con su dirección inicial en una sola operación.
- `sp_cambiar_estado_usuario`: Permite que un administrador active o suspenda una cuenta dejando registro de quién realizó el cambio.
- `sp_guardar_direccion_usuario`: Guarda o actualiza la dirección del cliente protegiendo sus datos con cifrado.
- `sp_obtener_direccion_usuario`: Recupera y descifra la dirección del cliente para mostrarla en su perfil o en el checkout.
- `sp_obtener_datos_repetir_pedido`: Consulta un pedido anterior del cliente y verifica qué platillos y extras siguen disponibles con su precio actual para volver a agregarlos al carrito.

### 4.3 Disparadores / Triggers (9)

- **Control y bitácora de usuarios:** Impiden suspender o quitar el rol al último administrador activo (`trg_usuarios_before_update`) y guardan automáticamente en la bitácora cada registro, cambio de rol o suspensión (`trg_usuarios_after_insert`, `trg_usuarios_after_update`).
- **Validación al crear pedidos:** Verifican que solo un cliente activo pueda pedir, generan el folio consecutivo, calculan el total y la hora estimada de entrega (`trg_pedidos_before_insert`), revisan que los platillos y extras existan y estén disponibles (`trg_detalle_pedidos_before_insert`, `trg_detalle_extras_before_insert`) y crean el primer registro del seguimiento (`trg_pedidos_after_insert`).
- **Avance de estados e historial:** Aseguran que cada pedido avance paso a paso según el rol correspondiente (`trg_pedidos_before_update`) y guardan automáticamente cada cambio o motivo de cancelación en el historial (`trg_pedidos_after_update`).

### 4.4 Transacciones

- **Al confirmar un pedido:** El guardado de la dirección, el pedido, sus platillos, sus extras y el historial inicial se realizan como una sola operación; si ocurre cualquier error, se deshace todo automáticamente para evitar pedidos incompletos o duplicados.
- **Al registrar clientes o actualizar horarios:** Si algo falla durante el guardado, los cambios se revierten por completo para mantener los datos consistentes.

---

## 5. Estructura del Repositorio e Instalación Local

programacion-web-2026/
├── CarlosJR_DB.sql # Script completo de la base de datos y usuario limitado
├── .env.example # Plantilla de variables de entorno
├── README.md # Documentación del proyecto
├── docs/
│ └── der_carlosjr.png # Diagrama Entidad-Relación
├── api/ # Backend en PHP (conexión, endpoints y modelos)
└── public/ # Frontend (páginas HTML, estilos CSS, JS e imágenes)

```

### Cómo ejecutarlo en XAMPP

1. Iniciar **Apache** y **MySQL** en XAMPP.
2. Importar `CarlosJR_DB.sql` con un usuario administrador (por ejemplo, `root`).
3. Copiar `.env.example` a `.env` y configurar `DB_USER=carlosjr_app`, su contraseña, `AES_KEY` y `JWT_SECRET`.
4. Abrir `http://localhost/programacion-web-2026/public/` en el navegador.

**Cuentas de prueba** (contraseña: `Admin1234!`): `admin@carlosjr.com` · `cocina@carlosjr.com` · `reparto@carlosjr.com` · `cliente@carlosjr.com`
```
