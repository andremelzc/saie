/**
 * seed.ts — Issue #219: Script de seed
 *
 * Carga la base desde el Excel `prisma/data/seed-plantilla.xlsx` (espacios, contigüidades,
 * docentes, cursos, secciones, horarios, alumnos y matrículas). No hay datos sintéticos:
 * lo que no esté en el Excel no existe en la base.
 *
 * - Valida TODO el archivo antes de tocar la base; si hay errores los lista (hoja y fila) y sale.
 * - Es idempotente (upsert): correrlo dos veces no duplica registros.
 * - Las cuentas de alumnos y docentes usan el código como usuario y una clave inicial aleatoria,
 *   igual que la importación (F-04). Las cuentas nuevas se escriben en `credenciales-demo.csv`
 *   (ignorado por git); las que ya existían conservan su clave.
 *
 * Uso:
 *   npm run prisma:seed
 *
 * Variables de entorno opcionales:
 *   SEED_ARCHIVO=ruta/al/archivo.xlsx   → usa otro Excel
 *   SEED_SOLO_VALIDAR=1 (o --validar,   → lee y valida el Excel sin conectarse a la base
 *   como en npm run seed:validar)
 *                                         (sin el Excel, valida solo los CSV de software)
 *
 * F-12: el software de los laboratorios y el que pide cada sección sale de
 * `prisma/data/software-laboratorios.csv` y `software-secciones.csv` (versionados; sacados de la
 * base real, sin datos personales), no de las columnas de software del Excel.
 */

import fs from 'fs';
import path from 'path';
import bcrypt from 'bcrypt';
import { PrismaClient, RolCuenta } from '@prisma/client';
import {
  calcularAnonimos,
  cargarPlantilla,
  leerPlantilla,
  validarCsvSoftware,
} from '../src/services/plantilla.seed';
import { vincularJefaturaConLaboratorios } from '../src/services/responsables.service';

const prisma = new PrismaClient();

const RUTA_EXCEL = process.env.SEED_ARCHIVO
  ? path.resolve(process.env.SEED_ARCHIVO)
  : path.resolve(__dirname, 'data', 'seed-plantilla.xlsx');
const SOLO_VALIDAR =
  process.env.SEED_SOLO_VALIDAR === '1' || process.argv.includes('--validar');
const ARCHIVOS_SOFTWARE = {
  laboratorios: path.resolve(__dirname, 'data', 'software-laboratorios.csv'),
  secciones: path.resolve(__dirname, 'data', 'software-secciones.csv'),
};
const RUTA_CREDENCIALES = path.resolve(__dirname, '..', 'credenciales-demo.csv');

/** F-04: CSV con las claves iniciales de las cuentas nuevas (mismo mecanismo que producción). */
function escribirCredenciales(
  credenciales: { codigo: string; nombre: string; rol: string; claveInicial: string }[],
): void {
  const campo = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const filas = credenciales.map((c) =>
    [c.rol, c.codigo, c.nombre, c.claveInicial].map(campo).join(','),
  );
  fs.writeFileSync(RUTA_CREDENCIALES, ['rol,usuario,nombre,clave_inicial', ...filas].join('\n') + '\n');
}

// ============================================================
// CUENTAS DE SISTEMA
// ============================================================

const CUENTAS_SISTEMA = [
  {
    usuarioLogin: 'coordinacion',
    clave: 'saie-coord-2026',
    rol: RolCuenta.COORDINACION_ACADEMICA,
  },
  {
    usuarioLogin: 'jefatura',
    clave: 'saie-jef-2026',
    rol: RolCuenta.JEFATURA_LABORATORIOS,
  },
] as const;

