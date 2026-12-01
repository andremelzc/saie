import { Router } from 'express';
import { RolCuenta } from '@prisma/client';
import {
  crearIncidencia,
  consultarHorarioEspacio,
  explorarEspaciosDocente,
  listarIncidenciasDocente,
  obtenerEstadoLaboratorio,
  obtenerHorario,
  consultarFichaEspacio,
  consultarMapaDocente,
} from '../controllers/docente.controller';
import {
  buscarSoftwareCatalogo,
  crearSolicitudSoftware,
  listarMisSolicitudes,
  listarMisSolicitudesSoftware,
} from '../controllers/solicitudSoftware.controller';
import {
  leerCuerpoImagen,
  subirImagenIncidencia,
  verImagenIncidenciaDocente,
} from '../controllers/imagenIncidencia.controller';
import {
  declararAccesibilidadDelDocente,
  obtenerAccesibilidadDelDocente,
} from '../controllers/accesibilidad.controller';
import {
  crearSolicitudLaboratorio,
  listarMisSolicitudesLaboratorio,
} from '../controllers/fusionLaboratorio.controller';
import {
  crearClase,
  misClases,
  opcionesDeClase,
  retirarClase,
  seccionesParaClase,
} from '../controllers/clasesEnFecha.controller';
import { authGuard, roleGuard } from '../middlewares/auth.middleware';

const router = Router();

// Solo el docente autenticado (Issue 7.1); cada consulta usa el id de cuenta del token.
router.use(authGuard, roleGuard(RolCuenta.DOCENTE));

router.get('/horario', obtenerHorario); // Issue 7.2
router.get('/espacios/explorador', explorarEspaciosDocente); // Issue 7.3
// El mismo mapa de ocupación (solo lectura) que tenía el alumno: libre u ocupado por franja.
router.get('/mapa-ocupacion', consultarMapaDocente);
router.get('/espacios/:espacioId/ficha', consultarFichaEspacio);
router.get('/espacios/:espacioId/horario', consultarHorarioEspacio); // DO-07
router.get('/laboratorio-estado/:espacioId', obtenerEstadoLaboratorio); // Issue 7.4
router.post('/incidencias', crearIncidencia); // Issue 7.5
router.get('/incidencias', listarIncidenciasDocente); // Issue 7.14
// Foto de la incidencia (Issue 7.19): el cuerpo es la imagen (JPEG, PNG o WebP, hasta 2 MB).
router.post('/incidencias/:id/imagen', leerCuerpoImagen, subirImagenIncidencia);
router.get('/incidencias/:id/imagen', verImagenIncidenciaDocente);

// Solicitudes de software del docente (Issue 4.29): crea y lista solo las propias.
router.post('/solicitudes-software', crearSolicitudSoftware);
router.get('/solicitudes-software', listarMisSolicitudesSoftware);
// DO-09: buscar en el catálogo antes de pedir un programa.
router.get('/software', buscarSoftwareCatalogo);
// DO-06: todos los pedidos del docente, en un mismo formato.
router.get('/solicitudes', listarMisSolicitudes);

// Declaración de accesibilidad del docente (Issue 3.61): la aprueba Coordinación, como la del alumno.
router.get('/accesibilidad', obtenerAccesibilidadDelDocente);
router.put('/accesibilidad', declararAccesibilidadDelDocente);
// “Dictar todo en laboratorio” (Issue 7.17): el docente lo pide para su sección de teoría.
router.post('/solicitudes-laboratorio', crearSolicitudLaboratorio);
router.get('/solicitudes-laboratorio', listarMisSolicitudesLaboratorio);

// Clases de un solo día (DO-12): cambiar el aula una fecha o recuperar una clase.
router.get('/clases-en-fecha', misClases);
router.get('/clases-en-fecha/secciones', seccionesParaClase);
router.post('/clases-en-fecha/opciones', opcionesDeClase);
router.post('/clases-en-fecha', crearClase);
router.post('/clases-en-fecha/:id/retirar', retirarClase);

export default router;
