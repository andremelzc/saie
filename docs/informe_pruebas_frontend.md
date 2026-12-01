# Pruebas del frontend que fallan (29 nov. 2026)

Rama `docs/registro-versiones-cierre`, con cambios sin confirmar. Última ejecución completa: **643 pasan y 271 fallan**. En esta revisión no se modificó ninguna prueba. En los cambios sin confirmar sí hay cuatro archivos de prueba eliminados junto con sus páginas, que ya no cuentan en esas cifras: `AccesibilidadAdminPage`, `PeriodosAdmin`, `SolicitudesLaboratorioAdminPage` y `SolicitudesSoftwareAdminPage` (todos en `pages/admin`). QA debe decidir si esos casos se rehacen en las pantallas que los reemplazan.

## Conclusión

- Los fallos revisados se explican por cambios intencionales: pantallas rediseñadas, controles propios, un nuevo formato de nombres y reglas nuevas.
- La revisión encontró **un error real**, ya corregido: si una importación fallaba a medias, la pantalla decía «No se guardó ninguna fila» y no ofrecía deshacerla. Lo apuntaba `CargaDatos`, «avisa cuando la carga falló a medias y parte de las filas sí se guardó».
- **No se verificó prueba por prueba.** Se agruparon por causa y la columna «Revisión» dice hasta dónde se llegó en cada archivo. Un fallo temprano puede ocultar otro posterior, así que conviene mirar cada archivo al actualizarlo.

## Comprobación en el navegador

Con las cuentas locales de Coordinación y Jefatura, en solo lectura: los filtros de las listas y del mapa responden y no hubo errores de página. axe encontró un aviso (`label-content-name-mismatch`: el nombre accesible no coincide con el texto visible) en un botón del Inicio de Coordinación y en dos espacios del mapa. Los portales de docente y alumno no se revisaron en el navegador.

## Por archivo

Niveles de revisión: **Confirmada** (contrastada con el código), **Muestra** (contrastados algunos casos), **Error** (deducida solo del mensaje de fallo).

| Archivo (en `frontend/src`) | Fallan | Causa | Revisión |
| --- | ---: | --- | --- |
| `pages/admin/InicioAdmin` | 29 | Nuevo nombre de sección («Curso · Grupo»); las cifras salen de `obtenerResumenPendientes`, que el mock no incluye; regiones y accesos rediseñados | Muestra |
| `pages/admin/SeccionesAdmin` | 27 | Tabla desplegable, desplegable propio y nuevo nombre de sección | Muestra; filtros en navegador |
| `pages/admin/CargaDatos` | 20 | El mock no exporta `obtenerPeriodos`; además la página es ahora un asistente que usa `services/importaciones` | Confirmada: con el mock corregido (copia temporal) siguen fallando las 20 |
| `pages/admin/AuditoriaAdmin` | 19 | Historial por corridas en tabla, pestañas renombradas, reportes en su propia página | Muestra; filtros en navegador |
| `AppRoutes` | 19 | Encabezados y menús cambiados, «Cerrar sesión» en el menú de cuenta, rutas que redirigen | Muestra |
| `pages/Consulta` | 13 | La consulta de alumno exige fecha de nacimiento (F-20) y la prueba no la llena | Confirmada |
| `components/admin/FormularioEspacio` | 13 | Rótulos nuevos: «Capacidad», «Uso previsto», «En servicio» | Confirmada |
| `pages/admin/CambioLaboratorio` | 13 | Desplegable propio: hay que abrirlo antes de buscar la opción | Confirmada |
| `pages/admin/EspaciosAdmin` | 12 | Detalle en fila y en ventana; desplegable propio | Muestra; filtros en navegador |
| `pages/admin/SoftwareAdminPage` | 10 | El catálogo lo gestiona Jefatura (el backend usa `soloJefatura`); tabla y filtros nuevos | Confirmada; filtros en navegador |
| `components/mapa2d/Mapa2D` | 9 | Nombre accesible y rótulos de los espacios cambiados | Muestra |
| `pages/admin/AltasUsuarios` | 8 | Las altas pasaron a «Datos académicos» | Muestra |
| `pages/admin/IncidenciasAdminPage` | 8 | Tabla desplegable dentro de «Pendientes» | Error |
| `components/mapa2d/VistaMapa` | 7 | Selector de vista y controles rediseñados | Error |
| `pages/admin/AlertasAdmin` | 7 | Tarjetas reemplazadas por tabla; nuevo nombre de sección | Muestra |
| `pages/admin/accesibilidad` | 5 | Mock sin `obtenerPeriodos` y elementos rediseñados; esas pantallas quedan sin axe en las pruebas | Muestra; axe en navegador |
| `pages/docente/SolicitudesSoftwareDocentePage` | 6 | La ruta redirige a «Mis solicitudes» (DO-06, DO-09) | Confirmada |
| `pages/admin/ClavesAdminPage` | 5 | La ruta redirige; las claves se cambian desde la cuenta y el detalle de cada persona | Confirmada |
| `components/mapa2d/VistaMapaBusqueda` | 5 | Selectores de día y de vista cambiados | Muestra; filtro de día en navegador |
| `components/consulta/FormularioBusqueda` | 5 | Fecha de nacimiento obligatoria (F-20); una respuesta simulada sin consumir arrastra a la prueba de curso | Confirmada |
| `utils/altaUsuarios` | 4 | Validación nueva: código de 8 dígitos y formato de correo | Confirmada |
| `pages/docente/PortalDocente` | 4 | Desplegables propios y nuevo nombre de sección | Muestra |
| `pages/MapaOcupacionPage` | 3 | Nombre accesible de los espacios y pestañas de piso | Error |
| `pages/admin/LaboratoriosAdminPage` | 3 | Tarjetas reemplazadas por tabla | Muestra; filtros en navegador |
| `pages/admin/MapaAdminPage` | 3 | Textos del mapa cambiados | Muestra |
| `pages/HorarioMisCursos` | 2 | El grupo ya no se rotula «Sección B» | Muestra |
| `utils/textoMotor` | 2 | Las frases usan el nombre del curso y «Grupo» | Confirmada |
| Diez archivos con un fallo cada uno | 10 | Ver la lista siguiente | |

