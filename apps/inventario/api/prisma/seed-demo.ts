/**
 * Datos de ejemplo para la demostracion en la Feria de Proyectos.
 *
 * Carga un catalogo de bienes e insumos, areas de la institucion y un historial de entradas y salidas
 * de las ultimas semanas, con algunos articulos bajo el stock minimo para mostrar las alertas.
 *
 * Uso (desde apps/inventario/api, con DATABASE_URL o INVENTARIO_DATABASE_URL definido):
 *   pnpm run db:seed:demo              -> borra los datos de demo anteriores y los vuelve a generar
 *   pnpm run db:seed:demo:limpiar  -> solo borra los datos de demo
 *
 * Todo lo que crea este script se identifica por:
 *   - articulos con codigo de barras que empieza por 2090 (prefijo de uso interno, no asignado a productos)
 *   - movimientos con id_operacion_local que empieza por "demo-feria-"
 * Las categorias y areas se reutilizan si ya existen y no se borran al limpiar.
 *
 * Los codigos de barras son EAN-13 validos, asi que pueden imprimirse y escanearse durante la exposicion.
 */
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';
import { PrismaClient } from '../src/generated/prisma/client';
import { getMysqlConnectionOptions } from '../src/config/mysql-connection';

dotenv.config();

if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
  throw new Error('El seed de demo esta deshabilitado en produccion. Usa ALLOW_DEMO_SEED=true solo en un entorno de demostracion.');
}

const rawConnectionString = process.env.DATABASE_URL || process.env.INVENTARIO_DATABASE_URL;
if (!rawConnectionString?.trim()) {
  throw new Error('DATABASE_URL o INVENTARIO_DATABASE_URL es requerido para el seed de demo de Inventario.');
}

const prisma = new PrismaClient({ adapter: new PrismaMariaDb(getMysqlConnectionOptions(rawConnectionString)) });

const DEMO_PREFIX = 'demo-feria-';
const BARCODE_PREFIX = '2090';
const DIAS_DE_HISTORIAL = Number(process.env.DEMO_DIAS || 30);
const SOLO_LIMPIAR = process.argv.includes('--limpiar');

const CATEGORIAS = [
  { name: 'Equipos de computo', description: 'Equipos y perifericos para oficinas y laboratorios.' },
  { name: 'Material de oficina', description: 'Utiles y consumibles administrativos.' },
  { name: 'Limpieza', description: 'Insumos para mantenimiento de sedes.' },
  { name: 'Consumibles de impresion', description: 'Toner, tinta y papel para impresoras.' },
  { name: 'Mobiliario', description: 'Muebles y enseres de aulas y oficinas.' },
];

const AREAS = [
  { name: 'Dirección', responsable: 'Director General' },
  { name: 'Administración', responsable: 'Jefe de Administración' },
  { name: 'Biblioteca', responsable: 'Encargado de Biblioteca' },
  { name: 'Laboratorio A', responsable: 'Coordinador Laboratorio A' },
  { name: 'Laboratorio B', responsable: 'Coordinador Laboratorio B' },
  { name: 'Aulas', responsable: 'Supervisor de Aulas' },
  { name: 'Departamento de Desarrollo', responsable: 'Jefe de Desarrollo' },
  { name: 'Mesa de Partes', responsable: 'Encargado de Mesa de Partes' },
];

type ArticuloDemo = {
  name: string;
  description: string;
  unit: string;
  category: string;
  min_stock: number;
  /** Cantidad con la que se abrio el almacen al inicio del historial. */
  inicial: number;
  /** Rango de cantidad por salida. */
  salida: [number, number];
  /** Probabilidad diaria de que haya una salida. */
  rotacion: number;
  /** Areas que suelen pedir este articulo (nombres de AREAS). */
  areas: string[];
  /** Reposicion: cada cuantos dias llega una compra y cuanto trae (0 = sin reposicion). */
  reposicion?: { cada: number; cantidad: number };
};

const LABS = ['Laboratorio A', 'Laboratorio B'];
const OFICINAS = ['Dirección', 'Administración', 'Mesa de Partes', 'Departamento de Desarrollo'];
const TODAS = AREAS.map((a) => a.name);

