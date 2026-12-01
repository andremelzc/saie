import { Router } from 'express';
import {
  buscarCursos,
  consultarAlumnoConDni,
  consultarPorCodigoCurso,
} from '../controllers/consulta.controller';
import { crearLimitadorConsulta } from '../middlewares/limitador.middleware';

const router = Router();

// Consulta pública: límite por IP holgado (Issue 1.12).
router.use(crearLimitadorConsulta());

// POST /api/v1/consulta/alumno (F-20): código + DNI. Reemplaza al GET por código solo, que
// mostraba dónde está un alumno a cualquiera que supiera su código.
router.post('/alumno', consultarAlumnoConDni);

// GET /api/v1/consulta/cursos?q=texto: cursos por nombre, para no tener que saber el código.
router.get('/cursos', buscarCursos);

// GET /api/v1/consulta/curso/:codigoCurso (Issue 3.4)
router.get('/curso/:codigoCurso', consultarPorCodigoCurso);

export default router;
