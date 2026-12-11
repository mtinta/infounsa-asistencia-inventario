/**
 * Datos de ejemplo para la demostracion en la Feria de Proyectos.
 *
 * Carga personal ficticio, sedes, terminales y marcaciones de las ultimas semanas para que el kiosco,
 * el panel de control y los reportes se vean con informacion al exponer el sistema.
 *
 * Uso (desde apps/asistencia/api, con DATABASE_URL o ASISTENCIA_DATABASE_URL definido):
 *   pnpm run db:seed:demo            -> borra los datos de demo anteriores y los vuelve a generar
 *   pnpm run db:seed:demo:limpiar  -> solo borra los datos de demo (deja usuarios y marcaciones reales)
 *
 * Todo lo que crea este script se identifica por:
 *   - usuarios con id que empieza por "demo-feria-"
 *   - marcaciones con id_operacion_local que empieza por "demo-feria-"
 * Por eso puede ejecutarse varias veces y limpiarse sin tocar datos reales.
 *
 * Las fechas se calculan respecto al dia en que se ejecuta (hora de Lima): conviene ejecutarlo
 * el mismo dia de la exposicion para que "hoy" tenga marcaciones.
 *
 * Los nombres y DNI son ficticios.
 */
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';
import { PrismaClient } from '../src/generated/prisma/client';
import { getMysqlConnectionOptions } from '../src/common/database/mysql-connection';

dotenv.config();

if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
  throw new Error('El seed de demo esta deshabilitado en produccion. Usa ALLOW_DEMO_SEED=true solo en un entorno de demostracion.');
}

const rawConnectionString = process.env.DATABASE_URL || process.env.ASISTENCIA_DATABASE_URL;
if (!rawConnectionString?.trim()) {
  throw new Error('DATABASE_URL o ASISTENCIA_DATABASE_URL es requerido para el seed de demo de Asistencia.');
}

const prisma = new PrismaClient({ adapter: new PrismaMariaDb(getMysqlConnectionOptions(rawConnectionString)) });

const DEMO_PREFIX = 'demo-feria-';
const DIAS_DE_HISTORIAL = Number(process.env.DEMO_DIAS || 20);
const SOLO_LIMPIAR = process.argv.includes('--limpiar');
// Personas sin marcaciones "de hoy", reservadas para marcar en vivo durante la exposicion
// (el kiosco registra ENTRADA si la persona no marco hoy y SALIDA si ya entro).
const DNI_EN_VIVO = (process.env.DEMO_DNI_EN_VIVO || '90000103,90000303').split(',').map((d) => d.trim()).filter(Boolean);

// Mismo id de sede que usa el seed base, para que el kiosco ya configurado la reconozca.
const SEDE_PRINCIPAL = {
  id: '84c8a8ca-8ea4-41e9-add6-2b077bcd701a',
  nombre: 'Sede Universitaria',
  code: 'SEDE_UNI',
  direccion: 'Av. Venezuela s/n',
};
const SEDE_CENTRO = {
  id: 'demo-feria-sede-centro',
  nombre: 'Sede Centro Historico',
  code: 'SEDE_CENTRO',
  direccion: 'Calle San Agustin 106',
};

const TERMINALES = [
  { id: 'TERM_ENT_A', nombre: 'Lector de Entrada', sede_id: SEDE_PRINCIPAL.id },
  { id: 'TERM-001', nombre: 'Kiosco Principal - Pabellon A', sede_id: SEDE_PRINCIPAL.id },
  { id: 'demo-feria-term-centro', nombre: 'Kiosco Sede Centro', sede_id: SEDE_CENTRO.id },
];

type PersonaDemo = {
  dni: string;
  nombres: string;
  paterno: string;
  materno: string;
  condicion: string;
  cargo: string;
  sede: 'principal' | 'centro';
  /** Hora habitual de ingreso (hora de Lima, minutos desde medianoche). */
  ingreso: number;
  /** Probabilidad de llegar tarde (0-1). */
  tardanza: number;
  /** Probabilidad de faltar un dia (0-1). */
  falta: number;
};

const h = (hora: number, minuto = 0) => hora * 60 + minuto;

