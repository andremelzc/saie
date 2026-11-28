import express, { Router } from 'express';
import { RolCuenta } from '@prisma/client';
import {
  consultarTrabajoImportacion,
  importarDatos,
  iniciarImportacion,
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
router.use(express.text({ type: ['text/csv', 'text/plain'], limit: LIMITE_CUERPO }));

// POST /api/v1/import/:tipo — cursos-secciones | horarios | matriculas | docentes (Issue 1.6)
router.post('/:tipo', importarDatos);

// Issue 1.17: vista previa de los cambios, sin escribir nada.
router.post('/:tipo/vista-previa', previsualizarImportacion);

// Issue 1.19: importación en segundo plano con avance.
router.post('/:tipo/trabajos', iniciarImportacion);
router.get('/trabajos/:id', consultarTrabajoImportacion);

// Errores de lectura del cuerpo (JSON mal formado, archivo demasiado grande).
router.use(crearErrorDeCuerpo(LIMITE_CUERPO));

export default router;
