import { Router } from 'express';
import { RolCuenta } from '@prisma/client';
import {
  altaAlumno,
  altaDocente,
  altaEspacio,
  consultarUltimasImportaciones,
  consultarUltimaCorrida,
  consultarMapaOcupacion,
  consultarReporteAsignaciones,
  descargarReportePdf,
  descargarReporteExcel,
  editarEspacio,
  editarSeccion,
  listarAlertas,
  listarEscaladas,
  consultarCandidatosSeccion,
  anularPedido,
  listarPedidos,
  pedirInstalacion,
  consultarResumenPendientes,
  consultarResumenSolicitudes,
  consultarDetalleLaboratorio,
  simularCambioLaboratorioAdmin,
  registrarCambioLaboratorioAdmin,
  listarEspaciosAdmin,
  listarHistorial,
  listarIncidenciasReportadas,
  listarPeriodosAdmin,
  registrarPeriodoAdmin,
  activarPeriodoAdmin,
  cerrarPeriodoAdmin,
  listarRegistrosAuditoria,
  listarDocentes,
  listarSeccionesAdmin,
  obtenerEspacio,
  obtenerSeccion,
  registrarPcsMalogradasLaboratorio,
  registrarSoftwareLaboratorio,
  resolverAlertaPendiente,
  reubicarSeccionesAlerta,
  simularReubicacionAlerta,
  resolverIncidencia,
  restablecerClaveUsuario,
} from '../controllers/admin.controller';
import { authGuard, roleGuard } from '../middlewares/auth.middleware';
import {
  altaSoftware,
  cambiarEstadoCatalogo,
  consultarUsoSoftware,
  editarSoftwareCatalogo,
  listarCatalogoSoftware,
  obtenerSoftware,
} from '../controllers/software.controller';
import {
  aprobarSolicitudSoftware,
  listarSolicitudesSoftware,
  rechazarSolicitudSoftware,
  consultarEfectoAprobacion,
  consultarSoftwarePorInstalar,
} from '../controllers/solicitudSoftware.controller';
import {
  listarSolicitudesLaboratorioAdmin,
  resolverSolicitudLaboratorioAdmin,
  simularSolicitudLaboratorioAdmin,
} from '../controllers/fusionLaboratorio.controller';
import {
  listarAccesibilidadAdmin,
  resolverAccesibilidadAdmin,
} from '../controllers/accesibilidad.controller';

import { verImagenIncidenciaAdmin } from '../controllers/imagenIncidencia.controller';
import {
  altaCurso,
  altaSeccion,
  bajaSeccion,
  buscarCursos,
  desactivarAccesoDe,
  detalleAlumno,
  detalleDocente,
  directorioAlumnos,
  directorioDocentes,
  matricular,
  matriculados,
  modificarAlumno,
  modificarCurso,
  modificarDocente,
  reactivacionSeccion,
  reactivarAccesoDe,
  retirar,
} from '../controllers/datosAcademicos.controller';

import {
  anularClase,
  clasesDeEspacio,
  clasesParaCoordinacion,
  crearClase,
  espaciosParaMover,
  opcionesDeClase,
  resolverClase,
  seccionesParaClase,
} from '../controllers/clasesEnFecha.controller';

const router = Router();

// Todo el panel exige JWT válido de Coordinación Académica o Jefatura (Issue 4.8).
// Los endpoints de laboratorio además filtran por EspacioResponsable para Jefatura.
router.use(authGuard, roleGuard(RolCuenta.COORDINACION_ACADEMICA, RolCuenta.JEFATURA_LABORATORIOS));

// POST /api/v1/admin/laboratorios/:id/software (Issue 4.1)
router.post('/laboratorios/:id/software', registrarSoftwareLaboratorio);

// AC-05 / J-03: software y PCs juntos, y reasignación de lo que el laboratorio ahora cubre.
// J-11: el detalle del laboratorio (horario, software, PCs, incidencias e historial).
router.get('/laboratorios/:id', consultarDetalleLaboratorio);
router.put('/laboratorios/:id', registrarCambioLaboratorioAdmin);
// J-16 / J-17: el efecto del cambio antes de guardarlo.
router.post('/laboratorios/:id/simular', simularCambioLaboratorioAdmin);

// POST /api/v1/admin/laboratorios/:id/pcs-malogradas (Issue 4.2)
router.post('/laboratorios/:id/pcs-malogradas', registrarPcsMalogradasLaboratorio);

// GET /api/v1/admin/alertas (Issue 4.6)
router.get('/alertas', listarAlertas);

// PATCH /api/v1/admin/alertas/:id/resolver (Issue 4.7)
router.patch('/alertas/:id/resolver', resolverAlertaPendiente);

// GET /api/v1/admin/mapa-ocupacion (Issue 4.12)
router.get('/mapa-ocupacion', consultarMapaOcupacion);

// GET /api/v1/admin/periodos (Issue 4.42)
router.get('/periodos', listarPeriodosAdmin);

