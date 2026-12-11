# Carga los datos de ejemplo de la Feria de Proyectos en las bases de Asistencia e Inventario.
# Funciona con MySQL instalado en Windows (sin Docker): usa la conexion de apps\<modulo>\api\.env.
#
# Uso (desde la raiz del repositorio):
#   powershell -ExecutionPolicy Bypass -File scripts\demo\cargar-demo-feria.ps1
#   ... -CrearEsquema   crea las tablas si la base esta vacia (Asistencia: prisma db push; Inventario: database\init)
#   ... -Limpiar        borra solo los datos de demo y deja los datos reales
#   ... -Solo asistencia | -Solo inventario   trabaja con un solo modulo
#
# Se puede ejecutar varias veces: cada vez borra la demo anterior y la vuelve a generar con fechas
# relativas al dia actual. Conviene ejecutarlo la manana de la exposicion.
param(
    [switch]$CrearEsquema,
    [switch]$Limpiar,
    [ValidateSet("asistencia", "inventario", "ambos")]
    [string]$Solo = "ambos"
)
$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path

function Write-Paso($texto) { Write-Host "`n==> $texto" -ForegroundColor Cyan }

function Invoke-Comando($descripcion, [scriptblock]$bloque) {
    & $bloque
    if ($LASTEXITCODE -ne 0) { throw "$descripcion fallo (codigo $LASTEXITCODE)." }
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js no esta instalado o no esta en el PATH. Instala Node 22 LTS o superior."
}
Write-Host "Node $(node -v)"

$modulos = if ($Solo -eq "ambos") { @("asistencia", "inventario") } else { @($Solo) }

# 1. Dependencias: si falta node_modules en alguna API, se instala todo el repositorio una vez.
$faltanDependencias = $modulos | Where-Object { -not (Test-Path (Join-Path $root "apps\$_\api\node_modules")) }
if ($faltanDependencias) {
    foreach ($m in $modulos) {
        if (-not (Test-Path (Join-Path $root "apps\$m\api\.env"))) {
            throw "Falta apps\$m\api\.env. Crealo antes de instalar: cd apps\$m\api; copy .env.example .env; notepad .env"
        }
    }
    if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
        throw "pnpm no esta instalado. Ejecuta: npm install -g pnpm   y vuelve a lanzar este script."
    }
    Write-Paso "Instalando dependencias (pnpm install)"
    Push-Location $root
    try { Invoke-Comando "pnpm install" { pnpm install } } finally { Pop-Location }
}

foreach ($m in $modulos) {
    $apiDir = Join-Path $root "apps\$m\api"
    Write-Paso "$m : verificando la base de datos"

    $argumentos = @((Join-Path $PSScriptRoot "preparar-base.cjs"), $m)
    if ($CrearEsquema) { $argumentos += "--crear-esquema" }
    node @argumentos
    $estado = $LASTEXITCODE

    if ($estado -eq 2 -and $CrearEsquema -and $m -eq "asistencia") {
        Write-Host "  Creando el esquema de Asistencia con Prisma (npx prisma db push)..."
        Push-Location $apiDir
        try { Invoke-Comando "prisma db push" { npx prisma db push } } finally { Pop-Location }
        $estado = 0
    }
    if ($estado -ne 0) {
        throw "No se puede continuar con $m. Revisa el mensaje anterior."
    }

    Push-Location $apiDir
    try {
        if ($Limpiar) {
            Write-Paso "$m : borrando los datos de demo"
            Invoke-Comando "Limpieza de demo de $m" { npm run db:seed:demo:limpiar }
        } else {
            Write-Paso "$m : cargando los datos de demo"
            Invoke-Comando "Seed de demo de $m" { npm run db:seed:demo }
        }
    } finally { Pop-Location }
}

Write-Host ""
if ($Limpiar) {
    Write-Host "Listo: se borraron los datos de demo." -ForegroundColor Green
} else {
    Write-Host "Listo: datos de demo cargados." -ForegroundColor Green
    Write-Host "Cuentas: admin / admin123 en ambos sistemas (operador_ast y almacenero tambien), salvo que SEED_ADMIN_PASSWORD indique otra."
    Write-Host "Siguiente paso: iniciar las APIs con  powershell -ExecutionPolicy Bypass -File scripts\iniciar-servidores.ps1 -SinDocker"
    Write-Host "Si los clientes de escritorio ya tenian datos de una demo anterior, usa en cada cliente la opcion de reiniciar el estado local y vuelve a sincronizar."
}