const ARTICULOS: ArticuloDemo[] = [
  // Equipos de computo
  { name: 'Laptop Lenovo ThinkPad E14', description: 'Core i5, 16 GB RAM, 512 GB SSD', unit: 'unidad', category: 'Equipos de computo', min_stock: 2, inicial: 12, salida: [1, 2], rotacion: 0.12, areas: [...LABS, 'Departamento de Desarrollo'] },
  { name: 'Monitor LED 24" Full HD', description: 'Monitor IPS de 24 pulgadas con entrada HDMI', unit: 'unidad', category: 'Equipos de computo', min_stock: 3, inicial: 15, salida: [1, 2], rotacion: 0.12, areas: [...LABS, ...OFICINAS] },
  { name: 'Teclado USB en espanol', description: 'Teclado alambrico distribucion latinoamericana', unit: 'unidad', category: 'Equipos de computo', min_stock: 5, inicial: 30, salida: [1, 4], rotacion: 0.2, areas: [...LABS, 'Aulas'], reposicion: { cada: 15, cantidad: 10 } },
  { name: 'Mouse optico USB', description: 'Mouse alambrico 1000 dpi', unit: 'unidad', category: 'Equipos de computo', min_stock: 5, inicial: 25, salida: [1, 4], rotacion: 0.25, areas: [...LABS, 'Aulas'] },
  { name: 'Proyector multimedia 3500 lm', description: 'Proyector para aulas con control remoto', unit: 'unidad', category: 'Equipos de computo', min_stock: 1, inicial: 4, salida: [1, 1], rotacion: 0.06, areas: ['Aulas', 'Biblioteca'] },
  { name: 'Cable HDMI 3 m', description: 'Cable HDMI 2.0 de 3 metros', unit: 'unidad', category: 'Equipos de computo', min_stock: 6, inicial: 20, salida: [1, 3], rotacion: 0.2, areas: ['Aulas', ...LABS] },
  { name: 'Memoria USB 32 GB', description: 'USB 3.0 para traslado de archivos', unit: 'unidad', category: 'Equipos de computo', min_stock: 5, inicial: 18, salida: [1, 3], rotacion: 0.22, areas: OFICINAS },
  // Material de oficina
  { name: 'Papel bond A4 75 g', description: 'Paquete de 500 hojas', unit: 'paquete', category: 'Material de oficina', min_stock: 20, inicial: 80, salida: [2, 8], rotacion: 0.6, areas: TODAS, reposicion: { cada: 10, cantidad: 40 } },
  { name: 'Lapicero azul punta fina', description: 'Caja de 50 unidades', unit: 'caja', category: 'Material de oficina', min_stock: 4, inicial: 15, salida: [1, 2], rotacion: 0.3, areas: [...OFICINAS, 'Aulas'] },
  { name: 'Folder manila A4', description: 'Paquete de 100 folders', unit: 'paquete', category: 'Material de oficina', min_stock: 5, inicial: 20, salida: [1, 3], rotacion: 0.3, areas: ['Mesa de Partes', 'Administración', 'Dirección'] },
  { name: 'Archivador de palanca lomo ancho', description: 'Archivador tamano oficio', unit: 'unidad', category: 'Material de oficina', min_stock: 10, inicial: 40, salida: [2, 6], rotacion: 0.3, areas: ['Mesa de Partes', 'Administración'] },
  { name: 'Plumon para pizarra acrilica', description: 'Caja de 12 plumones de colores', unit: 'caja', category: 'Material de oficina', min_stock: 6, inicial: 18, salida: [1, 3], rotacion: 0.45, areas: ['Aulas', ...LABS] },
  { name: 'Engrapador metalico', description: 'Engrapador para 25 hojas', unit: 'unidad', category: 'Material de oficina', min_stock: 3, inicial: 10, salida: [1, 1], rotacion: 0.08, areas: OFICINAS },
  { name: 'Cinta de embalaje transparente', description: 'Rollo de 2 pulgadas x 100 yardas', unit: 'rollo', category: 'Material de oficina', min_stock: 5, inicial: 12, salida: [1, 2], rotacion: 0.2, areas: ['Mesa de Partes', 'Administración'] },
  // Consumibles de impresion
  { name: 'Toner HP 85A', description: 'Cartucho de toner negro para LaserJet', unit: 'unidad', category: 'Consumibles de impresion', min_stock: 3, inicial: 8, salida: [1, 1], rotacion: 0.25, areas: OFICINAS },
  { name: 'Tinta Epson 544 negra', description: 'Botella de 65 ml para EcoTank', unit: 'botella', category: 'Consumibles de impresion', min_stock: 4, inicial: 12, salida: [1, 2], rotacion: 0.2, areas: ['Biblioteca', 'Mesa de Partes'], reposicion: { cada: 14, cantidad: 6 } },
  { name: 'Papel fotografico A4', description: 'Paquete de 20 hojas glossy', unit: 'paquete', category: 'Consumibles de impresion', min_stock: 2, inicial: 6, salida: [1, 1], rotacion: 0.05, areas: ['Dirección'] },
  // Limpieza
  { name: 'Alcohol en gel 1 L', description: 'Alcohol en gel al 70 % con dosificador', unit: 'unidad', category: 'Limpieza', min_stock: 10, inicial: 30, salida: [2, 4], rotacion: 0.4, areas: TODAS, reposicion: { cada: 12, cantidad: 15 } },
  { name: 'Desinfectante multiusos', description: 'Galon de desinfectante aroma lavanda', unit: 'galon', category: 'Limpieza', min_stock: 5, inicial: 14, salida: [1, 2], rotacion: 0.4, areas: ['Aulas', 'Biblioteca', ...LABS] },
  { name: 'Papel higienico industrial', description: 'Paquete de 4 rollos de 250 m', unit: 'paquete', category: 'Limpieza', min_stock: 8, inicial: 40, salida: [2, 5], rotacion: 0.55, areas: ['Aulas', 'Administración'], reposicion: { cada: 10, cantidad: 20 } },
  { name: 'Bolsas de basura 140 L', description: 'Paquete de 50 bolsas negras', unit: 'paquete', category: 'Limpieza', min_stock: 4, inicial: 10, salida: [1, 2], rotacion: 0.3, areas: ['Aulas', 'Administración'] },
  { name: 'Jabon liquido para manos', description: 'Galon de jabon antibacterial', unit: 'galon', category: 'Limpieza', min_stock: 4, inicial: 9, salida: [1, 1], rotacion: 0.3, areas: ['Aulas', 'Administración', 'Biblioteca'] },
  // Mobiliario
  { name: 'Silla ergonomica de oficina', description: 'Silla giratoria con soporte lumbar', unit: 'unidad', category: 'Mobiliario', min_stock: 2, inicial: 10, salida: [1, 2], rotacion: 0.06, areas: OFICINAS },
  { name: 'Carpeta unipersonal', description: 'Carpeta de estudiante con tablero de melamina', unit: 'unidad', category: 'Mobiliario', min_stock: 5, inicial: 35, salida: [2, 5], rotacion: 0.08, areas: ['Aulas'] },
  { name: 'Pizarra acrilica 120 x 90', description: 'Pizarra blanca con marco de aluminio', unit: 'unidad', category: 'Mobiliario', min_stock: 1, inicial: 4, salida: [1, 1], rotacion: 0.04, areas: ['Aulas', ...LABS] },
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

function hoyEnLima(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function horaLima(fecha: string, minutos: number): Date {
  const hh = String(Math.floor(minutos / 60)).padStart(2, '0');
  const mm = String(minutos % 60).padStart(2, '0');
  return new Date(`${fecha}T${hh}:${mm}:00-05:00`);
}

/** EAN-13 con digito verificador, a partir de 12 digitos. */
function ean13(base12: string): string {
  const suma = base12.split('').reduce((acc, d, i) => acc + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return base12 + String((10 - (suma % 10)) % 10);
}

function codigoDeBarras(indice: number) {
  return ean13(`${BARCODE_PREFIX}${String(indice + 1).padStart(8, '0')}`);
}

async function limpiarDemo() {
  const movimientos = await prisma.inventoryMovement.deleteMany({ where: { id_operacion_local: { startsWith: DEMO_PREFIX } } });
  // Los movimientos y alertas de articulos demo se eliminan en cascada.
  const articulos = await prisma.inventoryItem.deleteMany({ where: { barcode: { startsWith: BARCODE_PREFIX } } });
  const auditoria = await prisma.auditLog.deleteMany({ where: { action: { startsWith: 'DEMO_' } } });
  console.log(`Datos de demo eliminados: ${movimientos.count} movimientos, ${articulos.count} articulos, ${auditoria.count} registros de auditoria.`);
}

async function asegurarUsuarios() {
  const password = await bcrypt.hash(process.env.SEED_ADMIN_PASSWORD?.trim() || 'admin123', 10);
  const cuentas = [
    { username: 'admin', email: 'admin.inventario@infounsa.local', full_name: 'Administrador', role: 'administrador' },
    { username: 'almacenero', email: 'almacenero@infounsa.local', full_name: 'Almacenero', role: 'operador' },
  ];
  const ids: number[] = [];
  for (const cuenta of cuentas) {
    const user = await prisma.user.upsert({
      where: { username: cuenta.username },
      update: {},
      create: { ...cuenta, password, status: 'activo' },
    });
    ids.push(user.id);
  }
  return { adminId: ids[0], almaceneroId: ids[1] };
}

async function main() {
  await prisma.$connect();
  await limpiarDemo();
  if (SOLO_LIMPIAR) return;

  const { adminId, almaceneroId } = await asegurarUsuarios();

  const categoriaIds = new Map<string, number>();
  for (const categoria of CATEGORIAS) {
    const saved = await prisma.category.upsert({ where: { name: categoria.name }, update: {}, create: categoria });
    categoriaIds.set(categoria.name, saved.id);
  }

  const areas = new Map<string, { id: number; responsable: string }>();
  for (const area of AREAS) {
    const saved = await prisma.area.upsert({ where: { name: area.name }, update: {}, create: area });
    areas.set(area.name, { id: saved.id, responsable: saved.responsable });
  }

  const hoy = hoyEnLima();
  const ahora = new Date();
  const aleatorio = crearAleatorio(Number(hoy.replace(/-/g, '')) + 7);
  const inicio = sumarDias(hoy, -(DIAS_DE_HISTORIAL - 1));
  const entre = (min: number, max: number) => min + Math.floor(aleatorio() * (max - min + 1));

  let totalMovimientos = 0;
  const bajoMinimo: string[] = [];

  for (const [indice, articulo] of ARTICULOS.entries()) {
    const movimientos: {
      type: 'entrada' | 'salida';
      quantity: number;
      user_id: number;
      area_id: number | null;
      destinatario_name: string | null;
      registered_at: Date;
      observations: string;
    }[] = [];

    let stock = articulo.inicial;
    movimientos.push({
      type: 'entrada',
      quantity: articulo.inicial,
      user_id: adminId,
      area_id: null,
      destinatario_name: null,
      registered_at: horaLima(inicio, entre(8 * 60, 9 * 60)),
      observations: 'Inventario inicial del almacen',
    });

    // El historial termina ayer: asi el stock y las alertas no dependen de la hora en que se carga la demo,
    // y los movimientos de "hoy" son solo los que se registran en vivo durante la exposicion.
    for (let offset = DIAS_DE_HISTORIAL - 2; offset >= 1; offset--) {
      const fecha = sumarDias(hoy, -offset);
      const dia = new Date(`${fecha}T12:00:00Z`).getUTCDay();
      if (dia === 0) continue;
      const diaNumero = DIAS_DE_HISTORIAL - 1 - offset;

      if (articulo.reposicion && diaNumero > 0 && diaNumero % articulo.reposicion.cada === 0) {
        const llegada = horaLima(fecha, entre(9 * 60, 11 * 60));
        if (llegada <= ahora) {
          stock += articulo.reposicion.cantidad;
          movimientos.push({
            type: 'entrada',
            quantity: articulo.reposicion.cantidad,
            user_id: almaceneroId,
            area_id: null,
            destinatario_name: null,
            registered_at: llegada,
            observations: `Ingreso por compra - Orden de compra N.° OC-${fecha.slice(2, 4)}${String(indice + 1).padStart(2, '0')}${String(diaNumero).padStart(2, '0')}`,
          });
        }
      }

      if (dia === 6 || aleatorio() >= articulo.rotacion) continue;
      const cantidad = Math.min(entre(articulo.salida[0], articulo.salida[1]), stock);
      if (cantidad <= 0) continue;
      const salidaEn = horaLima(fecha, entre(9 * 60, 17 * 60));
      if (salidaEn > ahora) continue;

      const nombreArea = articulo.areas[Math.floor(aleatorio() * articulo.areas.length)];
      const area = areas.get(nombreArea)!;
      stock -= cantidad;
      movimientos.push({
        type: 'salida',
        quantity: cantidad,
        user_id: aleatorio() < 0.75 ? almaceneroId : adminId,
        area_id: area.id,
        destinatario_name: `${nombreArea} - ${area.responsable}`,
        registered_at: salidaEn,
        observations: `Entrega a ${nombreArea}`,
      });
    }

    const item = await prisma.inventoryItem.create({
      data: {
        barcode: codigoDeBarras(indice),
        name: articulo.name,
        description: articulo.description,
        quantity: stock,
        min_stock: articulo.min_stock,
        unit: articulo.unit,
        category_id: categoriaIds.get(articulo.category),
        sede_id: 1,
        status: 'activo',
      },
    });

    await prisma.inventoryMovement.createMany({
      data: movimientos.map((m, n) => ({
        ...m,
        item_id: item.id,
        id_operacion_local: `${DEMO_PREFIX}inv-${item.barcode}-${String(n + 1).padStart(3, '0')}`,
        sync_status: 'sincronizado',
      })),
    });
    totalMovimientos += movimientos.length;

    if (stock < articulo.min_stock) {
      bajoMinimo.push(`${articulo.name} (${stock}/${articulo.min_stock})`);
      const ultimaSalida = movimientos.filter((m) => m.type === 'salida').at(-1)?.registered_at ?? ahora;
      await prisma.alert.create({ data: { item_id: item.id, triggered_at: ultimaSalida } });
    }
  }

  // Si ningun articulo quedo bajo el minimo, se fuerza uno para que la alerta se vea en la demo.
  if (bajoMinimo.length === 0) {
    const item = await prisma.inventoryItem.findUniqueOrThrow({ where: { barcode: codigoDeBarras(21) } });
    await prisma.inventoryItem.update({ where: { id: item.id }, data: { quantity: 2 } });
    await prisma.alert.create({ data: { item_id: item.id, triggered_at: ahora } });
    bajoMinimo.push(`${item.name} (2/${item.min_stock})`);
  }

  await prisma.auditLog.createMany({
    data: [
      { user_id: adminId, action: 'DEMO_CARGA_INICIAL', details: 'Carga inicial del catalogo de almacen', created_at: horaLima(inicio, 8 * 60) },
      { user_id: almaceneroId, action: 'DEMO_INVENTARIO_FISICO', details: 'Conteo fisico semanal sin diferencias', created_at: horaLima(sumarDias(hoy, -7), 17 * 60) },
    ],
  });

  console.log(`Demo de Inventario lista: ${ARTICULOS.length} articulos, ${totalMovimientos} movimientos en ${DIAS_DE_HISTORIAL} dias.`);
  console.log(`Articulos bajo el stock minimo (alertas): ${bajoMinimo.join(', ')}.`);
  console.log(`Codigos de barras para escanear: ${codigoDeBarras(0)} (${ARTICULOS[0].name}), ${codigoDeBarras(7)} (${ARTICULOS[7].name}).`);
}

main()
  .catch((error) => {
    console.error('Fallo el seed de demo de Inventario:', error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