// GET /api/v1/admin/secciones-escaladas (Issue 4.22)
router.get('/secciones-escaladas', listarEscaladas);
// J-01 / Coordinación §3.2: laboratorios que podrían recibir una sección en revisión.
router.get('/secciones-escaladas/:id/candidatos', consultarCandidatosSeccion);
// B-01: pedidos de instalación de software a Jefatura.
router.get('/pedidos-instalacion', listarPedidos);
// J-06 / J-23: cuánto queda pendiente, para el menú y el Inicio.
router.get('/pendientes/resumen', consultarResumenPendientes);
router.patch('/pedidos-instalacion/:id/anular', anularPedido);

// GET /api/v1/admin/incidencias y PATCH /api/v1/admin/incidencias/:id/resolver (Issue 7.6)
router.get('/incidencias', listarIncidenciasReportadas);
router.patch('/incidencias/:id/resolver', resolverIncidencia);
// Issue 7.19: la foto de la incidencia, con la misma regla de acceso que el listado.
router.get('/incidencias/:id/imagen', verImagenIncidenciaAdmin);

const soloCoordinacion = roleGuard(RolCuenta.COORDINACION_ACADEMICA);

// POST /api/v1/admin/alertas/:id/reubicar (Issue 2.22). Reasignar es una acción de Coordinación.
router.post('/alertas/:id/reubicar', soloCoordinacion, reubicarSeccionesAlerta);
// B-01: Coordinación pide a Jefatura instalar lo que le falta a una sección en revisión.
router.post('/secciones-escaladas/:id/pedido-instalacion', soloCoordinacion, pedirInstalacion);
// D-06: cuántas solicitudes de personas esperan a Coordinación (contador del menú e Inicio).
router.get('/solicitudes/resumen', soloCoordinacion, consultarResumenSolicitudes);
// F-09: vista previa de la reubicación, sin guardar.
router.get('/alertas/:id/reubicar/simulacion', soloCoordinacion, simularReubicacionAlerta);

// Issue 4.64: gestión de periodos (solo Coordinación).
router.post('/periodos', soloCoordinacion, registrarPeriodoAdmin);
router.post('/periodos/:codigo/activar', soloCoordinacion, activarPeriodoAdmin);
router.post('/periodos/:codigo/cerrar', soloCoordinacion, cerrarPeriodoAdmin);

// Última carga de datos maestros por tipo (Issue 4.54). Solo Coordinación carga archivos.
router.get('/importaciones/ultima', soloCoordinacion, consultarUltimasImportaciones);
// A-01 / F-10: la última corrida del periodo, para el Inicio.
router.get('/asignaciones/ultima', soloCoordinacion, consultarUltimaCorrida);

// Catálogo de software (Issue 4.28). J-27: el catálogo es de Jefatura, que instala y sabe qué
// versión hay: alta, edición y baja lógica solo para Jefatura; Coordinación lo consulta.
const soloJefatura = roleGuard(RolCuenta.JEFATURA_LABORATORIOS);
router.get('/software', listarCatalogoSoftware);
// C-03: en qué laboratorios está cada programa y qué secciones lo exigen.
router.get('/software/:id/uso', consultarUsoSoftware);
router.get('/software/:id', obtenerSoftware);
router.post('/software', soloJefatura, altaSoftware);
router.patch('/software/:id', soloJefatura, editarSoftwareCatalogo);
router.patch('/software/:id/estado', soloJefatura, cambiarEstadoCatalogo);

// Declaraciones de accesibilidad de los alumnos (Issue 3.60): solo Coordinación.
router.get('/accesibilidad', soloCoordinacion, listarAccesibilidadAdmin);
router.patch('/accesibilidad/:id/resolver', soloCoordinacion, resolverAccesibilidadAdmin);

// «Dictar todo en laboratorio» (Issue 7.17): Coordinación aprueba o rechaza lo que piden los docentes.
router.get('/solicitudes-laboratorio', soloCoordinacion, listarSolicitudesLaboratorioAdmin);
// AC-01: vista previa de la aprobación (sin guardar nada).
router.get(
  '/solicitudes-laboratorio/:id/simulacion',
  soloCoordinacion,
  simularSolicitudLaboratorioAdmin,
);
router.patch(
  '/solicitudes-laboratorio/:id/resolver',
  soloCoordinacion,
  resolverSolicitudLaboratorioAdmin,
);

// Clases de un solo día (DO-12). La bandeja es de Coordinación; los cambios directos («Mover
// clases de este día») también de Jefatura.
router.get('/clases-en-fecha', soloCoordinacion, clasesParaCoordinacion);
router.patch('/clases-en-fecha/:id/resolver', soloCoordinacion, resolverClase);
router.patch('/clases-en-fecha/:id/anular', soloCoordinacion, anularClase);
router.get('/clases-en-fecha/secciones', seccionesParaClase);
router.get('/clases-en-fecha/espacios', espaciosParaMover);
router.post('/clases-en-fecha/opciones', opcionesDeClase);
router.post('/clases-en-fecha', crearClase);
router.get('/espacios/:espacioId/clases', clasesDeEspacio);

