/**
 * Pasa los alumnos anónimos del seed (`X-<curso>-<sección>-NNN`) al formato real de código de
 * alumno: 8 dígitos que empiezan con 2 (como 23200100), para que un «Reporte de alumnos
 * matriculados» en PDF pueda traerlos y la importación los reconozca en lugar de crearlos de nuevo.
 *
 * Cada anónimo conserva su id y sus matrículas: solo cambian su código, su nombre y su correo.
 *
 * - Código:  `2d205NNN`, con `d` y `NNN` por orden del código anterior (20205001, 20205002, …).
 *            El tramo `205` no lo usa ningún alumno real (los reales son `…200…`).
 * - Nombre:  «Alumno Anónimo 0001».
 * - Correo:  alumno.anonimo.0001@unmsm.edu.pe (institucional, como pide la importación).
 *
 * Por defecto NO escribe: muestra qué haría. Para aplicar, `--aplicar`.
 *
 * Uso (desde backend/):
 *   DATABASE_URL=<base> npx tsx scripts/normalizarAnonimos.ts            # solo muestra
 *   DATABASE_URL=<base> npx tsx scripts/normalizarAnonimos.ts --aplicar  # escribe
 */
import { PrismaClient } from '@prisma/client';

/** Código nuevo del anónimo número `n` (1, 2, 3…): 20205001 … 20205999, 21205001 … */
export function codigoAnonimo(n: number): string {
  const decena = Math.floor((n - 1) / 999);
  const consecutivo = ((n - 1) % 999) + 1;
  return `2${decena}205${String(consecutivo).padStart(3, '0')}`;
}
export const nombreAnonimo = (n: number) => `Alumno Anónimo ${String(n).padStart(4, '0')}`;
export const correoAnonimo = (n: number) =>
  `alumno.anonimo.${String(n).padStart(4, '0')}@unmsm.edu.pe`;

async function main() {
  const aplicar = process.argv.includes('--aplicar');
  const prisma = new PrismaClient();
  try {
    const destino = (process.env.DATABASE_URL ?? '').replace(/\/\/[^@]*@/, '//***@').split('?')[0];
    console.log(`Base: ${destino}`);
    const anonimos = await prisma.alumno.findMany({
      where: { codigo: { startsWith: 'X-' } },
      select: { id: true, codigo: true },
      orderBy: { codigo: 'asc' },
    });
    console.log(`Anónimos con código «X-…»: ${anonimos.length}`);
    if (anonimos.length === 0) {
      console.log('Nada que cambiar.');
      return;
    }
    if (Math.floor((anonimos.length - 1) / 999) > 6) {
      throw new Error('Hay demasiados anónimos para el tramo de códigos 20205xxx–26205xxx');
    }
    const nuevos = anonimos.map((_, i) => codigoAnonimo(i + 1));
    const ocupados = await prisma.alumno.findMany({
      where: {
        OR: [
          { codigo: { in: nuevos } },
          { correo: { in: anonimos.map((_, i) => correoAnonimo(i + 1)) } },
        ],
      },
      select: { codigo: true, correo: true },
    });
    if (ocupados.length > 0) {
      throw new Error(
        `Los códigos o correos nuevos ya están en uso (${ocupados.length}): ${JSON.stringify(ocupados.slice(0, 3))}`,
      );
    }
    console.log(
      `Ejemplo: ${anonimos[0].codigo} → ${codigoAnonimo(1)} · ${nombreAnonimo(1)} · ${correoAnonimo(1)}`,
    );
    console.log(
      `Último:  ${anonimos[anonimos.length - 1].codigo} → ${codigoAnonimo(anonimos.length)}`,
    );
    if (!aplicar) {
      console.log('Sin cambios (falta --aplicar).');
      return;
    }
    const viejos = anonimos.map((a) => a.codigo);
    const nombres = anonimos.map((_, i) => nombreAnonimo(i + 1));
    const correos = anonimos.map((_, i) => correoAnonimo(i + 1));
    const total = await prisma.$executeRaw`
      UPDATE alumnos AS a
      SET codigo = v.codigo, nombre = v.nombre, correo = v.correo
      FROM (
        SELECT unnest(${viejos}::text[]) AS viejo, unnest(${nuevos}::text[]) AS codigo,
               unnest(${nombres}::text[]) AS nombre, unnest(${correos}::text[]) AS correo
      ) AS v
      WHERE a.codigo = v.viejo`;
    console.log(`Alumnos actualizados: ${total}`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) void main();
