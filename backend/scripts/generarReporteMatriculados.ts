/**
 * §8.6 A — Genera un “Reporte de alumnos matriculados por asignatura” de EJEMPLO, con el formato
 * que SAIE propone mientras no haya un ejemplo real del SUM.
 *
 * Toma las secciones y el número de matriculados de un “Reporte de Programación de Asignaturas”
 * real y crea alumnos ficticios hasta completar cada sección: nombres armados al azar con nombres y
 * apellidos comunes, códigos de 8 dígitos con un tramo que no usa ningún alumno real (`AA205NNN`) y
 * su correo institucional. Así el ejemplo cuadra con el primer reporte y se puede probar la carga
 * completa: programación y luego matrículas.
 *
 * Uso (desde backend/):
 *   DATABASE_URL=postgresql://x@localhost:1/x npx tsx scripts/generarReporteMatriculados.ts \
 *     "<reporte de programación>.pdf" ../demo/2026-2/reporte_matriculados_ejemplo.pdf
 *
 * El reporte de programación no se guarda ni se copia: solo se leen el periodo, los cursos, las
 * secciones y cuántos matriculados tiene cada una (no los docentes).
 */
import { createWriteStream, readFileSync } from 'fs';
import { join } from 'path';
import PDFDocument from 'pdfkit';
import { extraerLineas, interpretarReporte, type SeccionSum } from '../src/services/pdfSum.service';

const [, , entrada, salida] = process.argv;
if (!entrada || !salida) {
  console.error('Uso: tsx scripts/generarReporteMatriculados.ts <programación.pdf> <salida.pdf>');
  process.exit(1);
}

// --- Alumnos ficticios ------------------------------------------------------------------------

