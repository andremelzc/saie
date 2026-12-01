import { Request, Response } from 'express';
import { prisma } from '../lib/prisma';
import { leerEnvio, prepararTablaXlsx } from '../services/entradaImportacion.service';
import { leerReporteSum } from '../services/pdfSum.service';
import { leerReporteMatriculados } from '../services/pdfMatriculas.service';
import { leerLibroCarga, plantillaLibroCarga } from '../services/libroCarga.service';
import { HttpError, responderError } from '../lib/http';
import {
  iniciarTrabajoImportacion,
  obtenerTrabajoImportacion,
} from '../services/trabajosImportacion';
import { calcularVistaPrevia } from '../services/vistaPreviaImportacion.service';
import { TIPOS_IMPORTACION, TipoImportacion } from '../types/importacion';

function esTipoImportacion(valor: string): valor is TipoImportacion {
  return (TIPOS_IMPORTACION as readonly string[]).includes(valor);
}

/**
 * Issue 1.6 — POST /api/v1/import/:tipo: carga un archivo de datos maestros.
 *
 * Cuerpo: CSV (`Content-Type: text/csv`) o JSON (arreglo de filas o `{ "datos": [...] }`).
 * Responde con el reporte de filas rechazadas y, si la carga fue exitosa y el periodo ya tiene
 * secciones, horarios y matrículas, con el resumen de la asignación que se disparó.
 */
