# Carlos JR — Documento Técnico

Sistema web de pedidos a domicilio y administración operativa para el restaurante de comida rápida **Carlos JR**, integrando lógica de negocio web con mecanismos de integridad, seguridad, automatización, transacciones ACID y control de acceso de mínimo privilegio en MySQL/MariaDB.

---

## 1. Integrantes del Equipo

- Integrantes "Miguel Angel Bautista Ortega, Dereck Hernández Sandoval, Carlos Alberto Camargo Montoya"

---

## 2. Descripción del Problema y Alcance del Sistema

### 2.1 Descripción del problema

Los restaurantes de comida rápida que gestionan pedidos por teléfono o mensajería enfrentan errores frecuentes de captura, pérdida de historial de precios, falta de trazabilidad entre cocina y reparto, ausencia de reportes consolidados de ventas y riesgos de exposición de datos personales (contraseñas sin protección o direcciones en texto plano).

### 2.2 Alcance del sistema

**Carlos JR** resuelve esta problemática mediante una aplicación web con cuatro roles operativos y control de integridad directo en la base de datos:

- **Cliente:** Registro y autenticación segura, consulta de catálogo de menú y horarios en vivo, carrito de compras, checkout idempotente con selección de extras, gestión de dirección de entrega cifrada, seguimiento de estado del pedido y repetición de pedidos anteriores.
- **Cocinero:** Tablero de cocina en tiempo real para avanzar pedidos de `pendiente` → `preparando` → `en_camino`, con alertas visuales de retraso.
- **Repartidor:** Panel de entregas para consultar pedidos `en_camino` y confirmar su entrega (`en_camino` → `entregado`).
- **Administrador:** Gestión de menú (categorías, platillos, extras y disponibilidad), control de horarios, supervisión y cancelación justificada de pedidos, gestión de personal (creación, cambio de rol y suspensión con bitácora) y reportes/resúmenes de ventas.

## 3. Estructura del Repositorio

- `CarlosJR_DB.sql`: Script completo de creación de BD, tablas, triggers, procedimientos, vistas, datos semilla y usuario de mínimo privilegio.
- `.env.example`: Plantilla de variables de entorno para conexión y claves criptográficas.
- `api/`: Backend REST en PHP (`db.php`, `helpers.php`, endpoints y `api/models/`).
- `public/`: Frontend del sitio web (`index.html`, `pages/`, `css/`, `js/`, `assets/`, `components/`).