async function main() {
  console.log('🌱 SAIE Seed');
  console.log('=========================================');
  console.log(`Archivo: ${RUTA_EXCEL}`);
  console.log('');

  // F-12: la CI no tiene el Excel (no está en git); ahí se validan solo los CSV de software.
  if (SOLO_VALIDAR && !fs.existsSync(RUTA_EXCEL)) {
    console.warn('  ⚠️  No está el Excel: se validan solo los CSV de software.');
    const erroresCsv = validarCsvSoftware(ARCHIVOS_SOFTWARE);
    for (const e of erroresCsv) console.error(`  ❌ ${e}`);
    if (erroresCsv.length > 0) process.exit(1);
    console.log('✅ CSV de software correctos (no se tocó la base).');
    return;
  }

  // PASO 0: leer y validar el Excel (no toca la base)
  const { datos, errores, avisos } = await leerPlantilla(RUTA_EXCEL, {
    software: ARCHIVOS_SOFTWARE,
  });

  for (const a of avisos) console.warn(`  ⚠️  ${a}`);
  if (avisos.length > 0) console.log('');

  if (errores.length > 0) {
    console.error(`❌ El Excel tiene ${errores.length} error(es). No se cargó nada:`);
    for (const e of errores.slice(0, 50)) console.error(`   • ${e}`);
    if (errores.length > 50) console.error(`   … y ${errores.length - 50} más`);
    process.exit(1);
  }

  const anonimos = calcularAnonimos(datos).reduce((suma, g) => suma + g.cantidad, 0);
  console.log('📄 Contenido del Excel (validado):');
  console.log(`   Espacios:     ${datos.espacios.length} (${datos.espacios.filter((e) => e.habilitado === false).length} deshabilitados)`);
  console.log(`   Contiguos:    ${datos.contiguos.length} pares`);
  console.log(`   Docentes:     ${datos.docentes.length}`);
  console.log(`   Secciones:    ${datos.secciones.length}`);
  console.log(`   Horarios:     ${datos.horarios.length}`);
  console.log(`   Alumnos reales: ${datos.alumnos.length} (${datos.matriculas.length} matrículas)`);
  console.log(`   Matriculados anónimos a generar: ${anonimos}`);
  console.log('');

  if (SOLO_VALIDAR) {
    console.log('✅ Validación correcta (SEED_SOLO_VALIDAR=1: no se tocó la base).');
    return;
  }

  // PASO 1: cuentas de sistema
  console.log('[0/6] Cuentas de sistema...');
  for (const c of CUENTAS_SISTEMA) {
    const claveHash = await bcrypt.hash(c.clave, 10);
    await prisma.cuenta.upsert({
      where: { usuarioLogin: c.usuarioLogin },
      update: {},
      create: { rol: c.rol, usuarioLogin: c.usuarioLogin, claveHash, debeCambiarClave: false },
    });
    console.log(`     ✅ ${c.usuarioLogin} (${c.rol})`);
  }

  // PASOS 2-6: todo lo que viene del Excel
  const resumen = await cargarPlantilla(prisma, datos, (m) => console.log(m));

  // Issue 4.59: Jefatura es responsable de todos los laboratorios.
  const vinculos = await vincularJefaturaConLaboratorios(prisma);
  console.log(`  ✅ Jefatura a cargo de los laboratorios (${vinculos} vínculo(s) nuevo(s))`);

  if (resumen.erroresImportadores.length > 0) {
    console.warn(`  ⚠️  ${resumen.erroresImportadores.length} error(es) al importar:`);
    for (const e of resumen.erroresImportadores.slice(0, 30)) console.warn(`     • ${e}`);
  }

  console.log('');
  console.log('  📋 CARGADO');
  console.log('  ─────────────────────────────────────────');
  console.log(`  Espacios: ${resumen.espacios} · Contigüidades: ${resumen.contiguedades}`);
  console.log(`  Docentes: ${resumen.docentes} · Secciones: ${resumen.secciones} · Horarios: ${resumen.horarios}`);
  console.log(`  Alumnos reales: ${resumen.alumnosReales} (${resumen.matriculasReales} matrículas)`);
  console.log(`  Anónimos: ${resumen.alumnosAnonimos} alumnos (${resumen.matriculasAnonimas} matrículas)`);
  console.log('');
  console.log('  🔑 Credenciales (usuario / clave):');
  console.log('     coordinacion / saie-coord-2026   (administrador)');
  if (resumen.credenciales.length > 0) {
    escribirCredenciales(resumen.credenciales);
    console.log(
      `     Docentes y alumnos: ${resumen.credenciales.length} cuenta(s) nueva(s) con clave aleatoria en ${RUTA_CREDENCIALES}`,
    );
    console.log('     (ignorado por git; el primer ingreso obliga a cambiar la clave)');
  } else {
    console.log('     Docentes y alumnos: no se creó ninguna cuenta nueva; conservan su clave.');
    console.log(`     Sus claves iniciales están en ${RUTA_CREDENCIALES} de la primera carga,`);
    console.log('     o restablécelas en Claves y contraseñas.');
  }
  console.log('');
  console.log('  ▶ Siguiente paso: POST /api/v1/asignaciones/batch { "periodo": "2026-2" }');
  console.log('=========================================');
  console.log('✅ Seed completado.');
}

main()
  .catch((e) => {
    console.error('❌ Error durante el seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
