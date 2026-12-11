# Demo para la Feria de Proyectos

Datos de ejemplo para presentar los sistemas de **Asistencia** e **Inventario** con información realista: personal, marcaciones de las últimas semanas, catálogo de almacén, entregas a áreas y alertas de stock bajo.

Todos los nombres, DNI y códigos son **ficticios**. Los datos de demo se identifican con el prefijo `demo-feria-` (y, en Inventario, con códigos de barras que empiezan por `2090`). Por eso pueden volver a cargarse o borrarse sin tocar datos reales.

## Qué se carga

| Sistema | Datos |
| :--- | :--- |
| Asistencia | 24 trabajadores (Nombrado, CAS, Contratado, Tercero) en 2 sedes, 3 terminales. Unas 650 marcaciones de entrada y salida en los últimos 20 días, sin domingos y con poco personal los sábados. Incluye tardanzas, faltas, salidas registradas a mano (`nuevo`) y tardanzas justificadas (`editado`), que se ven en los reportes de auditoría, además de un historial de sincronización con un corte de conexión y su recuperación. |
| Inventario | 25 artículos en 5 categorías, 8 áreas y unos 150 movimientos en 30 días: inventario inicial, compras de reposición y entregas a áreas. El stock de cada artículo coincide con sus movimientos y varios quedan bajo el mínimo, con su alerta activa. |

Las fechas se calculan **respecto al día en que se ejecuta el script** (hora de Lima). Las marcaciones de "hoy" solo se generan hasta la hora actual. Por eso conviene cargar la demo **la mañana de la exposición**, después de las 8:30, para que el panel muestre el ingreso del día.

## Windows sin Docker (MySQL nativo)

Para instalar desde cero en una PC con Windows (bases, `.env`, dependencias, APIs y clientes), sigue [levantar-demo-windows.md](levantar-demo-windows.md). Este apartado resume solo la carga de datos.

### Requisitos

- Node.js 22.12 o superior (`node -v`) y pnpm (`npm install -g pnpm`).
- MySQL 8 instalado como servicio (por ejemplo `MySQL80`) y las bases `infounsa_asistencia` e `infounsa_inventario` creadas con su usuario (README, sección 3.2).
- El archivo `.env` de cada API: `apps\asistencia\api\.env` y `apps\inventario\api\.env` (README, sección 3.4, o `copy .env.example .env` dentro de cada carpeta).

### Primera vez (bases vacías)

