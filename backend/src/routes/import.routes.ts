import express, { Router } from 'express';
import { RolCuenta } from '@prisma/client';
import {
  consultarTrabajoImportacion,
  importarDatos,
  iniciarImportacion,
  descargarPlantillaLibro,
  leerExcel,
  leerLibro,
  leerPdfMatriculas,
  leerPdfSum,
  previsualizarImportacion,
} from '../controllers/import.controller';
import { authGuard, roleGuard } from '../middlewares/auth.middleware';
import { crearErrorDeCuerpo } from '../middlewares/errorDeCuerpo.middleware';

const router = Router();

// Los archivos de matrículas superan el límite de 100 kb de los parsers globales.
const LIMITE_CUERPO = '10mb';

// Solo Coordinación Académica carga datos maestros. La autenticación va antes de leer el cuerpo
// para no procesar archivos grandes de quien no tiene permiso.
router.use(authGuard, roleGuard(RolCuenta.COORDINACION_ACADEMICA));
router.use(express.json({ limit: LIMITE_CUERPO }));
// §8.6 B: el Excel llega tal cual, como binario.
router.use(
  express.raw({
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    limit: LIMITE_CUERPO,
  }),
);
router.use(express.text({ type: ['text/csv', 'text/plain'], limit: LIMITE_CUERPO }));
// DA-04: el reporte de programación del SUM llega como PDF.
router.use(express.raw({ type: 'application/pdf', limit: LIMITE_CUERPO }));

// DA-04: leer el reporte del SUM y devolver sus tablas (antes de `/:tipo`).
router.post('/pdf-sum', leerPdfSum);
// §8.6 A: el reporte de alumnos matriculados por asignatura (también antes de `/:tipo`).
router.post('/pdf-matriculas', leerPdfMatriculas);
// Libro de carga: un Excel con una hoja por tabla, leído de una vez (también antes de `/:tipo`).
router.post('/libro', leerLibro);
router.get('/libro/plantilla', descargarPlantillaLibro);

// POST /api/v1/import/:tipo — cursos-secciones | horarios | matriculas | docentes (Issue 1.6)
router.post('/:tipo', importarDatos);

// Issue 1.17: vista previa de los cambios, sin escribir nada.
router.post('/:tipo/vista-previa', previsualizarImportacion);

// §8.6 B: leer un Excel tal como llega y proponer qué columna es cada campo.
router.post('/:tipo/xlsx', leerExcel);
// §8.5: lo mismo para un CSV o una tabla pegada, para revisar y corregir filas antes de importar.
router.post('/:tipo/tabla', leerExcel);

// Issue 1.19: importación en segundo plano con avance.
router.post('/:tipo/trabajos', iniciarImportacion);
router.get('/trabajos/:id', consultarTrabajoImportacion);

// Errores de lectura del cuerpo (JSON mal formado, archivo demasiado grande).
router.use(crearErrorDeCuerpo(LIMITE_CUERPO));

export default router;