// Solicitudes de software (Issue 4.29): Coordinación las revisa, aprueba o rechaza.
router.get('/solicitudes-software', listarSolicitudesSoftware);
// F-08: el efecto de aprobar, antes de confirmar.
router.get('/solicitudes-software/:id/efecto', soloCoordinacion, consultarEfectoAprobacion);
router.patch('/solicitudes-software/:id/aprobar', soloCoordinacion, aprobarSolicitudSoftware);
// J-19: lo aprobado para una sección que ningún laboratorio tiene todavía.
router.get('/software-por-instalar', consultarSoftwarePorInstalar);
router.patch('/solicitudes-software/:id/rechazar', soloCoordinacion, rechazarSolicitudSoftware);

// Gestión de espacios con campos acotados por rol (Issue 4.15): el alta es solo de
// Coordinación; la edición la restringe el servicio según el rol y el tipo de espacio.
router.get('/espacios', listarEspaciosAdmin);
router.get('/espacios/:id', obtenerEspacio);
router.post('/espacios', soloCoordinacion, altaEspacio);
router.patch('/espacios/:id', editarEspacio);

// Gestión individual de secciones (Issue 4.31): ver el catálogo del periodo y editar, sin
// Coordinate, el tipo de aula, el docente y el software requerido.
router.get('/secciones', listarSeccionesAdmin);
router.get('/secciones/:id', obtenerSeccion);
router.patch('/secciones/:id', soloCoordinacion, editarSeccion);

// Docentes disponibles para asignar a una sección (Issue 4.31).
router.get('/docentes', listarDocentes);

// Auditoría e historial de asignaciones (Issue 4.32): lectura para los dos roles del panel.
router.get('/auditoria', listarRegistrosAuditoria);
router.get('/asignaciones/historial', listarHistorial);

// Informe de salones para presentar (Issue 4.33): secciones con su aula asignada.
router.get('/reporte/asignaciones', consultarReporteAsignaciones);
// P-01: el mismo informe como PDF institucional, generado en el servidor.
router.get('/reporte.pdf', descargarReportePdf);
// P-01: el mismo Informe en Excel.
router.get('/reporte.xlsx', descargarReporteExcel);

// Alta individual de usuarios: solo Coordinación Académica (Issues 4.17 y 4.18)
router.post('/alumnos', soloCoordinacion, altaAlumno);
router.post('/docentes', soloCoordinacion, altaDocente);

// Restablecer la clave de un alumno o docente (Issue 4.26): solo Coordinación Académica.
router.post('/usuarios/restablecer-clave', soloCoordinacion, restablecerClaveUsuario);

// Datos académicos (auditoría §8), solo Coordinación.
// E-01: directorio de docentes y alumnos, con el estado de su cuenta; corregir sus datos.
router.get('/directorio/docentes', soloCoordinacion, directorioDocentes);
router.get('/directorio/docentes/:id', soloCoordinacion, detalleDocente);
router.get('/directorio/alumnos', soloCoordinacion, directorioAlumnos);
router.get('/directorio/alumnos/:id', soloCoordinacion, detalleAlumno);
router.patch('/docentes/:id', soloCoordinacion, modificarDocente);
router.patch('/alumnos/:id', soloCoordinacion, modificarAlumno);
// E-04: quitar y devolver el acceso sin borrar datos.
router.post('/docentes/:id/desactivar', soloCoordinacion, desactivarAccesoDe('docente'));
router.post('/docentes/:id/reactivar', soloCoordinacion, reactivarAccesoDe('docente'));
router.post('/alumnos/:id/desactivar', soloCoordinacion, desactivarAccesoDe('alumno'));
router.post('/alumnos/:id/reactivar', soloCoordinacion, reactivarAccesoDe('alumno'));
// DA-02: cursos y secciones sin CSV; la baja de una sección es lógica.
router.get('/cursos', soloCoordinacion, buscarCursos);
router.post('/cursos', soloCoordinacion, altaCurso);
router.patch('/cursos/:id', soloCoordinacion, modificarCurso);
router.post('/secciones', soloCoordinacion, altaSeccion);
router.delete('/secciones/:id', soloCoordinacion, bajaSeccion);
router.post('/secciones/:id/reactivar', soloCoordinacion, reactivacionSeccion);
// DA-03: matricular y retirar a un alumno («Pegar lista» está en importaciones.routes).
router.get('/secciones/:id/matriculas', soloCoordinacion, matriculados);
router.post('/secciones/:id/matriculas', soloCoordinacion, matricular);
router.delete('/secciones/:id/matriculas/:alumnoId', soloCoordinacion, retirar);

export default router;
