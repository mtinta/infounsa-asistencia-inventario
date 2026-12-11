# Levantar la demo de la Feria de Proyectos en Windows (sin Docker)

Pasos para dejar funcionando, en una PC con Windows, los sistemas de **Asistencia** e **Inventario** con los datos de demo: MySQL nativo, las dos APIs con Node.js y los dos clientes de escritorio.

Está escrito para que lo siga Claude Code en esa PC, aunque también sirve para hacerlo a mano. Cada paso tiene un comando y una forma de comprobar que salió bien. Todos los comandos son de **PowerShell** y se ejecutan desde la raíz del repositorio, salvo que se indique otra cosa.

La descripción de los datos de demo y el guion de la exposición están en [demo-feria-proyectos.md](demo-feria-proyectos.md).

## Reglas al seguir esta guía

- **Pide al usuario** la contraseña de `root` de MySQL. No la adivines ni la guardes en archivos del repositorio.
- No cambies la contraseña del usuario `infounsa` de MySQL si ya existe: otras instalaciones pueden depender de ella. Si existe y no tienes su contraseña, pregunta.
- Los `.env` no se suben a git (ya están en `.gitignore`). No los agregues a ningún commit.
- Crea los `.env` con `Set-Content -Encoding ascii`. El Explorador de Windows no puede crear archivos que empiezan con punto.
- Si un paso falla, revisa la tabla de [problemas frecuentes](#problemas-frecuentes) antes de improvisar.

## 1. Requisitos

```powershell
node -v                     # v22.12 o superior (o v24). Si es menor, pide al usuario instalar Node 22 LTS.
pnpm -v                     # si no existe: npm install -g pnpm
git --version
Get-Service MySQL*          # debe aparecer un servicio (normalmente MySQL80) en estado Running
```

Si el servicio de MySQL está detenido: `Start-Service MySQL80`. Si es necesario, en una consola como administrador.

Ubica el cliente `mysql.exe`. Normalmente no está en el `PATH`:

```powershell
$mysql = (Get-ChildItem "C:\Program Files\MySQL\MySQL Server *\bin\mysql.exe" | Select-Object -Last 1).FullName
$mysql
```

Si MySQL no está instalado, detente y pide al usuario que lo instale (MySQL 8.x, instalador MSI, como servicio `MySQL80`).

## 2. Código en la rama de la demo

Si el repositorio aún no está en la PC:

```powershell
git clone https://github.com/mtinta/infounsa-asistencia-inventario.git C:\Plataforma\infounsa-asistencia-inventario
cd C:\Plataforma\infounsa-asistencia-inventario
```

Si ya está, entra en su carpeta. En los dos casos:

```powershell
git fetch origin
git checkout demo-feria-proyectos
git pull
```

Si el remoto de GitHub tiene otro nombre (`git remote -v`), usa ese nombre en lugar de `origin`.

Comprueba que existe `scripts\demo\cargar-demo-feria.ps1`.

## 3. Bases de datos y usuario de MySQL

Si las bases `infounsa_asistencia` e `infounsa_inventario` y el usuario `infounsa` ya existen, y los `.env` del paso 4 ya funcionan, salta este paso.

Genera una contraseña para el usuario `infounsa` y crea las bases. Pide antes la contraseña de `root`:

```powershell
$dbPass = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
@"
CREATE DATABASE IF NOT EXISTS infounsa_asistencia CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS infounsa_inventario CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'infounsa'@'localhost' IDENTIFIED BY '$dbPass';
GRANT ALL PRIVILEGES ON infounsa_asistencia.* TO 'infounsa'@'localhost';
GRANT ALL PRIVILEGES ON infounsa_inventario.* TO 'infounsa'@'localhost';
FLUSH PRIVILEGES;
"@ | & $mysql -u root -p
```

`mysql` pide la contraseña de `root` en la consola. Si el usuario `infounsa` ya existía, `CREATE USER IF NOT EXISTS` no cambia su contraseña. En ese caso, `$dbPass` **no** es su contraseña: pide la correcta al usuario.

Comprobación:

```powershell
& $mysql -u infounsa -p -e "SHOW DATABASES LIKE 'infounsa_%';"   # deben salir las dos bases
```

## 4. Archivos `.env` de cada API

Si `apps\asistencia\api\.env` y `apps\inventario\api\.env` ya existen con valores reales (sin `CAMBIAR`), no los toques.

Si no existen, créalos. `$dbPass` es la contraseña del usuario `infounsa`:

```powershell
function New-Secret { [Convert]::ToBase64String((1..48 | ForEach-Object { [byte](Get-Random -Max 256) })) }

@"
PORT=43000
NODE_ENV=development
DATABASE_URL=mysql://infounsa:$dbPass@localhost:3306/infounsa_asistencia
JWT_SECRET=$(New-Secret)
ASISTENCIA_ALLOWED_ORIGINS=http://localhost:43000,http://127.0.0.1:43000,http://localhost:5174
"@ | Set-Content apps\asistencia\api\.env -Encoding ascii

@"
PORT=43001
NODE_ENV=development
DATABASE_URL=mysql://infounsa:$dbPass@localhost:3306/infounsa_inventario
JWT_SECRET_INVENTARIO=$(New-Secret)
INVENTARIO_ALLOWED_ORIGINS=http://localhost:43001,http://127.0.0.1:43001,http://localhost:5173
"@ | Set-Content apps\inventario\api\.env -Encoding ascii
```

Si la contraseña tiene caracteres especiales (`@`, `:`, `/`, `#`, `%`), codifícalos en la URL con `[uri]::EscapeDataString($dbPass)`.

`NODE_ENV` debe ser `development`. Con `production`, el seed de demo se niega a correr y la API exige MySQL con SSL.

## 5. Dependencias

```powershell
pnpm install
```

Debe terminar con `Generated Prisma Client` para las dos APIs. Si muestra `ERR_PNPM_IGNORED_BUILDS`, ejecuta `pnpm approve-builds --all` y repite `pnpm install`.

## 6. Esquema y datos de demo

```powershell
powershell -ExecutionPolicy Bypass -File scripts\demo\cargar-demo-feria.ps1 -CrearEsquema
```

El script comprueba la conexión, crea las tablas si faltan y carga la demo. El resultado esperado termina así:

```
Demo de Asistencia lista: 24 trabajadores, ~650 marcaciones (N de hoy, AAAA-MM-DD).
Demo de Inventario lista: 25 articulos, ~150 movimientos en 30 dias.
Articulos bajo el stock minimo (alertas): ...
Listo: datos de demo cargados.
```

Los números exactos cambian según el día. `0 de hoy` es normal si se ejecuta antes de las 7:00. Para que el panel muestre el ingreso del día, vuelve a cargar la demo después de las 8:30 con el mismo comando, sin `-CrearEsquema`.

## 7. Iniciar las APIs

```powershell
powershell -ExecutionPolicy Bypass -File scripts\iniciar-servidores.ps1 -SinDocker
```

La primera vez compila las APIs. Después comprueba que responden:

```powershell
Invoke-RestMethod http://localhost:43000/health   # status ok, database connected
Invoke-RestMethod http://localhost:43001/health
```

Comprueba que la API sirve los datos de demo:

```powershell
$t = (Invoke-RestMethod -Method Post http://localhost:43000/auth/login -ContentType 'application/json' -Body '{"username":"admin","password":"admin123"}').access_token
(Invoke-RestMethod http://localhost:43000/attendance/synced-marks -Headers @{ Authorization = "Bearer $t" }).Count   # ~650
```

Los logs están en `.run\logs\`. Si la API se cierra, revisa `.run\logs\*.err.log`.

## 8. Abrir los clientes de escritorio

Si el usuario tiene los instaladores (`InfoUNSA-Asistencia`, `InfoUNSA-Inventario`), basta con abrirlos. Si no, ejecútalos desde el código, cada uno en su propia terminal, porque se quedan en ejecución:

```powershell
cd apps\asistencia\desktop; npm run electron:dev    # kiosco y panel de administracion (Vite en :5174)
cd apps\inventario\desktop; npm run electron:dev    # cliente de almacen (Vite en :5173)
```

Ambos usan `localhost` como servidor (`desktop-config.json`). Cuentas:

| Sistema | Usuario | Contraseña |
| :--- | :--- | :--- |
| Asistencia | `admin` / `operador_ast` | `admin123` |
| Inventario | `admin` / `almacenero` | `admin123` |

Para comprobar que todo funciona: en el kiosco de Asistencia, marca con el DNI `90000101`. En Inventario, busca el código `2090000000016` (Laptop Lenovo ThinkPad E14).

Si el kiosco ya tenía datos de una demo anterior, usa **Configuración > Restablecer Datos Locales / Limpiar Cola** y sincroniza.

## 9. Después de la feria

```powershell
powershell -ExecutionPolicy Bypass -File scripts\detener-servidores.ps1                   # detiene las APIs
powershell -ExecutionPolicy Bypass -File scripts\demo\cargar-demo-feria.ps1 -Limpiar      # borra solo los datos de demo
```

## Problemas frecuentes

| Síntoma | Solución |
| :--- | :--- |
| `No se pudo conectar a MySQL` | Comprueba que `Get-Service MySQL80` esté en Running y que usuario, contraseña, puerto y base del `.env` sean correctos. Pruébalo con `& $mysql -u infounsa -p`. |
| `Access denied for user 'infounsa'` | La contraseña del `.env` no coincide. Pide la correcta al usuario; no la cambies sin su permiso. |
| `La base ... no tiene las tablas del sistema` | Ejecuta el paso 6 con `-CrearEsquema`. |
| `pool failed to retrieve a connection from pool` al iniciar una API, justo después de reiniciar MySQL | MySQL 8 exige una autenticación completa después de cada reinicio. Ejecuta `& $mysql -u infounsa -p -e "SELECT 1"` una vez y vuelve a iniciar las APIs (`detener-servidores.ps1` y luego `iniciar-servidores.ps1 -SinDocker`). |
| `MYSQL_SSL=true es obligatorio en produccion` | `NODE_ENV` está en `production` en el `.env`. Cámbialo a `development`. |
| `la ejecucion de scripts esta deshabilitada` | Usa siempre `powershell -ExecutionPolicy Bypass -File ...`. |
| `Unsupported engine` o `styleText is not a function` en `pnpm install` | Node es antiguo. Instala Node 22.12+ o 24, abre una terminal nueva y repite. |
| `Cannot find module ... generated/prisma` | Ejecuta `pnpm install` de nuevo (el `postinstall` genera el cliente de Prisma). |
| Puerto 43000, 43001, 5173 o 5174 ocupado | `Get-NetTCPConnection -LocalPort 43000` muestra el proceso. Ciérralo si es una instancia anterior de la plataforma; si no, pregunta al usuario. |
| Error de compilación de `sqlcipher` al instalar los clientes | Instala Visual Studio Build Tools (C++) y Python 3, y repite `pnpm install`. |
