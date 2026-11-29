import { Router } from 'express';
import { RolCuenta } from '@prisma/client';
import {
  consultarEstadoPeriodo,
  deshacerImportacion,
  listarImportaciones,
  matricularListaPegada,
  obtenerImportacion,
} from '../controllers/importaciones.controller';
import { authGuard, roleGuard } from '../middlewares/auth.middleware';

/**
 * DA-05, A-02 y §8.6 C de la auditoría: historial de importaciones con «Deshacer», estado del
 * periodo y «Pegar lista». Se monta en `/api/v1/admin`, después del router de administración.
 * Solo Coordinación Académica.
 */
const router = Router();
const soloCoordinacion = [authGuard, roleGuard(RolCuenta.COORDINACION_ACADEMICA)];

router.get('/importaciones', ...soloCoordinacion, listarImportaciones);
router.get('/importaciones/:id', ...soloCoordinacion, obtenerImportacion);
router.post('/importaciones/:id/deshacer', ...soloCoordinacion, deshacerImportacion);
router.get('/periodo/estado', ...soloCoordinacion, consultarEstadoPeriodo);
router.post('/secciones/:id/matriculas/lote', ...soloCoordinacion, matricularListaPegada);

export default router;