// Personal ficticio: nombres inventados y DNI que no corresponden a personas reales.
const PERSONAL: PersonaDemo[] = [
  { dni: '90000101', nombres: 'Andrea Lucia', paterno: 'Benavides', materno: 'Salas', condicion: 'NOMBRADO', cargo: 'DIRECTORA ACADEMICA', sede: 'principal', ingreso: h(7, 45), tardanza: 0.05, falta: 0.02 },
  { dni: '90000102', nombres: 'Carlos Alberto', paterno: 'Huaman', materno: 'Quispe', condicion: 'NOMBRADO', cargo: 'INSTRUCTOR', sede: 'principal', ingreso: h(7, 50), tardanza: 0.1, falta: 0.04 },
  { dni: '90000103', nombres: 'Rosa Elena', paterno: 'Mamani', materno: 'Ccori', condicion: 'NOMBRADO', cargo: 'RESPONSABLE ADMINISTRATIVA', sede: 'principal', ingreso: h(7, 40), tardanza: 0.03, falta: 0.02 },
  { dni: '90000104', nombres: 'Jorge Luis', paterno: 'Paredes', materno: 'Valdivia', condicion: 'NOMBRADO', cargo: 'INSTRUCTOR', sede: 'principal', ingreso: h(7, 55), tardanza: 0.2, falta: 0.05 },
  { dni: '90000105', nombres: 'Patricia', paterno: 'Zuniga', materno: 'Rivera', condicion: 'NOMBRADO', cargo: 'SECRETARIA', sede: 'principal', ingreso: h(7, 35), tardanza: 0.02, falta: 0.01 },
  { dni: '90000106', nombres: 'Hector Manuel', paterno: 'Condori', materno: 'Apaza', condicion: 'NOMBRADO', cargo: 'CONSERJE - TURNO MANANA', sede: 'principal', ingreso: h(7, 20), tardanza: 0.04, falta: 0.03 },
  { dni: '90000107', nombres: 'Gabriela', paterno: 'Llerena', materno: 'Torres', condicion: 'NOMBRADO', cargo: 'INSTRUCTORA', sede: 'principal', ingreso: h(7, 50), tardanza: 0.12, falta: 0.04 },
  { dni: '90000108', nombres: 'Ricardo Javier', paterno: 'Chavez', materno: 'Medina', condicion: 'NOMBRADO', cargo: 'ASISTENTE ADMINISTRATIVO', sede: 'centro', ingreso: h(7, 45), tardanza: 0.08, falta: 0.03 },
  { dni: '90000201', nombres: 'Daniela', paterno: 'Vilca', materno: 'Ramos', condicion: 'CAS', cargo: 'ATENCION AL CLIENTE', sede: 'principal', ingreso: h(7, 50), tardanza: 0.1, falta: 0.03 },
  { dni: '90000202', nombres: 'Fernando', paterno: 'Arce', materno: 'Delgado', condicion: 'CAS', cargo: 'SOPORTE TECNICO', sede: 'principal', ingreso: h(7, 55), tardanza: 0.15, falta: 0.04 },
  { dni: '90000203', nombres: 'Lucia Fernanda', paterno: 'Pinto', materno: 'Cornejo', condicion: 'CAS', cargo: 'INSTRUCTORA', sede: 'centro', ingreso: h(7, 50), tardanza: 0.08, falta: 0.05 },
  { dni: '90000204', nombres: 'Miguel Angel', paterno: 'Soto', materno: 'Gallegos', condicion: 'CAS', cargo: 'INSTRUCTOR', sede: 'principal', ingreso: h(7, 55), tardanza: 0.25, falta: 0.06 },
  { dni: '90000205', nombres: 'Karina', paterno: 'Nina', materno: 'Huanca', condicion: 'CAS', cargo: 'ASISTENTE ADMINISTRATIVA', sede: 'centro', ingreso: h(7, 40), tardanza: 0.05, falta: 0.02 },
  { dni: '90000206', nombres: 'Oscar David', paterno: 'Rodriguez', materno: 'Linares', condicion: 'CAS', cargo: 'CONSERJE - TURNO MANANA', sede: 'centro', ingreso: h(7, 25), tardanza: 0.03, falta: 0.02 },
  { dni: '90000207', nombres: 'Veronica', paterno: 'Ayala', materno: 'Puma', condicion: 'CAS', cargo: 'SECRETARIA', sede: 'principal', ingreso: h(7, 45), tardanza: 0.06, falta: 0.02 },
  { dni: '90000301', nombres: 'Raul Ernesto', paterno: 'Cardenas', materno: 'Ponce', condicion: 'CONTRATADO', cargo: 'INSTRUCTOR', sede: 'principal', ingreso: h(7, 55), tardanza: 0.18, falta: 0.07 },
  { dni: '90000302', nombres: 'Silvia Maribel', paterno: 'Tejada', materno: 'Coaguila', condicion: 'CONTRATADO', cargo: 'INSTRUCTORA', sede: 'principal', ingreso: h(7, 50), tardanza: 0.1, falta: 0.05 },
  { dni: '90000303', nombres: 'Diego Alonso', paterno: 'Mendoza', materno: 'Ugarte', condicion: 'CONTRATADO', cargo: 'INSTRUCTOR', sede: 'centro', ingreso: h(7, 55), tardanza: 0.2, falta: 0.06 },
  { dni: '90000304', nombres: 'Natalia', paterno: 'Bustamante', materno: 'Rey', condicion: 'CONTRATADO', cargo: 'INSTRUCTORA', sede: 'principal', ingreso: h(7, 50), tardanza: 0.09, falta: 0.04 },
  { dni: '90000305', nombres: 'Wilber', paterno: 'Choque', materno: 'Larico', condicion: 'CONTRATADO', cargo: 'INSTRUCTOR', sede: 'centro', ingreso: h(7, 50), tardanza: 0.14, falta: 0.05 },
  { dni: '90000306', nombres: 'Elizabeth', paterno: 'Fuentes', materno: 'Calle', condicion: 'CONTRATADO', cargo: 'INSTRUCTORA', sede: 'principal', ingreso: h(7, 45), tardanza: 0.07, falta: 0.04 },
  { dni: '90000401', nombres: 'Juan Pablo', paterno: 'Herrera', materno: 'Neyra', condicion: 'TERCERO', cargo: 'MANTENIMIENTO', sede: 'principal', ingreso: h(8, 0), tardanza: 0.1, falta: 0.15 },
  { dni: '90000402', nombres: 'Milagros', paterno: 'Caceres', materno: 'Diaz', condicion: 'TERCERO', cargo: 'LIMPIEZA', sede: 'centro', ingreso: h(7, 15), tardanza: 0.05, falta: 0.1 },
  { dni: '90000403', nombres: 'Alex', paterno: 'Quispe', materno: 'Ticona', condicion: 'TERCERO', cargo: 'VIGILANCIA', sede: 'principal', ingreso: h(7, 0), tardanza: 0.02, falta: 0.05 },
];

