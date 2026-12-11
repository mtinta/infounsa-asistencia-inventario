#!/usr/bin/env node
/**
 * Simulaciones para la demostracion en vivo de la Feria de Proyectos.
 * Funciona igual en Windows (PowerShell/CMD) y en Linux; solo necesita Node 22+ y las APIs compiladas.
 *
 *   node scripts/demo/simular-demo.mjs estado                    chequeo previo: APIs, DNI reservados, alertas
 *   node scripts/demo/simular-demo.mjs caida <asistencia|inventario|ambas>       apaga la API (servidor caido)
 *   node scripts/demo/simular-demo.mjs reconectar <asistencia|inventario|ambas>  la vuelve a encender
 *   node scripts/demo/simular-demo.mjs reenvio                   Asistencia: el mismo lote llega dos veces
 *   node scripts/demo/simular-demo.mjs concurrencia [codigo]     Inventario: dos equipos piden la misma salida a la vez
 *   node scripts/demo/simular-demo.mjs reenvio-inventario        Inventario: una compra reenviada no suma dos veces
 *
 * En Windows tambien: scripts\demo\simular.cmd <comando>
 * Contrasena: DEMO_PASSWORD, o SEED_ADMIN_PASSWORD del .env de la API, o admin123.
 * Todo lo que crea usa datos de demo (prefijo demo-feria- o articulos 2090...) y se borra al recargar la demo.
 */