/** Generador con semilla: el mismo ejemplo cada vez que se corre. */
function azar(semilla: number) {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
const aleatorio = azar(20262);
const elegir = <T>(lista: T[]) => lista[Math.floor(aleatorio() * lista.length)];
function barajar<T>(lista: T[]): T[] {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(aleatorio() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

const NOMBRES = (
  'ANA,LUIS,MARÍA,JOSÉ,CARMEN,JORGE,ROSA,CARLOS,LUCÍA,MIGUEL,SOFÍA,DIEGO,VALERIA,JUAN,CAMILA,' +
  'PEDRO,DANIELA,RENZO,FERNANDA,BRUNO,GABRIELA,SEBASTIÁN,ANDREA,KEVIN,PAOLA,ÁLVARO,XIMENA,' +
  'MATÍAS,CLAUDIA,RODRIGO,NICOLE,FABRIZIO,ALEJANDRA,GONZALO,KARINA,MARCO,ELENA,JHON,MILAGROS,' +
  'ÓSCAR,FLOR,CÉSAR,PATRICIA,ADRIÁN,ESTEFANY,RAÚL,MARIBEL,IVÁN,YESENIA,ÁNGEL,LIZBETH,ERICK'
).split(',');
const APELLIDOS = (
  'QUISPE,FLORES,SÁNCHEZ,RODRÍGUEZ,GARCÍA,ROJAS,HUAMÁN,MENDOZA,CHÁVEZ,TORRES,RAMÍREZ,' +
  'VARGAS,CASTILLO,ESPINOZA,MAMANI,CÁRDENAS,GUTIÉRREZ,DÍAZ,RAMOS,VÁSQUEZ,LÓPEZ,PAREDES,' +
  'SALAZAR,CRUZ,MORALES,REYES,CHUQUI,HUARCAYA,LEÓN,AGUILAR,PALOMINO,CCAHUANA,VILLANUEVA,' +
  'ZEGARRA,ALVARADO,BENITES,CONDORI,ÑAUPARI,OTÁROLA,PEÑA,TICONA,YUPANQUI,ARIAS,MEDINA'
).split(',');

interface Alumno {
  codigo: string;
  /** “APELLIDOS, NOMBRES”, como en las listas del SUM. */
  nombre: string;
  correo: string;
}

const sinTildes = (t: string) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ñ/gi, 'n').toLowerCase();

const correos = new Set<string>();
function alumnoFicticio(codigo: string): Alumno {
  const nombre1 = elegir(NOMBRES);
  const nombre2 = aleatorio() < 0.5 ? elegir(NOMBRES.filter((n) => n !== nombre1)) : '';
  const apellido1 = elegir(APELLIDOS);
  const apellido2 = elegir(APELLIDOS.filter((a) => a !== apellido1));
  // Como el correo de la universidad: nombre.apellido y la inicial del segundo apellido.
  let base = `${sinTildes(nombre1)}.${sinTildes(apellido1)}${sinTildes(apellido2).charAt(0)}`;
  let n = 1;
  while (correos.has(base)) base = `${base.replace(/\d+$/, '')}${++n}`;
  correos.add(base);
  return {
    codigo,
    nombre: `${apellido1} ${apellido2}, ${[nombre1, nombre2].filter(Boolean).join(' ')}`,
    correo: `${base}@unmsm.edu.pe`,
  };
}

// --- Las secciones del reporte de programación -------------------------------------------------

async function main() {
  const reporte = interpretarReporte(await extraerLineas(readFileSync(entrada)));
  const periodo = reporte.periodo ?? '2026-2';

  // Cada ciclo es una promoción: sus alumnos llevan los cursos de su ciclo, uno por curso.
  const porCiclo = new Map<number, SeccionSum[]>();
  for (const s of reporte.secciones) {
    const ciclo = s.ciclo ?? 0;
    porCiclo.set(ciclo, [...(porCiclo.get(ciclo) ?? []), s]);
  }
  const anioActual = Number(periodo.slice(2, 4));
  let consecutivo = 0;
  const listas = new Map<SeccionSum, Alumno[]>();
  for (const [ciclo, secciones] of [...porCiclo].sort((a, b) => a[0] - b[0])) {
    const ingreso = anioActual - Math.floor((Math.max(ciclo, 1) - 1) / 2);
    const porCurso = new Map<string, SeccionSum[]>();
    for (const s of secciones)
      porCurso.set(s.codigoCurso, [...(porCurso.get(s.codigoCurso) ?? []), s]);
    const tamano = Math.max(
      ...[...porCurso.values()].map((g) => g.reduce((t, s) => t + (s.matriculados ?? 0), 0)),
    );
    const promocion = Array.from({ length: tamano }, () =>
      alumnoFicticio(`${ingreso}205${String(++consecutivo).padStart(3, '0')}`),
    );
    for (const grupo of porCurso.values()) {
      const orden = barajar(promocion);
      let i = 0;
      for (const s of grupo) {
        const n = s.matriculados ?? 0;
        listas.set(
          s,
          orden.slice(i, i + n).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
        );
        i += n;
      }
    }
  }

  // --- El PDF, con el formato del “Reporte de Programación de Asignaturas” -------------------
  // Medidas tomadas del reporte real: A4, Helvetica de 8 pt (negrita en rótulos y encabezados),
  // encabezado de tabla gris #C0C0C0, bordes de 0,5 pt, filas de 12 pt y la asignatura en una
  // celda combinada y centrada en vertical. Las coordenadas del reporte tienen el origen abajo; las
  // de pdfkit, arriba: `alto - y`.
  const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true, autoFirstPage: false });
  doc.info.Title = 'Reporte de Alumnos Matriculados por Asignatura';
  doc.pipe(createWriteStream(salida));
  const ALTO = 841.89;
  const NEGRITA = 'Helvetica-Bold';
  const NORMAL = 'Helvetica';
  const TAM = 8;
  const FILA = 12;
  const INTERLINEA = 8;
  const ENCABEZADO = join(__dirname, 'recursos', 'encabezado_sum.png');
  /** Lo más bajo que llega la tabla (y del reporte): debajo va el pie. */
  const PISO = 84;

  /** Texto con su línea base en `y` (coordenadas del reporte). */
  function texto(t: string, x: number, y: number, fuente = NORMAL, tam = TAM, opciones = {}) {
    doc.font(fuente).fontSize(tam).fillColor('#000');
    doc.text(t, x, ALTO - y - tam * 0.718, { lineBreak: false, ...opciones });
  }
  function centrado(t: string, x: number, ancho: number, y: number, fuente = NORMAL) {
    doc.font(fuente).fontSize(TAM);
    texto(t, x + (ancho - doc.widthOfString(t)) / 2, y, fuente);
  }
  function celda(x: number, yArriba: number, ancho: number, alto: number, gris = false) {
    const r = doc.rect(x, ALTO - yArriba, ancho, alto).lineWidth(0.5);
    if (gris) r.fillAndStroke('#C0C0C0', '#000');
    else r.stroke('#000');
  }
  /** Parte un texto en líneas que caben en `ancho`. */
  function lineas(t: string, ancho: number): string[] {
    doc.font(NORMAL).fontSize(TAM);
    const salidaLineas: string[] = [];
    let actual = '';
    for (const palabra of t.split(/\s+/)) {
      const prueba = actual ? `${actual} ${palabra}` : palabra;
      if (doc.widthOfString(prueba) <= ancho || !actual) actual = prueba;
      else {
        salidaLineas.push(actual);
        actual = palabra;
      }
    }
    if (actual) salidaLineas.push(actual);
    return salidaLineas;
  }

  // Columnas: el mismo ancho total y el mismo inicio que la tabla del reporte de programación.
  const X0 = 24.38;
  const COLUMNAS = [
    { titulo: 'Asignatura', ancho: 132.5 },
    { titulo: 'Sec.', ancho: 25 },
    { titulo: 'N°', ancho: 25 },
    { titulo: 'Código', ancho: 45 },
    { titulo: 'Apellidos y Nombres', ancho: 172.5 },
    { titulo: 'Correo Institucional', ancho: 146.25 },
  ];
  const xDe: number[] = [];
  COLUMNAS.reduce((x, c) => {
    xDe.push(x);
    return x + c.ancho;
  }, X0);

  let y = 0; // Borde de arriba de lo siguiente que se dibuja (y del reporte).
  function nuevaPagina(primera: boolean) {
    doc.addPage({ size: 'A4', margin: 0 });
    doc.image(ENCABEZADO, 51, ALTO - 820, { width: 498, height: 82 });
    if (!primera) {
      y = 716 + FILA;
      return;
    }
    doc.font(NEGRITA).fontSize(12);
    const titulo = 'REPORTE DE ALUMNOS MATRICULADOS POR ASIGNATURA';
    texto(titulo, (595.28 - doc.widthOfString(titulo)) / 2, 706, NEGRITA, 12);
    // Quien descarga el reporte: aquí, un usuario de ejemplo (en el real, sus datos).
    const datos: [string, string][] = [
      ['Usuario', 'COORDINACIÓN ACADÉMICA (EJEMPLO)'],
      ['Facultad', '20 - INGENIERÍA DE SISTEMAS E INFORMÁTICA'],
      ['Escuela', '2 - E.P. De Ingeniería De Software'],
      ['Plan', '2023 - Plan De Estudios 2023'],
      ['Periodo Académico', periodo],
      ['Fecha Impresión', 'Tuesday, 01 December de 2026 09:12:45 AM'],
    ];
    datos.forEach(([rotulo, valor], i) => {
      const yLinea = 666 - i * 12;
      texto(rotulo, 98.3, yLinea, NEGRITA);
      texto(':', 205.6, yLinea, NEGRITA);
      texto(valor, 219, yLinea);
    });
    // Como en el reporte real: el ciclo va 48 pt debajo de la última línea de datos.
    y = 666 - (datos.length - 1) * 12 - 35;
  }
  function encabezadoTabla() {
    COLUMNAS.forEach((c, i) => {
      celda(xDe[i], y, c.ancho, FILA, true);
      centrado(c.titulo, xDe[i], c.ancho, y - FILA + 2, NEGRITA);
    });
    y -= FILA;
  }

  /** Un tramo de una sección: la celda combinada de la asignatura y sus alumnos. */
  function tramo(s: SeccionSum, alumnos: Alumno[], desde: number) {
    const rotulo = lineas(`${s.codigoCurso} - ${s.nombreCurso}`, COLUMNAS[0].ancho - 5);
    const alto = Math.max(alumnos.length * FILA, rotulo.length * INTERLINEA + 4);
    const filaAlumno = alto / Math.max(alumnos.length, 1);
    celda(xDe[0], y, COLUMNAS[0].ancho, alto);
    celda(xDe[1], y, COLUMNAS[1].ancho, alto);
    const centro = y - alto / 2;
    rotulo.forEach((l, i) =>
      texto(l, X0 + 2, centro + (rotulo.length - 1) * 4 - 3 - i * INTERLINEA),
    );
    centrado(s.codigoSeccion, xDe[1], COLUMNAS[1].ancho, centro - 3);
    alumnos.forEach((a, i) => {
      const arriba = y - i * filaAlumno;
      for (let c = 2; c < COLUMNAS.length; c++)
        celda(xDe[c], arriba, COLUMNAS[c].ancho, filaAlumno);
      const base = arriba - filaAlumno / 2 - 3;
      centrado(String(desde + i + 1), xDe[2], COLUMNAS[2].ancho, base);
      centrado(a.codigo, xDe[3], COLUMNAS[3].ancho, base);
      // Un nombre o un correo largos se achican para no salirse de su celda.
      doc.font(NORMAL).fontSize(TAM);
      const tamNombre = Math.min(
        TAM,
        (TAM * (COLUMNAS[4].ancho - 6)) / doc.widthOfString(a.nombre),
      );
      texto(a.nombre, xDe[4] + 2, base, NORMAL, tamNombre);
      doc.font(NORMAL).fontSize(TAM);
      const tam = Math.min(TAM, (TAM * (COLUMNAS[5].ancho - 6)) / doc.widthOfString(a.correo));
      texto(a.correo, xDe[5] + 2, base, NORMAL, tam);
    });
    y -= alto;
  }

  nuevaPagina(true);
  let cicloActual: number | null | undefined;
  for (const s of reporte.secciones) {
    const alumnos = listas.get(s) ?? [];
    if (s.ciclo !== cicloActual) {
      cicloActual = s.ciclo;
      // El ciclo, su encabezado de tabla y al menos dos alumnos van juntos.
      if (y - 13 - FILA - 2 * FILA < PISO) nuevaPagina(false);
      y -= 13;
      texto(`CICLO ${s.ciclo ?? '-'}`, 26.4, y + 1, NEGRITA);
      encabezadoTabla();
    }
    let hecho = 0;
    while (hecho < alumnos.length || (hecho === 0 && alumnos.length === 0)) {
      const caben = Math.floor((y - PISO) / FILA);
      if (caben < Math.min(2, alumnos.length - hecho) || caben <= 0) {
        // Como el reporte real: la página siguiente sigue la tabla sin repetir su encabezado.
        nuevaPagina(false);
        continue;
      }
      const parte = alumnos.slice(hecho, hecho + caben);
      tramo(s, parte, hecho);
      hecho += parte.length;
      if (alumnos.length === 0) break;
    }
  }

  const paginas = doc.bufferedPageRange();
  for (let i = 0; i < paginas.count; i++) {
    doc.switchToPage(i);
    doc
      .moveTo(36, ALTO - 72)
      .lineTo(559, ALTO - 72)
      .lineWidth(0.5)
      .stroke('#000');
    texto(`Página ${i + 1}`, 466, 64, NORMAL, 6);
    // Sin el código QR de verificación: este documento no es del SUM y no debe parecer verificable.
    texto('Documento de ejemplo | Datos ficticios para probar SAIE', 51, 44, NEGRITA, 8);
    texto('No es un documento del Sistema Único de Matrícula.', 51, 38, NORMAL, 6);
  }
  doc.end();
  const total = [...listas.values()].reduce((t, l) => t + l.length, 0);
  const distintos = new Set([...listas.values()].flat().map((a) => a.codigo)).size;
  console.log(
    `${periodo}: ${reporte.secciones.length} secciones, ${total} matrículas, ${distintos} alumnos, ${paginas.count} páginas → ${salida}`,
  );
}

void main();