/** PRNG deterministico (mulberry32): mismos datos en cada ejecucion del mismo dia. */
function crearAleatorio(semilla: number) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fecha de hoy en Lima como "AAAA-MM-DD". */
function hoyEnLima(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function diaDeSemana(fecha: string): number {
  return new Date(`${fecha}T12:00:00Z`).getUTCDay();
}

/** Construye la fecha/hora real a partir de una hora de Lima (UTC-5, sin horario de verano). */
function horaLima(fecha: string, minutos: number): Date {
  const hh = String(Math.floor(minutos / 60)).padStart(2, '0');
  const mm = String(minutos % 60).padStart(2, '0');
  return new Date(`${fecha}T${hh}:${mm}:00-05:00`);
}

function nombreCompleto(p: PersonaDemo) {
  return `${p.paterno} ${p.materno}, ${p.nombres}`;
}

async function limpiarDemo() {
  const marcaciones = await prisma.asistencia.deleteMany({
    where: { OR: [{ id_operacion_local: { startsWith: DEMO_PREFIX } }, { usuario_id: { startsWith: DEMO_PREFIX } }] },
  });
  const usuarios = await prisma.usuario.deleteMany({ where: { id: { startsWith: DEMO_PREFIX } } });
  const logs = await prisma.syncLog.deleteMany({ where: { error_message: { startsWith: '[demo-feria]' } } });
  const terminales = await prisma.terminal.deleteMany({ where: { id: { startsWith: DEMO_PREFIX } } });
  const sedes = await prisma.sede.deleteMany({ where: { id: { startsWith: DEMO_PREFIX } } });
  console.log(
    `Datos de demo eliminados: ${marcaciones.count} marcaciones, ${usuarios.count} usuarios, ${terminales.count} terminales, ${sedes.count} sedes, ${logs.count} registros de sincronizacion.`,
  );
}

async function asegurarCatalogos() {
  const roles = [
    { name: 'administrador', description: 'Administrador del sistema de asistencia' },
    { name: 'operador', description: 'Encargado de control de personal' },
    { name: 'usuario', description: 'Personal administrativo o docente general' },
  ];
  const roleIds = new Map<string, number>();
  for (const role of roles) {
    const saved = await prisma.role.upsert({ where: { name: role.name }, update: {}, create: role });
    roleIds.set(role.name, saved.id);
  }

  for (const sede of [SEDE_PRINCIPAL, SEDE_CENTRO]) {
    await prisma.sede.upsert({
      where: { id: sede.id },
      update: {},
      create: {
        id: sede.id,
        nombre: sede.nombre,
        name: sede.nombre,
        code: sede.code,
        direccion: sede.direccion,
        address: sede.direccion,
        estado: true,
      },
    });
  }

  for (const terminal of TERMINALES) {
    await prisma.terminal.upsert({
      where: { id: terminal.id },
      update: {},
      create: {
        id: terminal.id,
        nombre: terminal.nombre,
        name: terminal.nombre,
        code: terminal.id === 'TERM-001' ? null : terminal.id.toUpperCase(),
        sede_id: terminal.sede_id,
        status: 'activo',
        estado: true,
      },
    });
  }

  return roleIds;
}

async function crearPersonal(roleUsuarioId: number) {
  const ids = new Map<string, string>();
  for (const p of PERSONAL) {
    const id = `${DEMO_PREFIX}usr-${p.dni}`;
    const completo = nombreCompleto(p);
    const datos = {
      dni: p.dni,
      nombres: p.nombres,
      apellido_paterno: p.paterno,
      apellido_materno: p.materno,
      nombre_completo: completo,
      full_name: completo,
      condicion: p.condicion,
      cargo: p.cargo,
      estado: true,
      status: 'activo',
      role_id: roleUsuarioId,
      sede_id: p.sede === 'centro' ? SEDE_CENTRO.id : SEDE_PRINCIPAL.id,
    };
    // Si el DNI ya existe (por ejemplo, porque se cargo a mano) se reutiliza ese usuario.
    const existente = await prisma.usuario.findUnique({ where: { dni: p.dni } });
    if (existente) {
      ids.set(p.dni, existente.id);
      continue;
    }
    await prisma.usuario.create({ data: { id, ...datos } });
    ids.set(p.dni, id);
  }
  return ids;
}

type Marcacion = {
  id_operacion_local: string;
  usuario_id: string;
  terminal_id: string;
  sede_id: string;
  tipo: 'entrada' | 'salida';
  fecha_hora_marca: Date;
  observacion: string | null;
  estado_auditoria: string;
};

function generarMarcaciones(ids: Map<string, string>): Marcacion[] {
  const hoy = hoyEnLima();
  const ahora = new Date();
  const aleatorio = crearAleatorio(Number(hoy.replace(/-/g, '')));
  const marcaciones: Marcacion[] = [];

  for (let offset = DIAS_DE_HISTORIAL - 1; offset >= 0; offset--) {
    const fecha = sumarDias(hoy, -offset);
    const dia = diaDeSemana(fecha);
    if (dia === 0) continue; // domingo sin atencion
    const esSabado = dia === 6;

    PERSONAL.forEach((p, indice) => {
      // Los sabados solo trabaja parte del personal (instructores de cursos de fin de semana y vigilancia).
      if (esSabado && !(p.cargo.startsWith('INSTRUCTOR') && indice % 2 === 0) && p.cargo !== 'VIGILANCIA') return;
      if (aleatorio() < p.falta) return;

      const usuarioId = ids.get(p.dni)!;
      const sedeId = p.sede === 'centro' ? SEDE_CENTRO.id : SEDE_PRINCIPAL.id;
      const terminalEntrada = p.sede === 'centro' ? 'demo-feria-term-centro' : aleatorio() < 0.6 ? 'TERM-001' : 'TERM_ENT_A';
      const terminalSalida = p.sede === 'centro' ? 'demo-feria-term-centro' : 'TERM-001';

      const llegaTarde = aleatorio() < p.tardanza;
      const minutosIngreso = llegaTarde
        ? h(8, 5) + Math.floor(aleatorio() * 35) // entre 8:05 y 8:40
        : p.ingreso + Math.floor(aleatorio() * 16) - 8; // +/- 8 minutos de su hora habitual
      const jornada = esSabado ? h(5) : h(8, 30);
      const minutosSalida = minutosIngreso + jornada + Math.floor(aleatorio() * 40);

      const entrada = horaLima(fecha, minutosIngreso);
      const salida = horaLima(fecha, minutosSalida);
      const base = `${DEMO_PREFIX}ast-${p.dni}-${fecha}`;
      // Se omite despues de consumir los numeros aleatorios, para no alterar los datos del resto del personal.
      const reservadoHoy = fecha === hoy && DNI_EN_VIVO.includes(p.dni);

      if (entrada <= ahora && !reservadoHoy) {
        marcaciones.push({
          id_operacion_local: `${base}-in`,
          usuario_id: usuarioId,
          terminal_id: terminalEntrada,
          sede_id: sedeId,
          tipo: 'entrada',
          fecha_hora_marca: entrada,
          observacion: llegaTarde ? 'Ingreso fuera de hora' : null,
          estado_auditoria: 'normal',
        });
      }

      // Algunos olvidos de marcar salida que el administrador registra a mano (marcacion manual auditada).
      const olvidoSalida = aleatorio() < 0.03;
      if (salida <= ahora && !reservadoHoy) {
        marcaciones.push({
          id_operacion_local: `${base}-out`,
          usuario_id: usuarioId,
          terminal_id: terminalSalida,
          sede_id: sedeId,
          tipo: 'salida',
          fecha_hora_marca: olvidoSalida ? horaLima(fecha, esSabado ? h(13) : h(16, 30)) : salida,
          observacion: olvidoSalida ? 'Registro manual: el trabajador olvido marcar su salida' : null,
          estado_auditoria: olvidoSalida ? 'nuevo' : 'normal',
        });
      }
    });
  }

  // Un par de marcaciones corregidas por el administrador, para mostrar la auditoria en reportes.
  const corregibles = marcaciones.filter((m) => m.tipo === 'entrada' && m.observacion === 'Ingreso fuera de hora');
  corregibles.slice(0, 3).forEach((m) => {
    m.estado_auditoria = 'editado';
    m.observacion = 'Tardanza justificada: comision de servicio autorizada por Direccion';
  });

  return marcaciones;
}

async function registrarSincronizaciones() {
  const ahora = Date.now();
  const logs = [
    { terminal_id: 'TERM-001', horasAtras: 30, status: 'success', records_processed: 42, error_message: '[demo-feria] Sincronizacion automatica' },
    { terminal_id: 'demo-feria-term-centro', horasAtras: 26, status: 'success', records_processed: 18, error_message: '[demo-feria] Sincronizacion automatica' },
    { terminal_id: 'demo-feria-term-centro', horasAtras: 20, status: 'error', records_processed: 0, error_message: '[demo-feria] Sin conexion con el servidor central: las marcaciones quedaron en cola local' },
    { terminal_id: 'demo-feria-term-centro', horasAtras: 19, status: 'success', records_processed: 23, error_message: '[demo-feria] Cola offline enviada al recuperar la conexion' },
    { terminal_id: 'TERM-001', horasAtras: 2, status: 'success', records_processed: 37, error_message: '[demo-feria] Sincronizacion automatica' },
  ];
  await prisma.syncLog.createMany({
    data: logs.map(({ horasAtras, ...log }) => ({ ...log, sync_at: new Date(ahora - horasAtras * 3600_000) })),
  });
}

async function main() {
  await prisma.$connect();
  await limpiarDemo();
  if (SOLO_LIMPIAR) return;

  const roleIds = await asegurarCatalogos();

  // Cuentas de acceso del sistema (no se tocan si ya existen).
  const password = await bcrypt.hash(process.env.SEED_ADMIN_PASSWORD?.trim() || 'admin123', 10);
  for (const cuenta of [
    { username: 'admin', email: 'admin.asistencia@infounsa.local', nombre: 'Administrador', role: 'administrador' },
    { username: 'operador_ast', email: 'operador.asistencia@infounsa.local', nombre: 'Operador', role: 'operador' },
  ]) {
    await prisma.usuario.upsert({
      where: { username: cuenta.username },
      update: {},
      create: {
        username: cuenta.username,
        email: cuenta.email,
        password,
        nombres: cuenta.nombre,
        full_name: cuenta.nombre,
        nombre_completo: cuenta.nombre,
        status: 'activo',
        estado: true,
        role_id: roleIds.get(cuenta.role),
        sede_id: SEDE_PRINCIPAL.id,
      },
    });
  }

  const ids = await crearPersonal(roleIds.get('usuario')!);
  const marcaciones = generarMarcaciones(ids);
  await prisma.asistencia.createMany({
    data: marcaciones.map((m) => ({ ...m, sync_status: 'sincronizado' })),
  });
  await registrarSincronizaciones();

  const hoy = hoyEnLima();
  const deHoy = marcaciones.filter((m) => m.id_operacion_local.includes(`-${hoy}-`)).length;
  console.log(`Demo de Asistencia lista: ${ids.size} trabajadores, ${marcaciones.length} marcaciones (${deHoy} de hoy, ${hoy}).`);
  const enVivo = DNI_EN_VIVO.map((dni) => {
    const p = PERSONAL.find((x) => x.dni === dni);
    return p ? `${dni} (${p.nombres} ${p.paterno})` : dni;
  });
  console.log(`DNI reservados para marcar ENTRADA en vivo (sin marcas hoy): ${enVivo.join(', ')}.`);
  console.log('Con cualquier otro DNI de la demo (90000101, 90000204, ...) el kiosco registra su SALIDA, porque ya entraron hoy.');
}

main()
  .catch((error) => {
    console.error('Fallo el seed de demo de Asistencia:', error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
