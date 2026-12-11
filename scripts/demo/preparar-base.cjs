#!/usr/bin/env node
/**
 * Comprueba la conexion a MySQL de una API (leyendo su .env) y, si se pide, crea el esquema de Inventario.
 * Lo usa cargar-demo-feria.ps1; no hace falta ejecutarlo a mano.
 *
 * Uso: node scripts/demo/preparar-base.cjs <asistencia|inventario> [--crear-esquema]
 *
 * Salida (codigo):
 *   0 -> conexion correcta y tablas presentes
 *   1 -> error de conexion o de configuracion
 *   2 -> conexion correcta pero faltan las tablas (ejecutar con --crear-esquema)
 *
 * Nota: conectarse primero con mysql2 tambien "calienta" la autenticacion caching_sha2_password de MySQL 8,
 * que en un servidor recien iniciado puede hacer fallar la primera conexion del adaptador de Prisma.
 */
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const modulo = process.argv[2];
const crearEsquema = process.argv.includes('--crear-esquema');
if (!['asistencia', 'inventario'].includes(modulo)) {
  console.error('Uso: node scripts/demo/preparar-base.cjs <asistencia|inventario> [--crear-esquema]');
  process.exit(1);
}

const root = path.resolve(__dirname, '..', '..');
const apiDir = path.join(root, 'apps', modulo, 'api');
const envFile = path.join(apiDir, '.env');
// Las dependencias (dotenv, mysql2) se resuelven desde la API, que es donde pnpm las instala.
const requireApi = createRequire(path.join(apiDir, 'package.json'));

if (!fs.existsSync(envFile)) {
  console.error(`No existe ${envFile}. Crealo con: copy .env.example .env (y completa DATABASE_URL).`);
  process.exit(1);
}

let mysql;
try {
  requireApi('dotenv').config({ path: envFile });
  mysql = requireApi('mysql2/promise');
} catch {
  console.error(`Faltan dependencias en apps/${modulo}/api. Ejecuta "pnpm install" en la raiz del repositorio.`);
  process.exit(1);
}

const url = process.env.DATABASE_URL || process.env[`${modulo.toUpperCase()}_DATABASE_URL`];
if (!url || url.includes('CAMBIAR')) {
  console.error(`DATABASE_URL no esta configurado en apps/${modulo}/api/.env.`);
  process.exit(1);
}

const TABLA_CLAVE = modulo === 'asistencia' ? 'attendance' : 'inventory_movements';

async function tablaExiste(conn) {
  const [rows] = await conn.query(
    'SELECT COUNT(*) AS total FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?',
    [TABLA_CLAVE],
  );
  return Number(rows[0].total) > 0;
}

/** Ejecuta los SQL de database/init quitando las directivas DELIMITER, que solo entiende el cliente mysql. */
async function crearEsquemaInventario(conn) {
  const initDir = path.join(root, 'apps', 'inventario', 'database', 'init');
  const archivos = fs.readdirSync(initDir).filter((f) => f.endsWith('.sql')).sort();
  for (const archivo of archivos) {
    const sql = fs
      .readFileSync(path.join(initDir, archivo), 'utf8')
      .split(/\r?\n/)
      .filter((linea) => !/^\s*DELIMITER\b/i.test(linea))
      .join('\n')
      .replace(/\$\$/g, ';');
    await conn.query(sql);
    console.log(`  Aplicado ${archivo}`);
  }
}

(async () => {
  let conn;
  try {
    conn = await mysql.createConnection({ uri: url, multipleStatements: true, connectTimeout: 10000 });
  } catch (error) {
    const destino = url.replace(/\/\/([^:@/]+)(:[^@]*)?@/, '//$1:****@');
    console.error(`No se pudo conectar a MySQL (${destino}): ${error.code || ''} ${error.message}`);
    console.error('Revisa que el servicio MySQL este iniciado y que usuario, contrasena, puerto y base del .env sean correctos.');
    process.exit(1);
  }

  try {
    if (await tablaExiste(conn)) {
      console.log(`  Conexion a la base de ${modulo}: correcta.`);
      return;
    }
    if (!crearEsquema) {
      console.error(`  La base de ${modulo} no tiene las tablas del sistema. Usa -CrearEsquema para crearlas.`);
      process.exitCode = 2;
      return;
    }
    if (modulo === 'inventario') {
      await crearEsquemaInventario(conn);
    } else {
      // El esquema de Asistencia lo crea Prisma (npx prisma db push), lo ejecuta el script que llama a este.
      process.exitCode = 2;
    }
  } catch (error) {
    console.error(`  Error preparando la base de ${modulo}: ${error.message}`);
    process.exitCode = 1;
  } finally {
    await conn.end();
  }
})();