Archivos con un solo fallo:

- `components/mapa2d/enlacePlano` y `ocupacionReal`: los espacios deshabilitados se informan por nombre, no por código.
- `components/mapa2d/ListaEspacios`: dice «Libre» en vez de «Disponible».
- `components/admin/TarjetaAlerta` y `utils/docente`: nuevo nombre de sección.
- `components/ui/EstadoAsignacion` y `utils/diccionarios`: «Vigente» en vez de «Aula confirmada».
- `components/docente/AccesibilidadDocente`: retirar el pedido pide ahora confirmación.
- `pages/ConfiguracionAlumno`: «Cerrar sesión» cambió de lugar (revisión: Error).
- `pages/TelegramAlumnoPage`: la vinculación usa un código de un solo uso, sin clave.

## Cambios posteriores a esa ejecución

- `pages/docente/PortalDocente`: el explorador de espacios usa ahora el desplegable propio y pasan a fallar dos pruebas que antes pasaban («filtra por tipo de espacio» y «si falla al cambiar el filtro conserva la lista anterior junto al error»). En una copia temporal que abre el desplegable y elige la opción, ambas pasan.

- Incidencias del docente: el formulario se abre ahora con «Reportar incidencia», en una ventana y con el desplegable propio. Pasan a fallar diez pruebas: cuatro de `IncidenciasDocenteFoto` y, en `PortalDocente`, las cuatro de «Reportar incidencia», «tras reportar una incidencia vuelve a consultar la lista» y la de axe (espera el texto «Nueva incidencia» al entrar). En copias temporales que abren la ventana y eligen en el desplegable, las diez pasan. La lista es ahora una tabla desplegable: la clase y la respuesta de Jefatura se ven al abrir la fila.

## Para actualizar las pruebas

- Desplegable propio: abrir el `combobox` y elegir la `option`; `fireEvent.change` no aplica.
- Consulta de alumno: llenar también la fecha de nacimiento.
- Mocks de `services/admin`: añadir `obtenerPeriodos`. La importación se simula en `services/importaciones`.
- Funciones que ninguna pantalla usa ya y que solo sostienen los mocks: `importarCsv`, `obtenerVistaPreviaImportacion`, `obtenerUltimasImportaciones`, `registrarSoftware`, `registrarPcsMalogradas` y `obtenerMisSolicitudes`.
- Algunas pruebas de `AppRoutes` son inestables por el límite de 1 s de `findBy`.
