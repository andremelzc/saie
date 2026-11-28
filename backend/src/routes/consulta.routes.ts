import { Router } from 'express';
import {
  consultarAlumnoConFecha,
  consultarPorCodigoCurso,
} from '../controllers/consulta.controller';
import { crearLimitadorConsulta } from '../middlewares/limitador.middleware';

const router = Router();

// Consulta pública: límite por IP holgado (Issue 1.12).
router.use(crearLimitadorConsulta());

// POST /api/v1/consulta/alumno (F-20): código + fecha de nacimiento. Reemplaza al GET por código
// solo, que mostraba dónde está un alumno a cualquiera que supiera su código.
router.post('/alumno', consultarAlumnoConFecha);

// GET /api/v1/consulta/curso/:codigoCurso (Issue 3.4)
router.get('/curso/:codigoCurso', consultarPorCodigoCurso);

export default router;