export async function importarDatos(req: Request, res: Response): Promise<void> {
  try {
    const tipo = tipoDeLaRuta(req);
    const { filas, contexto } = await leerEnvio(tipo, req.body, req.query, prisma);
    // Issue 1.19: misma regla que la ruta en segundo plano (una importación por tipo a la vez).
    const { terminado } = iniciarTrabajoImportacion(
      tipo,
      filas,
      prisma,
      req.auth?.sub ?? null,
      asignarAlTerminar(req),
      contexto,
    );
    const { id } = await terminado;
    // F-04: leerlo por `obtenerTrabajoImportacion` entrega las credenciales y las borra de memoria.
    const trabajo = obtenerTrabajoImportacion(id, req.auth?.sub ?? null);
    if (trabajo.estado === 'FALLIDO' || !trabajo.resultado) {
      throw new HttpError(500, trabajo.error ?? 'La importación falló');
    }
    if (trabajo.resultado.clavesIniciales) res.set('Cache-Control', 'no-store');
    res.status(200).json({ success: true, data: trabajo.resultado });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

function tipoDeLaRuta(req: Request): TipoImportacion {
  const tipo = String(req.params.tipo);
  if (!esTipoImportacion(tipo)) {
    throw new HttpError(
      404,
      `Tipo de importación desconocido. Usa: ${TIPOS_IMPORTACION.join(', ')}`,
    );
  }
  return tipo;
}

/**
 * Issue 1.19 — POST /api/v1/import/:tipo/trabajos: inicia la importación en segundo plano y
 * responde 202 con el identificador para consultar el avance. 409 si ya hay una del mismo tipo.
 */
export async function iniciarImportacion(req: Request, res: Response): Promise<void> {
  try {
    const tipo = tipoDeLaRuta(req);
    const { filas, contexto } = await leerEnvio(tipo, req.body, req.query, prisma);
    const { trabajo } = iniciarTrabajoImportacion(
      tipo,
      filas,
      prisma,
      req.auth?.sub ?? null,
      asignarAlTerminar(req),
      contexto,
    );
    res.status(202).json({ success: true, data: trabajo });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/**
 * Issue 1.17 — POST /api/v1/import/:tipo/vista-previa: lo que la importación agregaría, quitaría o
 * inactivaría con este archivo, sin escribir nada. Coordinación lo revisa antes de confirmar.
 */
export async function previsualizarImportacion(req: Request, res: Response): Promise<void> {
  try {
    const tipo = tipoDeLaRuta(req);
    const { filas, contexto } = await leerEnvio(tipo, req.body, req.query, prisma);
    const data = await calcularVistaPrevia(tipo, filas, prisma, contexto.modo);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** Issue 1.19 — GET /api/v1/import/trabajos/:id: avance (“2300 de 4470”) y, al terminar, el resultado. */
export async function consultarTrabajoImportacion(req: Request, res: Response): Promise<void> {
  try {
    const data = obtenerTrabajoImportacion(String(req.params.id), req.auth?.sub ?? null);
    // F-04: la respuesta que trae las credenciales no se guarda en ninguna caché.
    res.set('Cache-Control', 'no-store');
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/**
 * §8.6 B — POST /api/v1/import/:tipo/xlsx[?hoja=]: lee un Excel tal como llega (cuerpo binario
 * `.xlsx`) y devuelve su tabla con la correspondencia de columnas propuesta. No escribe nada: la
 * pantalla envía luego `{ tabla, columnas, valoresFijos, modo, origen: 'xlsx' }` a la vista previa
 * y a la importación.
 */
export async function leerExcel(req: Request, res: Response): Promise<void> {
  try {
    const tipo = tipoDeLaRuta(req);
    const esTexto = typeof req.body === 'string' && req.body.trim() !== '';
    if (!esTexto && (!Buffer.isBuffer(req.body) || req.body.length === 0)) {
      throw new HttpError(
        400,
        'Envía el archivo .xlsx (Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet) o el CSV (text/csv) en el cuerpo',
      );
    }
    const hoja =
      typeof req.query.hoja === 'string' && req.query.hoja !== '' ? req.query.hoja : undefined;
    const data = await prepararTablaXlsx(tipo, req.body, hoja, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/**
 * DA-04 — POST /api/v1/import/pdf-sum: lee el “Reporte de Programación de Asignaturas” del SUM
 * (cuerpo `application/pdf`) y devuelve las tablas de docentes, cursos y secciones y horarios para
 * el asistente, más lo que hay que confirmar. No escribe nada ni guarda el PDF.
 */
export async function leerPdfSum(req: Request, res: Response): Promise<void> {
  try {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new HttpError(
        400,
        'Envía el reporte en PDF (Content-Type: application/pdf) en el cuerpo',
      );
    }
    const data = await leerReporteSum(req.body, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/**
 * §8.6 A — POST /api/v1/import/pdf-matriculas: lee el reporte de alumnos matriculados por
 * asignatura (cuerpo `application/pdf`) y devuelve la tabla de matrículas para el asistente, más lo
 * que hay que confirmar. No escribe nada ni guarda el PDF.
 */
export async function leerPdfMatriculas(req: Request, res: Response): Promise<void> {
  try {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new HttpError(
        400,
        'Envía el reporte en PDF (Content-Type: application/pdf) en el cuerpo',
      );
    }
    const data = await leerReporteMatriculados(req.body, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/**
 * POST /api/v1/import/libro: lee el libro de carga (cuerpo `.xlsx`) y devuelve una tabla por hoja
 * para el asistente, más lo que hay que confirmar. No escribe nada.
 */
export async function leerLibro(req: Request, res: Response): Promise<void> {
  try {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new HttpError(
        400,
        'Envía el libro en Excel (Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet) en el cuerpo',
      );
    }
    const data = await leerLibroCarga(req.body, prisma);
    res.status(200).json({ success: true, data });
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** GET /api/v1/import/libro/plantilla: el libro de carga vacío, con un ejemplo por hoja. */
export async function descargarPlantillaLibro(_req: Request, res: Response): Promise<void> {
  try {
    const contenido = await plantillaLibroCarga();
    res
      .status(200)
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .attachment('libro_de_carga_saie.xlsx')
      .send(contenido);
  } catch (error: unknown) {
    responderError(res, error);
  }
}

/** IM-04: `?asignar=false` carga el archivo sin asignar el periodo todavía. */
function asignarAlTerminar(req: Request): boolean {
  return req.query.asignar !== 'false';
}