Desde la raíz del repositorio, en PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\demo\cargar-demo-feria.ps1 -CrearEsquema
```

El script:

1. instala las dependencias si falta `node_modules`;
2. comprueba la conexión a MySQL con los datos del `.env` de cada API;
3. con `-CrearEsquema`, crea las tablas si la base está vacía (Asistencia con `prisma db push` e Inventario con `apps\inventario\database\init`);
4. carga la demo de cada sistema y muestra un resumen: DNI de prueba, códigos de barras y artículos en alerta.

También puedes hacer doble clic en `scripts\demo\cargar-demo-feria.cmd`, que ejecuta lo mismo sin `-CrearEsquema`.

### Volver a cargar (por ejemplo, el día de la feria)

```powershell
powershell -ExecutionPolicy Bypass -File scripts\demo\cargar-demo-feria.ps1
```

Borra la demo anterior y la vuelve a generar con las fechas del día. Los usuarios, marcaciones o artículos reales no se tocan.

### Iniciar el sistema

```powershell
powershell -ExecutionPolicy Bypass -File scripts\iniciar-servidores.ps1 -SinDocker
```

Después abre los clientes de escritorio (instalados o con `npm run electron:dev` en `apps\asistencia\desktop` y `apps\inventario\desktop`) e inicia sesión:

| Sistema | Usuario | Contraseña |
| :--- | :--- | :--- |
| Asistencia | `admin` (administrador) / `operador_ast` (operador) | `admin123` |
| Inventario | `admin` (administrador) / `almacenero` (operador) | `admin123` |

Si definiste `SEED_ADMIN_PASSWORD` en el `.env`, se usa esa contraseña. Las cuentas que ya existían conservan su contraseña.

Los clientes descargan los datos al sincronizar. Si el kiosco de Asistencia ya tenía marcaciones de una demo cargada otro día, ve a **Configuración > Restablecer Datos Locales / Limpiar Cola** y sincroniza de nuevo. El cliente de Inventario reemplaza su copia local en cada sincronización.

### Borrar la demo

```powershell
powershell -ExecutionPolicy Bypass -File scripts\demo\cargar-demo-feria.ps1 -Limpiar
```

Con `-Solo asistencia` o `-Solo inventario` se trabaja con un solo sistema.

## Guion sugerido para la exposición

1. **Kiosco de Asistencia:** marca con `90000103` o `90000303`. La demo los deja sin marcas de hoy, así que el kiosco registra su ENTRADA. Con cualquier otro DNI se registra la SALIDA, porque ya entraron. Para mostrar el modo sin conexión, apaga la API con `simular caida asistencia` (ver abajo), marca y vuelve a encenderla con `simular reconectar asistencia`. Desconectar la red no sirve si todo corre en `localhost`.
2. **Reportes de Asistencia:** genera el reporte del rango de las últimas dos semanas en PDF o Excel. Se ven las tardanzas, las faltas y las marcaciones corregidas por el administrador (`editado` / `nuevo`).
3. **Inventario:** escanea o escribe un código de barras de la demo (`2090000000016` laptop, `2090000000085` papel bond) y registra una salida a un área.
4. **Alertas de stock:** muestra los artículos bajo el mínimo. El script lista cuáles quedaron en alerta. Registra una entrada para que una alerta se resuelva en vivo.
5. **Reportes de Inventario:** filtra los movimientos por fecha o área y expórtalos.

Los códigos de barras de la demo son EAN-13 válidos: puedes imprimirlos con cualquier generador de etiquetas para escanearlos con el lector.

## Simulaciones para la exposición

`scripts/demo/simular-demo.mjs` (en Windows también `scripts\demo\simular.cmd`) muestra en vivo lo que no se ve en la interfaz. Solo necesita Node y las APIs compiladas.

| Comando | Qué hace |
| :--- | :--- |
| `simular estado` | Chequeo previo: APIs encendidas, DNI reservados sin marcas hoy, alertas y stock de la laptop. |
| `simular caida asistencia` / `simular reconectar asistencia` | Apaga y vuelve a encender la API (también `inventario` o `ambas`). El cliente pasa a modo sin conexión y luego vacía su cola. |
| `simular reenvio` | Envía a la API el lote de 3 marcas de un segundo kiosco y lo reenvía: la segunda vez inserta 0 y omite 3. |
| `simular concurrencia [codigo]` | Dos equipos piden a la vez una salida que juntos superan el stock: una se acepta, la otra se rechaza y el stock no queda negativo. |
| `simular reenvio-inventario [codigo]` | La misma compra enviada dos veces suma al stock una sola vez. |

Lo que crean estas simulaciones son datos de demo (`demo-feria-` o artículos `2090`), y se borra al volver a cargar la demo. Después de ensayar, vuelve a cargar la demo y restablece los datos locales del kiosco, porque el ensayo usa los DNI reservados y el stock de la laptop. La contraseña se toma de `DEMO_PASSWORD`, de `SEED_ADMIN_PASSWORD` o es `admin123`.

## Linux / Docker

Con las bases levantadas (`docker compose up -d asistencia-db inventario-db`) o con MySQL nativo, ejecuta en cada API:

```bash
cd apps/asistencia/api && npm run db:seed:demo   # o db:seed:demo:limpiar para borrar
cd apps/inventario/api && npm run db:seed:demo
```

Cada comando usa `DATABASE_URL` del `.env` de la API o del entorno.

## Problemas frecuentes

| Problema | Solución |
| :--- | :--- |
| `No se pudo conectar a MySQL` | Comprueba que el servicio MySQL esté iniciado (`services.msc` > `MySQL80`) y que usuario, contraseña, puerto y base del `.env` sean correctos. |
| `La base ... no tiene las tablas del sistema` | Ejecuta el script con `-CrearEsquema`. |
| `pool failed to retrieve a connection from pool` justo después de reiniciar MySQL | MySQL 8 exige una primera autenticación completa después de cada reinicio. El script ya la hace antes de cargar la demo. Si ocurre al iniciar las APIs, conéctate una vez con `mysql -u infounsa -p` y vuelve a iniciarlas. |
| El script dice que la ejecución de scripts está deshabilitada | Usa siempre `powershell -ExecutionPolicy Bypass -File ...` o el archivo `.cmd`. |
| El kiosco muestra marcaciones viejas o duplicadas | Restablece los datos locales del cliente (ver arriba) y sincroniza. |