import { spawn, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RUN = path.join(ROOT, '.run');
const IS_WIN = process.platform === 'win32';

// ---------------------------------------------------------------- utilidades de consola
const color = (c) => (s) => (process.stdout.isTTY || IS_WIN ? `\x1b[${c}m${s}\x1b[0m` : String(s));
const verde = color('32;1'), rojo = color('31;1'), amarillo = color('33;1'), cian = color('36;1'), gris = color('90'), negrita = color('1');
const titulo = (t) => console.log(`\n${cian('━━ ' + t + ' ' + '━'.repeat(Math.max(0, 60 - t.length)))}`);
const ok = (t) => console.log(`  ${verde('✔')} ${t}`);
const mal = (t) => console.log(`  ${rojo('✘')} ${t}`);
const info = (t) => console.log(`  ${gris('·')} ${t}`);
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- configuracion
function leerEnv(archivo) {
  const out = {};
  if (!fs.existsSync(archivo)) return out;
  for (const linea of fs.readFileSync(archivo, 'utf8').split(/\r?\n/)) {
    const m = linea.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !linea.trim().startsWith('#')) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}
const ENV_RAIZ = leerEnv(path.join(ROOT, '.env'));

const APPS = {
  asistencia: { nombre: 'asistencia-api', dir: path.join(ROOT, 'apps', 'asistencia', 'api'), puerto: Number(ENV_RAIZ.ASISTENCIA_API_PORT || 43000) },
  inventario: { nombre: 'inventario-api', dir: path.join(ROOT, 'apps', 'inventario', 'api'), puerto: Number(ENV_RAIZ.INVENTARIO_API_PORT || 43001) },
};
for (const app of Object.values(APPS)) {
  const envApi = leerEnv(path.join(app.dir, '.env'));
  if (envApi.PORT) app.puerto = Number(envApi.PORT);
  app.url = process.env[`DEMO_${app.nombre.split('-')[0].toUpperCase()}_URL`] || `http://localhost:${app.puerto}`;
  app.password = process.env.DEMO_PASSWORD || envApi.SEED_ADMIN_PASSWORD || ENV_RAIZ.SEED_ADMIN_PASSWORD || 'admin123';
}

// Datos fijos de la demo (ver apps/*/api/prisma/seed-demo.ts)
const SEDE_PRINCIPAL = '84c8a8ca-8ea4-41e9-add6-2b077bcd701a';
const DNI_EN_VIVO = (process.env.DEMO_DNI_EN_VIVO || '90000103,90000303').split(',').map((d) => d.trim());
const PERSONAL_SEDE_CENTRO = [
  { dni: '90000108', nombre: 'Ricardo Javier Chavez' },
  { dni: '90000205', nombre: 'Karina Nina' },
  { dni: '90000402', nombre: 'Milagros Caceres' },
];
const LAPTOP = '2090000000016';
const PAPEL_BOND = '2090000000085';

// ---------------------------------------------------------------- HTTP
async function salud(app) {
  try {
    const r = await fetch(`${app.url}/health`, { signal: AbortSignal.timeout(2500), cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    return r.ok && j.status === 'ok' && j.database === 'connected';
  } catch {
    return false;
  }
}

async function login(app) {
  if (!(await salud(app))) throw new Error(`La API de ${app.nombre} no responde en ${app.url}. Enciendela con: reconectar ${app.nombre.split('-')[0]}`);
  const r = await fetch(`${app.url}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: app.password }),
  });
  if (!r.ok) throw new Error(`No se pudo iniciar sesion como admin en ${app.nombre} (HTTP ${r.status}). Define la contrasena con DEMO_PASSWORD.`);
  const { access_token } = await r.json();
  const sub = JSON.parse(Buffer.from(access_token.split('.')[1], 'base64url').toString()).sub;
  return { token: access_token, userId: Number(sub) || undefined };
}

async function api(app, token, metodo, ruta, cuerpo) {
  const r = await fetch(`${app.url}${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const texto = await r.text();
  let datos;
  try { datos = JSON.parse(texto); } catch { datos = texto; }
  return { ok: r.ok, status: r.status, datos };
}

const mensajeError = (d) => (typeof d === 'object' && d ? [].concat(d.message || d.error || JSON.stringify(d)).join('; ') : String(d));

// ---------------------------------------------------------------- procesos (caida / reconectar)
function pidPorPuerto(puerto) {
  try {
    if (IS_WIN) {
      const salida = execFileSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8' });
      for (const l of salida.split(/\r?\n/)) {
        const c = l.trim().split(/\s+/);
        if (c[1]?.endsWith(`:${puerto}`) && /LISTEN/i.test(c[3] || '')) return Number(c[4]);
      }
    } else {
      const salida = execFileSync('ss', ['-ltnpH', `sport = :${puerto}`], { encoding: 'utf8' });
      const m = salida.match(/pid=(\d+)/);
      if (m) return Number(m[1]);
    }
  } catch { /* sin herramienta o sin proceso */ }
  return null;
}

function vivo(pid) {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

async function caida(app) {
  const pidFile = path.join(RUN, `${app.nombre}.pid`);
  let pid = fs.existsSync(pidFile) ? Number(fs.readFileSync(pidFile, 'utf8').trim()) : null;
  if (!pid || !vivo(pid)) pid = pidPorPuerto(app.puerto);
  if (!pid) {
    info(`${app.nombre} ya estaba apagada.`);
    return;
  }
  try { process.kill(pid); } catch (e) { throw new Error(`No se pudo detener el proceso ${pid}: ${e.message}`); }
  fs.rmSync(pidFile, { force: true });
  for (let i = 0; i < 20 && (await salud(app)); i++) await dormir(500);
  ok(`${negrita(app.nombre)} apagada ${gris(`(PID ${pid})`)}  →  ${rojo('servidor caído')}`);
}

async function reconectar(app) {
  if (await salud(app)) {
    info(`${app.nombre} ya está encendida en ${app.url}.`);
    return;
  }
  const main = path.join(app.dir, 'dist', 'main.js');
  if (!fs.existsSync(main)) throw new Error(`Falta ${main}. Compila la API primero (scripts/iniciar-servidores).`);
  fs.mkdirSync(path.join(RUN, 'logs'), { recursive: true });
  const out = fs.openSync(path.join(RUN, 'logs', `${app.nombre}.log`), 'a');
  const err = fs.openSync(path.join(RUN, 'logs', `${app.nombre}.err.log`), 'a');
  const hijo = spawn(process.execPath, ['dist/main.js'], {
    cwd: app.dir,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', out, err],
    env: { PORT: String(app.puerto), ...process.env },
  });
  hijo.unref();
  fs.writeFileSync(path.join(RUN, `${app.nombre}.pid`), String(hijo.pid));
  process.stdout.write(`  ${gris('·')} encendiendo ${app.nombre} `);
  for (let i = 0; i < 90; i++) {
    if (await salud(app)) {
      process.stdout.write('\n');
      ok(`${negrita(app.nombre)} en línea ${gris(`(PID ${hijo.pid}, ${app.url})`)}  →  ${verde('servidor disponible')}`);
      return;
    }
    process.stdout.write('.');
    await dormir(1000);
  }
  process.stdout.write('\n');
  throw new Error(`${app.nombre} no respondió en 90 s. Revisa .run/logs/${app.nombre}.err.log`);
}

// ---------------------------------------------------------------- simulaciones
function hoyLima() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
const fechaLima = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

async function estado() {
  titulo('APIs');
  for (const app of Object.values(APPS)) {
    (await salud(app)) ? ok(`${app.nombre}: ${verde('ENCENDIDA')} ${gris(app.url)}`) : mal(`${app.nombre}: ${rojo('APAGADA')} ${gris(app.url)}`);
  }

  titulo('Asistencia');
  try {
    const { token } = await login(APPS.asistencia);
    const { datos: marcas } = await api(APPS.asistencia, token, 'GET', '/attendance/synced-marks');
    const hoy = hoyLima();
    const deHoy = marcas.filter((m) => fechaLima(m.fecha_hora) === hoy);
    info(`Marcaciones en la base central: ${marcas.length >= 1000 ? '1000+' : marcas.length} (${deHoy.length} de hoy, ${hoy})`);
    for (const dni of DNI_EN_VIVO) {
      const suyas = deHoy.filter((m) => m.dni === dni);
      const ultima = suyas[0];
      if (!ultima) ok(`DNI ${negrita(dni)} sin marcas hoy  →  el kiosco registrará ${verde('ENTRADA')}`);
      else mal(`DNI ${negrita(dni)} ya marcó ${ultima.tipo_marca} hoy  →  el kiosco registrará ${amarillo(ultima.tipo_marca === 'entrada' ? 'SALIDA' : 'ENTRADA')}. Recarga la demo para reiniciarlo.`);
    }
  } catch (e) {
    mal(e.message);
  }

  titulo('Inventario');
  try {
    const { token } = await login(APPS.inventario);
    const { datos: alertas } = await api(APPS.inventario, token, 'GET', '/inventory-movements/alerts/low-stock');
    info(`Alertas de stock bajo: ${alertas.length}`);
    for (const a of alertas) console.log(`      ${amarillo('▲')} ${a.itemName.padEnd(34)} stock ${String(a.currentStock).padStart(3)} / mínimo ${a.minStock}`);
    const { datos: laptop } = await api(APPS.inventario, token, 'GET', `/inventory-items/barcode/${LAPTOP}`);
    if (laptop?.quantity !== undefined) info(`Para "concurrencia": ${laptop.name} con stock ${laptop.quantity}${laptop.quantity < 2 ? rojo('  (muy bajo: recarga la demo o pasa otro código)') : ''}`);
  } catch (e) {
    mal(e.message);
  }
  console.log();
}

async function reenvio() {
  const app = APPS.asistencia;
  const { token } = await login(app);
  const ahora = new Date().toISOString();
  const lote = {
    terminal_id: 'demo-feria-term-sim',
    sede_id: SEDE_PRINCIPAL,
    registros: PERSONAL_SEDE_CENTRO.map((p) => ({
      id_operacion_local: `demo-feria-sim-${randomUUID()}`,
      usuario_id: p.dni,
      dni: p.dni,
      nombre: p.nombre,
      fecha_hora_marca: ahora,
      tipo: 'salida',
      es_menor_manual: false,
      observacion: 'Salida por comision de servicio (cola offline de un segundo kiosco)',
    })),
  };
  const ids = lote.registros.map((r) => r.id_operacion_local);

  titulo('Asistencia: un segundo kiosco reenvía su cola');
  info(`Lote de ${lote.registros.length} marcaciones con UUID propio:`);
  lote.registros.forEach((r) => console.log(`      ${gris(r.id_operacion_local.replace('demo-feria-sim-', '').slice(0, 13) + '…')}  ${r.nombre}`));

  const mostrar = (etiqueta, r) => {
    if (!r.ok) return mal(`${etiqueta}: HTTP ${r.status} ${mensajeError(r.datos)}`);
    const s = r.datos.stats;
    ok(`${etiqueta}: recibidos ${s.recibidos}, ${verde('insertados ' + s.insertados)}, ${amarillo('omitidos por duplicado ' + s.omitidosPorDuplicado)}`);
  };

  console.log(`\n  ${negrita('1)')} Envío del lote`);
  mostrar('Respuesta', await api(app, token, 'POST', '/attendance/sync', lote));
  console.log(`\n  ${negrita('2)')} La confirmación se pierde en la red; el kiosco no la recibe y ${negrita('reintenta el mismo lote')}`);
  await dormir(800);
  mostrar('Respuesta', await api(app, token, 'POST', '/attendance/sync', lote));

  const { datos: marcas } = await api(app, token, 'GET', '/attendance/synced-marks');
  const enBase = marcas.filter((m) => ids.includes(m.local_id)).length;
  console.log();
  (enBase === ids.length ? ok : mal)(`En la base central hay ${negrita(enBase)} registros para esos ${ids.length} UUID  →  ${enBase === ids.length ? verde('sin duplicados') : rojo('revisar')}`);
  console.log();
}

async function concurrencia(codigo = LAPTOP) {
  const app = APPS.inventario;
  const { token, userId } = await login(app);
  const { ok: existe, datos: item } = await api(app, token, 'GET', `/inventory-items/barcode/${codigo}`);
  if (!existe || !item?.id) throw new Error(`No existe un bien con código ${codigo}.`);
  const stock = Number(item.quantity);
  if (stock < 1) throw new Error(`${item.name} tiene stock 0. Usa otro código o recarga la demo.`);
  const pedido = Math.floor(stock / 2) + 1; // cada pedido cabe solo, pero los dos juntos no
  const { datos: areas } = await api(app, token, 'GET', '/areas');
  const area = (n) => areas.find((a) => a.name.toLowerCase().includes(n))?.id;

  titulo('Inventario: dos equipos piden la misma salida a la vez');
  info(`${negrita(item.name)}: stock en el servidor = ${negrita(stock)}`);
  info(`Equipo A y Equipo B piden ${negrita(pedido)} cada uno ${gris(`(juntos ${pedido * 2} > ${stock})`)} en el mismo instante\n`);

  const pedir = (equipo, nombreArea) =>
    api(app, token, 'POST', '/inventory-movements/sync', {
      batch: [{
        item_id: item.id,
        type: 'salida',
        quantity: pedido,
        user_id: userId,
        registered_at: new Date().toISOString(),
        id_operacion_local: randomUUID(),
        area_id: area(nombreArea.toLowerCase()),
        destinatario_name: nombreArea,
        observations: `Simulacion de salida concurrente desde ${equipo}`,
      }],
    }).then((r) => ({ equipo, nombreArea, ...r }));

  const resultados = await Promise.all([pedir('Equipo A', 'Laboratorio A'), pedir('Equipo B', 'Laboratorio B')]);
  for (const r of resultados) {
    if (r.ok) ok(`${r.equipo} → ${r.nombreArea}: ${verde('ACEPTADA')} (-${pedido})`);
    else mal(`${r.equipo} → ${r.nombreArea}: ${rojo('RECHAZADA')}  ${gris(mensajeError(r.datos).replace('Fallo en sincronizacion de lote: ', ''))}`);
  }
  const { datos: despues } = await api(app, token, 'GET', `/inventory-items/barcode/${codigo}`);
  console.log();
  (despues.quantity >= 0 ? ok : mal)(`Stock final en el servidor: ${negrita(despues.quantity)}  →  ${despues.quantity >= 0 ? verde('nunca negativo (SELECT … FOR UPDATE)') : rojo('NEGATIVO')}`);
  console.log();
}

async function reenvioInventario(codigo = PAPEL_BOND) {
  const app = APPS.inventario;
  const { token, userId } = await login(app);
  const leer = async () => (await api(app, token, 'GET', `/inventory-items/barcode/${codigo}`)).datos;
  const item = await leer();
  if (!item?.id) throw new Error(`No existe un bien con código ${codigo}.`);
  const lote = {
    batch: [{
      item_id: item.id, type: 'entrada', quantity: 10, user_id: userId, registered_at: new Date().toISOString(),
      id_operacion_local: randomUUID(), observations: 'Ingreso por compra (simulacion de reenvio)',
    }],
  };
  titulo('Inventario: una compra reenviada no se suma dos veces');
  info(`${negrita(item.name)}: stock inicial ${negrita(item.quantity)}; entrada de 10 con UUID ${gris(lote.batch[0].id_operacion_local.slice(0, 13) + '…')}`);
  for (const intento of [1, 2]) {
    const r = await api(app, token, 'POST', '/inventory-movements/sync', lote);
    const actual = await leer();
    (r.ok ? ok : mal)(`Envío ${intento}${intento === 2 ? ' (mismo lote)' : ''}: ${r.ok ? 'aceptado' : mensajeError(r.datos)}  →  stock ${negrita(actual.quantity)}`);
  }
  console.log();
}

// ---------------------------------------------------------------- main
const [cmd, arg] = process.argv.slice(2);
const objetivos = (a) => {
  if (a === 'ambas' || a === 'ambos') return [APPS.asistencia, APPS.inventario];
  if (APPS[a]) return [APPS[a]];
  throw new Error('Indica asistencia, inventario o ambas.');
};

try {
  switch (cmd) {
    case 'estado': await estado(); break;
    case 'caida': for (const a of objetivos(arg)) await caida(a); break;
    case 'reconectar': for (const a of objetivos(arg)) await reconectar(a); break;
    case 'reenvio': await reenvio(); break;
    case 'concurrencia': await concurrencia(arg); break;
    case 'reenvio-inventario': await reenvioInventario(arg); break;
    default:
      console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].replace(/^#!.*\n\/\*\*\n?/, '').replace(/^ \* ?/gm, ''));
      process.exitCode = cmd ? 1 : 0;
  }
} catch (e) {
  mal(e.message);
  process.exitCode = 1;
}
