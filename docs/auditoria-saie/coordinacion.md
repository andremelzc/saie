# Coordinación Académica

> Parte de la [auditoría de SAIE](README.md). **Entornos:** el deploy (`develop` en `62c42d3`) para la UI/UX y una copia local con datos para lo funcional (método en el README).
>
> **Cada hallazgo trae su solución.** Los IDs (A-01, F-06…) no cambian entre archivos, así que se pueden citar desde cualquier parte.

Coordinación prepara el periodo, asigna las aulas, resuelve las secciones que quedan sin aula y gestiona a las personas (docentes, alumnos y sus cuentas).

---

## 1. Resumen

### 1.1 Problemas principales

| # | Problema | Solución en una línea | Gravedad |
|---|---|---|---|
| 1 | El panel muestra solo 50 espacios: 4 laboratorios no se pueden ver ni editar | Pedir todos los espacios y paginar en pantalla | 🔴 |
| 2 | «Ver incidencias» del Inicio lleva a «Acceso no autorizado», y las incidencias de aulas teóricas no le llegan a nadie | Coordinación atiende las incidencias de aulas teóricas (F-02 en [Transversal](transversal.md)) | 🔴 |
| 3 | El Inicio olvida la última asignación al recargar | Leer la última corrida desde el backend | 🔴 |
| 4 | Resolver una sección en revisión es un callejón sin salida | Rehacer la tarjeta con los datos para decidir y tres acciones claras | 🟠 |
| 5 | No se puede crear ni editar una sección, un curso o una matrícula sin CSV | Nueva área **«Datos académicos»** con alta, edición e importación en el mismo lugar (§8) | 🟠 |
| 6 | Importar un CSV parcial **borra** datos (matrículas y secciones) | Importación en modo «agregar y actualizar» por defecto, con vista previa de cambios | 🟠 |
| 7 | Las métricas del Inicio no reflejan el trabajo de Coordinación | Cuatro KPI que piden acción (§7) | 🟠 |
| 8 | Playfair e Inter no combinan y la jerarquía se aplana | **Inter como única familia** del producto ([Transversal §2](transversal.md)) | 🟡 |
| 9 | La navegación esconde 9 de 18 destinos y el contenido no usa la pantalla | Barra lateral agrupada y área de trabajo fluida | 🟡 |
| 10 | El PDF exportado no parece un documento institucional | Formato de documento común, generado en el backend (§9) | 🟡 |

### 1.2 Decisiones que se proponen

1. **Una sola tipografía:** Inter en todo el producto; el logo SVG queda como única pieza de marca.
2. **Una sola forma de mantener datos:** cada tipo de dato (secciones, docentes, alumnos) tiene una lista con alta, edición individual, edición en lote e importación. Cargar datos y darlos de alta dejan de ser pantallas distintas.
3. **Importar nunca borra sin avisar:** el modo por defecto agrega y actualiza; reemplazar es una opción explícita que muestra qué se quitará.
4. **El reporte del SUM en PDF es la vía principal** para iniciar el periodo; los CSV quedan como alternativa.
5. **Barra lateral** en escritorio, con contadores de pendientes.

---

## 2. Flujo A · Preparar el periodo y asignar aulas

**Recorrido actual:** Periodos → Carga de datos (4 tarjetas) → Inicio: «Asignar aulas del periodo» → Comprobación → revisar pendientes → Informe de salones.

| ID | Problema | Solución | Gravedad |
|---|---|---|---|
| A-01 | **El Inicio no recuerda la última corrida.** La tarjeta dice «Asigna las aulas del periodo…» y la comprobación «Corre la asignación para ver el veredicto», aunque el Registro de actividad tiene «Comprobación correcta: 228 asignaciones revisadas — 26 nov., 12:28». El resumen vive en `useState` de `InicioCoordinacion`. | Endpoint `GET /asignacion/ultima?periodo=` que devuelva fecha, totales (asignadas, mantenidas, escaladas) y veredicto. La tarjeta muestra: «Última asignación: 26 nov., 12:28 · 228 revisadas · ✅ Conforme · [Ver detalle] [Asignar de nuevo]». | 🔴 |
| A-02 | Carga de datos marca «Matrículas» y «Docentes» como «Sin cargar», pero esos datos existen. El estado solo refleja cargas por CSV. | El estado de cada tipo de dato se calcula sobre lo que hay en la base: «116 secciones · 3 sin horario · 1 sin docente», no sobre si hubo un CSV. Ver el panel «Estado del periodo» en §8.3. | 🟠 |
| A-03 | El aviso «Sigue el orden 1 → 2 → 3 → 4. Si un archivo tiene filas con problemas… no se asignan aulas en ese periodo» mezcla dos ideas y no dice cómo se desbloquea. | Reemplazarlo por la lista de verificación del periodo (§8.3), que dice qué falta y lleva a resolverlo. | 🟡 |
| A-04 | Textos de ayuda repetidos 4 veces («Se aceptan archivos .csv de hasta 10 MB…», «Elige un archivo para habilitar la importación»). | Decirlo una vez dentro del asistente de importación (§8.5). | 🟡 |
| A-05 | La asignación vive en el Inicio y la carga en otra pantalla: no hay un hilo de «paso X del periodo». | La lista de verificación del periodo termina con el botón «Asignar aulas» cuando todo está listo. | 🟡 |
| A-06 | «Cerrar periodo» tiene el mismo estilo que «Actualizar datos». | Variante de peligro, en un menú «⋯» del periodo, con diálogo que lista los efectos y pide escribir el código del periodo para confirmar. | 🟡 |
| A-07 | Periodos pone el formulario de alta arriba y la lista abajo, aunque el alta se usa dos veces al año. | Lista primero (periodo vigente destacado, siguientes y cerrados) y botón «Registrar periodo» que abre un panel. | ⚪ |
| A-08 | El Informe muestra días crudos: «SABADO 10:00-12:00», «MIERCOLES». | Usar el formateador único de bloque horario ([Transversal §1.1](transversal.md)): «Sábado 10:00–12:00». | 🟠 |
| A-09 | El Informe son 228 filas sin búsqueda, filtro ni agrupación, y la fila «Sin aula» no enlaza a resolverla. | Filtros por ciclo, tipo, día y estado; vista agrupada por ciclo (como el SUM) o por aula; la fila sin aula enlaza a la sección. | 🟡 |
| A-10 | La columna Software dice «—» en 121 de 228 filas. | Mostrarla solo para laboratorios; en pantalla, como ícono con tooltip. | ⚪ |

---

## 3. Flujo B · Resolver una sección en revisión

Caso real: **202SW0707 · 2-LAB, Redes y Transmisión de Datos**, sábado 10:00–12:00, 6 alumnos, requiere Cisco Packet Tracer, GNS3 y Wireshark.

### 3.1 La tarjeta del Inicio hoy

| Línea | Contenido | Problema |
|---|---|---|
| 1 | «REDES Y TRANSMISIÓN DE DATOS · Grupo 2 · Laboratorio» | Curso en mayúsculas; repite la línea 2 con otro formato |
| 2 | «202SW0707 · 2-LAB · 6 alumnos» | — |
| 3 | Badge «Software faltante» + «Ningún laboratorio disponible en la franja horaria cuenta con el stack de software requerido: [Cisco Packet Tracer, GNS3, Wireshark].» | Mensaje crudo del motor, con corchetes y «stack». Segunda vez que se dice la causa |
| 4 | «Falta Cisco Packet Tracer, GNS3 y Wireshark. Pide a Jefatura que los instale… el sábado 10:00–12:00 (6 alumnos) y luego pulsa Reintentar.» | **Tercera vez** que se dice qué falta. El horario va escondido al final del párrafo |
| 5 | «▸ Código de soporte» → `SOFTWARE_FALTANTE` | Código interno sin utilidad para Coordinación |
| Botones | «Revisar laboratorios» (278 × 44, enlace) y «Reintentar» (103 × 44, botón) | **Tamaños distintos:** los dos piden ancho completo, pero su contenedor (`FilaEscalada`) pasa de `grid` a `sm:flex` desde 640 px y en `flex` cada botón mide su texto. «Revisar laboratorios» abre **Espacios**, sin filtro |

**Lo que falta para decidir:** qué laboratorios tienen el software (Software solo dice «3 laboratorios»); por qué esos no sirven (¿ocupados a esa hora? ¿por qué sección?); que la sección **ya estuvo en «Aula 306 - Laboratorio 07»** y lo perdió el 25 nov. (solo se ve en el Historial); el docente; y qué laboratorios están libres a esa hora.

### 3.2 Solución: tarjeta de decisión

```
┌───────────────────────────────────────────────────────────────────────────────┐
│ Redes y Transmisión de Datos · 202SW0707 · 2-LAB           [⚠ Falta software] │
│ Sábado 10:00–12:00 · 6 alumnos · Ugaz Cachay, Winston                        │
│ Antes estaba en Aula 306 - Lab 07 (Nuevo Pab.) · lo perdió el 25 nov.        │
├───────────────────────────────────────────────────────────────────────────────┤
│ Necesita     Cisco Packet Tracer · GNS3 · Wireshark                          │
│ Lo tienen    Lab A · Lab B · Lab C   → ocupados a esa hora (ver quién)       │
│ Libres       Lab D · Lab E           → les falta el software                 │
├───────────────────────────────────────────────────────────────────────────────┤
│ [Pedir instalación en Lab D ▾]   [Asignar a mano ▾]   [Reintentar]           │
└───────────────────────────────────────────────────────────────────────────────┘
```

| ID | Problema | Solución | Gravedad |
|---|---|---|---|
| B-01 | El texto pide hablar con Jefatura, pero el sistema no tiene cómo. | **«Pedir instalación»** crea una solicitud para Jefatura (laboratorio elegido, programas y fecha límite) que aparece en su Inicio y en sus alertas. La tarjeta muestra después «Pedido a Jefatura el 27 nov. · pendiente». | 🟠 |
| B-02 | Si Jefatura no puede instalar, Coordinación no puede asignar un aula a mano. | **«Asignar a mano»** abre un selector con los laboratorios libres a esa hora (capacidad, software que tienen y que les falta) y permite fijar uno con un motivo. La asignación queda marcada «manual» en el Historial y el motor la respeta. *(Decisión de producto: confirmar con el equipo).* | 🟠 |
| B-03 | «Reintentar» no dice si algo cambió desde el último intento. | Mostrar «Sin cambios desde el último intento» si no cambió el software de ningún laboratorio. Cuando Jefatura registre la instalación, avisar «Ya hay un laboratorio con el software: reintenta». | 🟡 |
| B-04 | Secciones no se puede filtrar por estado. | Filtro **Estado** (Con aula, En revisión, Sin horario, Inactiva) y cifras por estado en el encabezado de la lista. | 🟠 |
| B-05 | El detalle de la sección dice «Sin aula» y «Asignada el 25 nov.»; no muestra el motivo ni «Reintentar». | El detalle de sección (§8.4) incluye el bloque **Aula** con el estado, el motivo legible, la línea de tiempo resumida y las mismas tres acciones de la tarjeta. | 🟠 |
| B-06 | «Ver secciones en revisión →» lleva a la lista que está justo debajo. | La métrica lleva a Secciones filtrada por «En revisión». | 🟡 |
| B-07 | Botones de distinto tamaño y tipo. | Grupo de acciones con un solo componente (`GrupoAcciones`): todos los botones a la misma altura, alineados a la derecha, la principal en variante primaria y el ancho por contenido también en móvil. | 🟡 |
| B-08 | Texto crudo del motor y código interno a la vista. | El backend devuelve un motivo estructurado (`{ tipo, programas[], franja }`) y el frontend lo redacta una sola vez. El código pasa al «Detalle técnico» del Historial. | 🟡 |

---

## 4. Flujo C · Espacios, laboratorios y software

| ID | Problema | Solución | Gravedad |
|---|---|---|---|
| C-01 | **Lista cortada en 50 espacios.** El backend pagina con `limite ?? 50` (`espacioAdmin.service.ts:260`) y `obtenerEspacios()` no pide más ni lee el total. Espacios dice «50 de 50» y Laboratorios «14 de 14»; faltan Aula 304 - Lab 05, 305 - Lab 06, 306 - Lab 07 y 307 - Lab 08 del Nuevo Pabellón. Afecta a Espacios, Laboratorios, Historial y la comprobación. | **Arreglo inmediato:** `obtenerEspacios()` recorre las páginas o pide `limite=500`, y la UI muestra el `total` del backend. **Definitivo:** paginación en servidor con `Paginador`, como Secciones. Agregar una prueba que falle si una lista muestra menos elementos que el total. | 🔴 |
| C-02 | Software dice «En uso: 18 laboratorios» y Laboratorios muestra 14. | Se corrige con C-01. Agregar una prueba de consistencia entre las dos cifras. | 🔴 |
| C-03 | «En uso» no se puede abrir: no se sabe qué laboratorios tienen cada programa. | «En uso» se vuelve enlace y abre un panel con los laboratorios que lo tienen y las secciones que lo exigen, con un filtro «Le falta a…». | 🟠 |
| C-04 | La categoría «Otro» agrupa 17 de 47 programas. | Nuevas categorías: «Diseño y modelado» (Figma, StarUML, Bizagi, draw.io, Blender), «Datos y analítica» (Power BI, KNIME, Weka), «Herramientas de desarrollo» (Git, Docker, Postman, JMeter, Selenium), «Virtualización» (VirtualBox), «Navegador», «Gestión de proyectos» (GanttProject) y «Automatización» (UiPath). | 🟡 |
| C-05 | Nombres duplicados sin pabellón: dos «Laboratorio 01» (y 02, 03, 04, 08), dos Aulas 101…205 y 301. Secciones e Inicio dicen «Aula 203» sin pabellón; el Mapa usa «NUE-206». | Formateador único de espacio ([Transversal §1.1](transversal.md)): «Aula 203 · Antiguo» en espacios reducidos y «Aula 203 · Antiguo Pabellón, piso 2» en detalles. Nunca solo el número. | 🟠 |
| C-06 | Tres vocabularios para el estado del espacio: «En servicio / Fuera de servicio», «Disponible / No asignable», «se ven sin datos». | Dos dimensiones separadas: **operativo** («En servicio» o «Fuera de servicio») y **ocupación ahora** («Libre» u «Ocupado hasta 12:00»). Las mismas palabras en todas las pantallas. | 🟡 |
| C-07 | «Aula 206 - Data center» figura como laboratorio con aforo 0 y 34 programas. | Nuevo tipo de espacio «No académico» (o el campo `asignable: false`), excluido del motor, de Laboratorios y de las métricas de Jefatura. | 🟡 |
| C-08 | La barra verde llena en todas las tarjetas de Laboratorios no aporta. | Mostrar la barra solo cuando el aforo real sea menor que el nominal, en ámbar. | ⚪ |
| C-09 | En Espacios, «PCs malogradas: No aplica» en 36 de 50 filas y «Ver detalle» repetido 50 veces. | Fila clicable con chevron; la columna PCs muestra «—» o se oculta al filtrar por aulas teóricas. | 🟡 |
| C-10 | El subtítulo dice «…del pabellón», en singular. | «Aulas teóricas y laboratorios de los dos pabellones.» | ⚪ |
| C-11 | Cambio de laboratorio ordena por pabellón; Espacios, por nombre. | Un mismo orden en todo el sistema: pabellón, piso, número. | ⚪ |
| C-12 | «Cambio de laboratorio» y «Dictar en laboratorio» se confunden. | Renombrar «Cambio de laboratorio» a **«Equipos y software del laboratorio»** y dejarlo como acción dentro del detalle de cada laboratorio. | 🟡 |
| C-13 | El mapa queda en ~530 px y sus etiquetas («LAB», «Adm.») no identifican el espacio. | Mapa a todo el ancho con panel de detalle de ~360 px; etiqueta «Lab 05» o el número de aula en cada recinto. | 🟡 |

---

## 5. Flujo D · Bandejas de pendientes

| Pantalla | Pestañas hoy | Historial | Contador en Inicio |
|---|---|---|---|
| Alertas | Por tipo: Todas, Software, Capacidad, Accesibilidad | ❌ | ✅ |
| Accesibilidad | Pendientes · Aprobadas | Parcial | ❌ |
| Dictar en laboratorio | Pendientes · Resueltas | ✅ | ❌ |
| Solicitudes de software | Pendientes · Aprobadas · Rechazadas · Todas | ✅ | ❌ |
| Incidencias | — (Coordinación sin permiso) | — | ✅ pero lleva a acceso denegado |

| ID | Problema | Solución | Gravedad |
|---|---|---|---|
| D-01 | «Ver incidencias →» abre «Acceso no autorizado». | **Reemplazado por F-02** ([Transversal](transversal.md)): las pruebas con datos mostraron que las incidencias de aulas teóricas no las ve nadie, así que en lugar de quitar la métrica, Coordinación pasa a atender esas incidencias y la métrica cuenta solo las suyas. | 🔴 |
| D-02 | Cuatro esquemas de pestañas para el mismo patrón. | Plantilla única `Bandeja`: pestañas **Pendientes · Resueltas · Todas**, filtro de tipo aparte, la misma tarjeta (quién pide, qué, cuándo, motivo, resolución y quién resolvió) y las mismas acciones (Aprobar, Rechazar con motivo). | 🟡 |
| D-03 | Alertas tiene pestaña «Accesibilidad» y existe además la pantalla Accesibilidad; el subtítulo de Alertas solo habla de software y capacidad. | Alertas = problemas que detecta el **sistema**; las solicitudes que hacen **personas** (accesibilidad, dictar en laboratorio, software) van a una **bandeja «Solicitudes»** con filtro por tipo. Se quita la pestaña duplicada. | 🟡 |
| D-04 | «0 pendientes» repite «Todas (0)». | Quitar el contador suelto. | ⚪ |
| D-05 | El motivo del docente va sin etiqueta y no dice quién resolvió. | Etiquetas «Motivo del docente» y «Resuelta por Coordinación · 25 nov.». | ⚪ |
| D-06 | Las solicitudes que solo resuelve Coordinación no tienen contador. | Contador en la barra lateral y KPI «Solicitudes por atender» en el Inicio (§7). | 🟠 |

---

## 6. Flujo E · Cuentas de usuario

| ID | Problema | Solución | Gravedad |
|---|---|---|---|
| E-01 | No hay directorio de usuarios: se restablece una clave escribiendo un código a ciegas. | Listas de Docentes y Alumnos dentro de «Datos académicos» (§8), con el estado de la cuenta en cada fila: «Activa», «Debe cambiar la clave inicial», «Sin cuenta». | 🟠 |
| E-02 | «Claves y contraseñas» mezcla mi cuenta con administrar otros. | «Cambiar mi clave» se mueve al menú de usuario de la barra lateral. «Restablecer clave» pasa a ser una acción en el detalle de cada docente o alumno. | 🟡 |
| E-03 | Alta de alumnos y Alta de docentes son pantallas sueltas. | Se reemplazan por el botón «Nuevo» de cada lista en «Datos académicos». | 🟡 |
| E-04 | No se puede desactivar una cuenta: `Cuenta` no tiene estado. | Agregar `Cuenta.activa` (y fecha de baja). En el detalle: «Desactivar acceso», con motivo. | 🟡 |
| E-05 | Asteriscos de obligatorio inconsistentes; subtítulos que repiten el rol. | Regla única: se marcan los opcionales («opcional») y no los obligatorios; subtítulo siempre descriptivo. | ⚪ |

---

## 7. Las métricas del Inicio

### 7.1 Análisis de las cinco actuales

| Métrica | Qué cuenta realmente | Veredicto |
|---|---|---|
| Esperan revisión | Secciones escaladas por el motor menos las que solo tienen datos incompletos | ✅ Se queda, pero renombrada: «Secciones sin aula», con el desglose «1 en revisión · 0 sin horario». Su enlace lleva a Secciones filtrada |
| Alertas pendientes | Alertas del sistema sobre espacios | ✅ Se queda |
| Incidencias pendientes | Incidencias de docentes; hoy las atiende solo **Jefatura** | ✅ Se queda, pero cuenta solo las de aulas teóricas, que pasan a Coordinación (F-02) |
| Con aula nueva | `resumenCorrida.asignadas`: solo existe tras correr la asignación en esa pestaña | ❌ Casi siempre «—» |
| Conservan la suya | `resumenCorrida.mantenidas`: igual | ❌ Misma razón. Con la anterior describe el **resultado de una corrida**, no un pendiente, y las dos llevan al mismo enlace |

### 7.2 Propuesta

| KPI | Muestra | Lleva a |
|---|---|---|
| **Secciones sin aula** | Total, con el desglose «en revisión · sin horario» | Secciones filtradas |
| **Solicitudes por atender** | Dictar en laboratorio + accesibilidad + software | Bandeja de solicitudes |
| **Alertas pendientes** | Total, con tono rojo si hay de capacidad | Alertas |
| **Datos del periodo** | «Listo para asignar» o «3 secciones sin horario» | Estado del periodo (§8.3) |

Las incidencias de aulas teóricas (F-02) se suman al KPI «Solicitudes por atender» como un tipo más, para no agregar una quinta tarjeta.

Debajo, una **tarjeta de la última asignación** (fecha, totales asignadas/mantenidas/escaladas y veredicto, leídos del backend), que reemplaza la tarjeta guinda y la de comprobación. A su lado, la lista de secciones sin aula con las tarjetas de decisión de §3.2. La tarjeta «Accesos» desaparece porque la barra lateral muestra todos los destinos.

---

## 8. Datos académicos: gestión masiva e individual

### 8.1 Situación actual

| Dato | Importar (CSV) | Crear uno | Editar uno | Quitar uno |
|---|---|---|---|---|
| Cursos y secciones | ✅ (dejar una sección fuera del CSV la **inactiva**) | ❌ no hay `POST` | ✅ tipo, docente, software y horario | ❌ |
| Horarios | ✅ | ✅ desde la sección | ✅ | — |
| Matrículas | ✅ (**reemplaza** todas las de cada sección incluida) | ❌ | ❌ | ❌ |
| Docentes | ✅ | ✅ pantalla aparte | ❌ | ❌ |
| Alumnos | Solo dentro de matrículas | ✅ pantalla aparte | ❌ | ❌ |

**Consecuencias:**
- **No se puede abrir una sección nueva a mitad de la matrícula.** Hay que armar un CSV, y si el CSV trae solo esa sección, las demás del curso quedan inactivas.
- **No se puede matricular ni retirar a un alumno.** Un CSV con un solo alumno deja a la sección con ese único alumno.
- **No hay listas de docentes ni de alumnos:** después de importar no hay dónde ver ni corregir lo que quedó.
- **Las cuatro tarjetas de carga pesan igual**, aunque cursos, horarios y docentes se cargan una vez por periodo y las matrículas se actualizan varias veces.
- **La importación del reporte del SUM en PDF** está analizada (`propuesta_importacion_pdf_sum.md`, opción B) pero no tiene pantalla.

### 8.2 Principios del rediseño

1. **Un lugar por tipo de dato.** Secciones, docentes y alumnos tienen cada uno su lista. En esa lista se ve, se crea, se edita uno, se editan varios y se importa.
2. **Importar es otra forma de editar, no de reemplazar.** El modo por defecto es **«Agregar y actualizar»**: lo que viene en el archivo se crea o actualiza, y lo que no viene se deja como está. **«Sincronizar»** (lo que no viene se retira) es una opción explícita, con la lista de lo que se quitará.
3. **Siempre hay vista previa** con las filas clasificadas en nuevas, con cambios, sin cambios, con errores y que se retirarán. Los errores se corrigen ahí mismo, sin volver a editar el archivo.
4. **Toda importación se puede deshacer** durante el periodo, porque cada una queda registrada como un lote.
5. **Editar uno es inmediato:** cambiar el docente de una sección o matricular a un alumno no requiere archivos.
6. **El estado del periodo se calcula sobre los datos**, no sobre si hubo un CSV.

### 8.3 Estructura de la pantalla

La entrada «Datos académicos» de la barra lateral abre esta pantalla:

```
Datos académicos · Periodo 2026-2                     [⟳]  [Importar ▾]
┌───────────────────────────────────────────────────────────────────────────────┐
│ ESTADO DEL PERIODO                                                            │
│ ✅ 50 cursos   ✅ 116 secciones   ⚠ 3 sin horario   ⚠ 1 sin docente          │
│ ✅ 48 docentes (2 sin cuenta)    ✅ 1 340 alumnos · 3 412 matrículas          │
│ Última importación: Matrículas · 25 nov. 19:27 · coordinacion   [Historial]   │
│                                       ➜ Faltan 3 horarios para asignar aulas  │
└───────────────────────────────────────────────────────────────────────────────┘
 [ Secciones 116 ]  [ Docentes 48 ]  [ Alumnos 1 340 ]  [ Importaciones ]

 Buscar…   Ciclo ▾  Tipo ▾  Estado ▾  Docente ▾          [+ Nueva sección]
 ┌──┬───────────────────────┬─────┬──────────┬───────────────────┬────┬─────────┐
 │☐ │ Sección               │Ciclo│ Tipo     │ Horario           │Alum│ Estado  │
 ├──┼───────────────────────┼─────┼──────────┼───────────────────┼────┼─────────┤
 │☐ │ 202SW0104 · 1         │  1  │ Teoría   │ Mié 08:00–10:00   │ 14 │ Con aula│
 │  │ Cálculo I · Llerena L.│     │          │                   │    │         │
 │☐ │ 202SW0707 · 2-LAB     │  7  │ Lab.     │ Sáb 10:00–12:00   │  6 │ ⚠ Revis.│
 └──┴───────────────────────┴─────┴──────────┴───────────────────┴────┴─────────┘
  2 seleccionadas:  [Cambiar docente]  [Cambiar tipo]  [Exportar]  [Desactivar]
```

*(Las cifras de docentes, alumnos y matrículas son de ejemplo.)*

**Alcance de Coordinación.** Coordinación es el rol que gestiona a las personas del periodo: ve y edita a los alumnos y docentes (datos, cuentas, matrículas, secciones que dicta y accesibilidad), no solo las secciones. Por eso Docentes y Alumnos son pestañas propias de esta pantalla, con lista, búsqueda y detalle, y no una opción escondida dentro de la carga de archivos. Hoy esa información está repartida en «Alta de alumnos», «Alta de docentes» y la tarjeta «Accesos», y no existe un directorio para consultarla (E-01).

**Las cuatro pestañas:**

| Pestaña | Columnas | Acciones de la lista | Acciones en lote |
|---|---|---|---|
| **Secciones** | Sección y curso, ciclo, tipo, horario, docente, alumnos, aula y estado | + Nueva sección · Importar cursos y secciones · Importar horarios | Cambiar docente, cambiar tipo de aula, agregar software requerido, desactivar, exportar |
| **Docentes** | Código, nombre, departamento, correo, secciones que dicta, estado de la cuenta | + Nuevo docente · Importar docentes | Restablecer clave, exportar |
| **Alumnos** | Código, nombre, correo, secciones matriculadas, movilidad reducida, estado de la cuenta | + Nuevo alumno · Importar matrículas | Matricular en una sección, exportar |
| **Importaciones** | Fecha, tipo, origen (PDF del SUM o CSV), quién, resultado (+12 nuevas · 3 actualizadas · 0 errores) | Descargar el archivo de errores · **Deshacer** | — |

**«Estado del periodo»** reemplaza las cuatro tarjetas de carga y es la lista de verificación del Flujo A. Cada aviso es un enlace a la lista filtrada («3 sin horario» abre Secciones con el filtro «Sin horario»). Cuando no falta nada, el aviso final cambia a **[Asignar aulas]**.

**El botón «Importar ▾»** concentra la carga masiva y está ordenado por frecuencia:

1. **Reporte de programación del SUM (PDF)**: cursos, secciones, horarios y docentes en un paso. Es la vía principal al inicio del periodo.
2. **Matrículas (CSV)**: lo que se actualiza durante la matrícula.
3. *Otros CSV:* cursos y secciones, horarios, docentes.
4. *Descargar plantillas y guía.*

Las importaciones también se ofrecen dentro de cada pestaña, junto a «Nuevo», así que la carga masiva y la individual quedan una al lado de la otra.

### 8.4 Edición individual: el detalle

Al pulsar una fila se abre el **panel de detalle**, en un panel lateral en pantallas anchas o en un cajón en las angostas. Cada bloque se edita en su lugar con «Editar» y se guarda por separado, de modo que cambiar un horario no obliga a revisar todo el formulario.

**Sección**

```
202SW0707 · 2-LAB                                             [⋯]
Redes y Transmisión de Datos · Ciclo 7 · Laboratorio
────────────────────────────────────────────────────────────────
DATOS                                               [Editar]
  Tipo de aula      Laboratorio
  Docente           Ugaz Cachay, Winston Ignacio (0A1981)   ↗
  Software          Cisco Packet Tracer · GNS3 · Wireshark
HORARIO                                             [Editar]
  Sábado 10:00–12:00
AULA                                    ⚠ En revisión
  Falta software. Antes: Aula 306 - Lab 07 (hasta el 25 nov.)
  [Pedir instalación]  [Asignar a mano]  [Reintentar]
ALUMNOS (6)                              [+ Matricular] [Importar]
  2320XXXX  Alumno de ejemplo            ♿              [Retirar]
  …
HISTORIAL
  25 nov. · Pasó a revisión · 13 oct. · Asignada a Aula 306 - Lab 07   [Ver todo]
────────────────────────────────────────────────────────────────
 ⋯  Duplicar como nueva sección · Exportar · Desactivar sección
```

- **«+ Matricular»** abre un buscador por código o nombre con autocompletado. Si el alumno no existe, ofrece crearlo en el mismo paso (código, nombre y correo).
- **«Retirar»** pide confirmación y se puede deshacer con un aviso de 10 segundos.
- **Editar el horario** valida en el momento: choque con otra sección del mismo docente y franjas que se superponen.
- **Cambiar el docente** usa un buscador de docentes, con la carga actual de cada uno («dicta 4 secciones»).
- Al guardar un cambio que afecta al aula (tipo, horario, software o alumnos), se avisa: «Este cambio puede requerir otra aula. [Reasignar esta sección]».

**Nueva sección:** un formulario corto con curso (buscador; si no existe, se crea con código, nombre, ciclo y créditos), código de sección, tipo de aula, docente, horario y software. Opción **«Duplicar»** desde otra sección, porque las secciones de un mismo curso suelen diferir solo en el código, el docente y el horario.

**Docente:** datos (editables), **cuenta** (estado, «Restablecer clave», «Desactivar acceso»), **secciones que dicta** con su horario semanal y **condición de accesibilidad**.

**Alumno:** datos (editables), **cuenta**, **matrículas** (agregar o retirar sección), **movilidad reducida** y sus solicitudes de accesibilidad.

### 8.5 Edición masiva: el asistente de importación

Un asistente de tres pasos, igual para el PDF del SUM y para todos los CSV:

```
1 Archivo ─────────── 2 Revisar cambios ─────────── 3 Confirmar
```

**Paso 1 · Archivo.** Se arrastra el archivo; el sistema detecta si es el reporte del SUM o qué plantilla CSV es. Se elige el modo:

- ◉ **Agregar y actualizar** (recomendado): no se quita nada de lo que ya existe.
- ○ **Sincronizar con el archivo:** lo que no venga en el archivo se retira. Solo para cargas completas.

**Paso 2 · Revisar cambios.** Una tabla con pestañas por tipo de cambio:

```
 Nuevas (12)   Con cambios (3)   Sin cambios (101)   Con errores (2)   Se retiran (0)
 ┌───────────────────┬──────────────────────────────────────────────┐
 │ 202SW0303 · 1     │ Docente: Docente A  →  Docente B             │
 │ 202SW0501 · 2-LAB │ Horario: Lun 08–10  →  Mar 08–10             │
 └───────────────────┴──────────────────────────────────────────────┘
 Con errores: la celda con el problema se corrige aquí mismo. ✎
```

- Los cambios se muestran como **antes → después**.
- Las filas con error se pueden **corregir en la tabla** o **excluir**; no hay que editar el archivo y volver a subirlo.
- En el modo «Sincronizar», la pestaña «Se retiran» lista cada sección o matrícula que se quitará, y hay que marcarla para confirmar.
- Las secciones con aula asignada que cambien de horario o tipo se marcan: «Necesitará reasignación».

**Paso 3 · Confirmar.** El resumen «Se crearán 12, se actualizarán 3, se excluyen 2» y el botón **«Importar»**. El resultado queda en la pestaña **Importaciones** con la opción **«Deshacer esta importación»**.

**Para el PDF del SUM**, el paso 2 agrega una pestaña **«A confirmar»** para las reglas que el reporte no define: qué franja es el laboratorio en secciones de una sola franja, docentes nuevos sin correo, y el ciclo de cada curso.

### 8.6 Carga rápida de matrículas (por definir)

**Problema.** Hoy las matrículas solo entran por un CSV que alguien arma a mano. Es la carga que más se repite en el periodo (al inicio, en las rectificaciones y con los retiros), y no tiene una vía tan rápida como el reporte del SUM para la programación. **La fuente todavía no está definida**, pero la vía rápida tiene que existir. Estas son las opciones; se pueden combinar.

| Opción | Cómo funciona | Cuándo sirve | Qué falta para decidirla |
|---|---|---|---|
| **A · Reporte de matriculados del SUM** | Si el SUM emite una relación de matriculados por sección (PDF o Excel), se lee como el reporte de programación: el asistente detecta el tipo de documento y produce las mismas filas que el CSV de matrículas | Carga completa al inicio y después de las rectificaciones | Conseguir un ejemplo del documento que entrega la Oficina de Matrícula y confirmar que incluye código de alumno, curso y sección |
| **B · Excel tal como llega** | El asistente acepta `.xlsx` además de CSV. En el paso 1 se indica qué columna es el código del alumno, cuál el curso y cuál la sección. Esa asignación se recuerda para la próxima vez | Si la oficina entrega un Excel con otro formato; evita convertirlo a la plantilla | Ninguna: no depende del formato de origen |
| **C · Pegar códigos** | En el detalle de una sección, «Pegar lista»: se pega una columna de códigos copiada de cualquier lado (correo, Excel, el SUM). Antes de confirmar, el sistema muestra cuáles se matriculan, cuáles ya estaban y cuáles no existen (y ofrece crearlos) | Rectificaciones, retiros y secciones nuevas, de una a decenas de alumnos | Ninguna |

**Recomendación.** Implementar B y C con la etapa 4, porque no dependen de terceros y cubren casi todos los casos. Evaluar A apenas se tenga un ejemplo del documento del SUM; si existe, se convierte en la vía principal y entra en el menú «Importar ▾» junto al reporte de programación. Mientras tanto, el CSV de matrículas pasa al modo «Agregar y actualizar» (§8.5), para que un archivo parcial deje de reemplazar todas las matrículas de una sección.

Las tres vías pasan por la misma vista previa (antes → después) y quedan registradas en Importaciones, con la opción de deshacer.

### 8.7 Cambios en el backend

| Cambio | Para qué |
|---|---|
| `POST /admin/secciones`, `DELETE` lógico (`activa = false`) | Crear y desactivar una sección |
| `POST /admin/cursos`, `PATCH /admin/cursos/:id`; `ciclo` y `creditos` en `Curso` | Crear cursos sueltos; agrupar por ciclo; dato que trae el SUM |
| `POST` y `DELETE /admin/secciones/:id/matriculas` | Matricular y retirar a un alumno |
| `GET /admin/docentes` y `GET /admin/alumnos` paginados, con búsqueda | Listas de docentes y alumnos |
| `PATCH /admin/docentes/:id` y `PATCH /admin/alumnos/:id` | Editar datos sin CSV |
| `Cuenta.activa` | Desactivar el acceso |
| Importación con `modo: 'agregar' \| 'sincronizar'`; la vista previa devuelve filas clasificadas con antes/después | Importar sin borrar y revisar los cambios |
| Tabla `LoteImportacion` (quién, cuándo, tipo, archivo, resultado, cambios aplicados) y `POST /importaciones/:id/deshacer` | Historial y deshacer |
| Lector del reporte del SUM (`pdfjs-dist`, columnas por posición) que produce las mismas filas que los CSV | Importar el PDF por los mismos validadores |
| `GET /admin/periodo/estado` | Panel «Estado del periodo» |
| Importación desde `.xlsx` con mapeo de columnas guardado; `POST /admin/secciones/:id/matriculas/lote` con una lista de códigos | Carga rápida de matrículas (§8.6, opciones B y C) |

### 8.8 Por qué esta versión

- **Un solo modelo mental:** cada dato se ve, se crea, se edita y se importa en el mismo lugar. Desaparecen «Carga de datos», «Alta de alumnos», «Alta de docentes» y la tarjeta «Accesos».
- **La frecuencia manda:** lo que se hace una vez por periodo (el reporte del SUM) queda a un clic pero no ocupa la pantalla; lo diario (matricular, cambiar un docente, corregir un horario) se hace sin archivos.
- **Sin pérdida silenciosa de datos:** el modo por defecto no borra, siempre hay vista previa con antes/después y toda importación se puede deshacer.
- **El periodo dice qué falta:** el estado calculado sobre los datos reemplaza el «Sin cargar» engañoso y lleva directo a la asignación.

### 8.9 Prototipo y estética

Hay un prototipo interactivo de esta pantalla (artefacto «SAIE Datos académicos»). Usa datos de ejemplo y ya sigue la estética actual de SAIE, así que sirve para validar tanto los flujos como el aspecto. Equivalencias con el código:

| Elemento | En el prototipo | Componente o token en SAIE |
|---|---|---|
| Colores | Los mismos valores de `index.css` | Tokens `saie-*` (`primary #7b1113`, `canvas #faf6ed`, `divider`, estados `success`/`danger`/`warning`/`info` con `soft` y `strong`); sin colores nuevos |
| Barra lateral | Guinda, texto blanco, elemento activo con blanco al 15 % | La cabecera actual (`bg-saie-primary`, `bg-white/15`) llevada al costado (L-01) |
| Tablas y tarjetas | Fondo blanco, radio 12 px, borde crema, cabecera de tabla crema | `TablaDatos` y las tarjetas actuales (`rounded-xl`, `border-saie-divider`, `bg-saie-canvas`) |
| Botones | Primario, secundario, neutro, fantasma y peligro, radio 12 px, 44 px de alto | `Boton` con sus variantes; las acciones de una misma fila con el mismo tamaño ([Transversal §1.2](transversal.md)) |
| Pestañas | Selector segmentado con la opción activa en guinda | `SelectorSegmentado` |
| Estados | Insignias redondas por tono | `BadgeEstado` |
| Panel de detalle | Cabecera blanca y cuerpo crema con tarjetas | `Drawer` (en pantallas anchas queda fijo al costado) |
| Tipografía | Solo Inter | Según el [Transversal §2](transversal.md) |
| Modo oscuro | Incluido porque lo exige el formato del artefacto | Fuera de alcance mientras SAIE no tenga modo oscuro |

Además del §8.4 y el §8.5, el prototipo muestra:

- **El detalle de docente:** sus datos, la cuenta (restablecer clave, desactivar acceso), las secciones que dicta y la accesibilidad.
- **El detalle de alumno:** sus datos, la cuenta, las matrículas (retirar, agregar sección) y la movilidad reducida.
- **La navegación cruzada:** del docente a sus secciones, de la sección a sus alumnos y del alumno a sus secciones.
- **La carga rápida de matrículas (§8.6):** «Pegar lista» en la sección, con su resumen (se matriculan, ya estaban, no existen), y la importación desde Excel con correspondencia de columnas. La opción del PDF de matriculados del SUM aparece desactivada con la etiqueta «Por definir».

Lo que sí debe conservarse del prototipo: el estado del periodo con avisos que filtran la lista; las cuatro pestañas; el menú «Importar ▾» ordenado por frecuencia; el panel de detalle con bloques que se editan por separado; la barra de acciones en lote; el asistente de tres pasos con modo, antes → después y correcciones en la tabla; y los avisos con «Deshacer».


---

## 9. Exportación a PDF

### 9.1 Comparación con el reporte del SUM

Solo el Informe de salones exporta, imprimiendo la pantalla (`window.print()`).

| Elemento | Reporte del SUM | PDF de SAIE |
|---|---|---|
| Cabecera | Escudo UNMSM, nombre de la universidad y del sistema | ❌ Ninguna |
| Título | Centrado, en mayúsculas y negrita | Playfair a la izquierda, con cifras al lado |
| Bloque de datos | Etiqueta : valor (Facultad, Escuela, Plan, Periodo, Fecha) | Una línea con el periodo y la fecha |
| Agrupación | Una tabla por **ciclo** | Una tabla de 228 filas |
| Tabla | Cabecera gris, bordes en todas las celdas; una fila por sección y una subfila por franja | Estilo de la app, sin bordes verticales; horarios unidos con «·» |
| Tipografía | Una familia (Helvetica), 8–9 pt | Playfair + Inter |
| Pie | Número de página y «Documento verificable» con QR | Sin número de página; el navegador agrega su URL |
| Color | Blanco y negro | Badge ámbar que se pierde en blanco y negro |

### 9.2 Solución: formato de documento SAIE

```
┌─────────────────────────────────────────────────────────────────────┐
│ [Escudo]  UNIVERSIDAD NACIONAL MAYOR DE SAN MARCOS        [SAIE]    │
│           Facultad de Ingeniería de Sistemas e Informática          │
│           Sistema de Asignación Inteligente de Espacios             │
│                                                                     │
│               CUADRO DE ASIGNACIÓN DE AULAS                         │
│                                                                     │
│   Facultad            : 20 - Ingeniería de Sistemas e Informática   │
│   Periodo académico   : 2026-2                                      │
│   Generado por        : Coordinación Académica                      │
│   Fecha de generación : 27/11/2026 09:37 (hora de Lima)             │
│   Resumen             : 228 secciones · 227 con aula · 1 sin aula   │
│                                                                     │
│ CICLO 1                                                             │
│ ┌──────────────┬────┬──────────────┬─────┬──────────────┬─────────┐ │
│ │ Asignatura   │Sec.│ Docente      │Alum.│ Aula         │ Día/Hora│ │
│ ├──────────────┼────┼──────────────┼─────┼──────────────┼─────────┤ │
│ │ 202SW0104 -  │ 1  │ Llerena      │ 14  │ Aula 203 · A │ Mié 8-10│ │
│ │ Cálculo I    │1LAB│ Lucero, T.   │     │ Lab 09 · A   │ Mié10-14│ │
│ └──────────────┴────┴──────────────┴─────┴──────────────┴─────────┘ │
│ ─────────────────────────────────────────────────────────────────── │
│ Documento generado por el SAIE                       Página 1 de 6  │
└─────────────────────────────────────────────────────────────────────┘
```

| Decisión | Detalle |
|---|---|
| Generación | En el **backend** (`pdfmake` o `pdfkit`), con un endpoint `GET /admin/reporte.pdf?periodo=`. Se ve igual en cualquier equipo, con «Página X de Y» exacto y descarga directa |
| Tipografía | Inter (la misma del producto), 8–9 pt en la tabla y 14 pt en el título |
| Tabla | Bordes de 0,5 pt, cabecera gris claro, una fila por sección y subfilas por franja, como el SUM |
| Agrupación | Por **ciclo** (requiere `Curso.ciclo`, §8.7); mientras tanto, por tipo de espacio |
| Sin aula | Texto en negrita «SIN AULA», legible en blanco y negro |
| Datos personales | Solo el rol que generó el documento, no el nombre ni el código de la persona |
| Plantilla común | Cabecera, bloque de datos y pie reutilizables para las demás exportaciones: Secciones filtradas, Laboratorios con su software, línea de tiempo de una sección |

En pantalla, «Imprimir o guardar como PDF» pasa a ser **«Descargar PDF»**, con una opción «Descargar Excel» para quien quiera trabajar los datos.


---

## 10. Hallazgos funcionales

Probados en la copia local: lo que el sistema hace mal al ejecutar las acciones de Coordinación.

### F-01 · Activar un periodo vacío cierra el vigente para siempre 🔴

**Reproducir:**
1. En *Periodos*, registrar `2027-1` (queda «En preparación», sin secciones, horarios ni matrículas).
2. Activarlo. `2026-2` pasa a CERRADO.
3. Intentar reactivar `2026-2`: responde «El periodo 2026-2 está cerrado y no se puede reactivar».
4. Asignar aulas en `2027-1`: responde «conforme» con 0 secciones revisadas.

**Qué falla:**
- Nada impide activar un periodo vacío. Un clic equivocado (por ejemplo, activar `2027-1` en lugar de abrirlo para cargar datos) cierra el semestre en curso, y el error no se puede corregir desde el sistema.
- El diálogo sí dice «no se puede deshacer», pero no dice que el periodo nuevo está vacío.

**Solución:**
- **Comprobar que el periodo esté listo.** `POST /periodos/:codigo/activar` responde 422 si el periodo no tiene secciones, horarios y matrículas. El diálogo muestra los conteos antes de confirmar: «2027-1: 0 secciones · 0 horarios · 0 matrículas. No se puede activar todavía».
- **Separar las dos acciones.** Activar el periodo nuevo deja el anterior en solo consulta, pero recién se cierra con una acción propia. Así, mientras el anterior no esté cerrado, una activación equivocada se puede revertir.
- **Confirmación fuerte** para cerrar: escribir el código del periodo.
- **Asignación sin datos:** si el periodo no tiene secciones, el lote no dice «conforme». Dice «No hay secciones que asignar en 2027-1».

### F-04 · Los docentes y alumnos importados no pueden entrar 🔴

**Reproducir:**
1. Después del seed, que anuncia «Docentes y alumnos reales: código / código», intentar entrar con el código como clave. Responde «Credenciales inválidas», tanto para docentes como para alumnos.
2. Revisar el código: el importador de docentes y el de matrículas crean la cuenta con `generarClaveInicial()`, una clave aleatoria.
   - El de docentes la devuelve en la respuesta, pero la pantalla de *Carga* no la muestra.
   - El de matrículas ni siquiera la devuelve.
   - En cambio, el alta individual (`POST /admin/docentes` y `/admin/alumnos`) usa el código como clave.

**Qué falla:** tras una carga masiva, ninguna persona importada puede entrar. Coordinación tendría que restablecer la clave de cada una en *Claves*. Además, la clave inicial depende de cómo se creó la cuenta.

**Solución:**
- **Una sola regla:** clave aleatoria para todos (el código como clave es adivinable).
- **Las claves se pueden repartir:**
  - al terminar una importación que crea cuentas, la pantalla ofrece una vez «Descargar claves iniciales (CSV)»;
  - el alta individual muestra la clave como ya lo hace «Restablecer clave».
- **Corregir el mensaje del seed,** o hacer que el seed escriba las claves de prueba en un archivo ignorado por git.

### F-06 · Cambiar el tipo de espacio de una sección no la reasigna ni avisa 🟠

**Reproducir:** editar `202SW0104 · 1` (teórica, en Aula 201) y cambiar el tipo a **Laboratorio**. Se guarda con `alertas: []`, `advertencias: []` y `reasignacion: null`. La sección sigue en Aula 201, un aula teórica, aunque ahora pide laboratorio.

**Qué falla:** `actualizarSeccion` reasigna cuando cambia el horario y genera una alerta cuando cambia el software, pero no hace ninguna de las dos cosas cuando cambia el tipo. El verificador lo detectaría (`TIPO_HOMOGENEO`), pero recién en la siguiente asignación completa.

**Solución:** tratarlo como un cambio de horario. Reasignar la sección con `ejecutarAsignacionADemanda` y mostrar el resultado («Se movió a Lab 05» o «Queda en revisión: ningún laboratorio libre a su hora»).

### F-07 · Tras reubicar, el motivo del escalamiento es falso 🟠

**Reproducir:**
1. `202SW0104 · 1-LAB` exige MATLAB y GNU Octave, que solo tiene Lab 01, y Lab 01 tiene 11 PCs malogradas.
2. Coordinación pulsa «Reubicar secciones» en la alerta de capacidad. La sección queda escalada con «Sin bloque contiguo: existen espacios disponibles con capacidad sumada suficiente (113 vacantes)…».
3. Pulsar «Reintentar» en la misma sección muestra el motivo correcto: «Software faltante: falta MATLAB 2024a y GNU Octave 9. Pide a Jefatura que los instale…».

**Por qué importa:** con el primer motivo, Coordinación busca espacios contiguos que no le sirven, en lugar de pedir el software.

**Solución:** que la reubicación use el mismo diagnóstico que la asignación por sección, filtrando por software antes que por contigüidad. QA puede cubrirlo con un caso que compare el motivo de las dos rutas.

### F-08 · Aprobar software «para la sección» la deja sin laboratorio posible, sin avisar 🟠

**Reproducir:** el docente pide GNU Octave 9 para su sección y Coordinación lo aprueba con «Agregar a la sección». El software entra al catálogo y la sección lo exige como versión **EXACTA**. Ningún laboratorio lo tiene, así que en la siguiente asignación la sección queda en revisión. Nadie se lo dijo a Coordinación al aprobar, ni a Jefatura, que es quien debe instalarlo.

**Además:** el requisito se agrega como `EXACTA`, mientras que la edición manual usa `CUALQUIERA` por defecto. La misma petición termina con reglas distintas según por dónde entró.

**Solución:**
- **Vista previa al aprobar:** «Ningún laboratorio tiene GNU Octave 9. La sección 202SW0104 · 1-LAB quedará en revisión hasta que Jefatura lo instale».
- **Tarea para Jefatura:** al aprobar, se crea un «Por instalar» para Jefatura (ya propuesto en la auditoría de Jefatura, J-19).
- **Misma regla de versión:** `CUALQUIERA` por defecto, o un selector de versión en la aprobación.

### F-09 · Reubicar puede quitarle el aula a una sección que tenía una 🟠

**Reproducir:** con 10 PCs malogradas en Lab 01 (11 puestos), reubicar desde la alerta de capacidad. De 9 secciones:
- 7 reciben otro laboratorio;
- `202SW0806 · 1-LAB` (41 alumnos, tenía un bloque de 32 puestos) y `202SW0104 · 1-LAB` quedan **sin ningún espacio**.

Su docente, en *Mi horario*, ve la clase sin aula.

**Qué falla:** si no hay alternativa, la sección pierde el espacio que tenía aunque fuera algo mejor que nada. El diálogo avisa que «las que no encuentren otro espacio quedarán…», pero no dice cuáles serán antes de confirmar.

**Solución:**
- **Simular antes de confirmar:** «7 cambian de laboratorio; 2 no tienen alternativa». Para esas 2, conservar la asignación actual marcada «con capacidad insuficiente», o dejarlas sin aula; que Coordinación elija.
- **Nunca dejar a una sección peor sin decirlo:** el resultado lista por nombre las secciones que quedaron sin aula.

### F-10 · Inicio no muestra la última asignación 🟠

**Reproducir:** asignar el periodo por la API (o con la tarea programada de las 02:00) y abrir el Inicio de Coordinación. Dice «Con aula nueva: — tras asignar», «Conservan la suya: —» y «Corre la asignación para ver el veredicto», aunque hay una corrida conforme de hace minutos con 228 secciones.

**Por qué importa:** la asignación diaria es automática. Cada mañana, Coordinación ve el Inicio como si nunca se hubiera asignado.

**Solución:** al cargar, el Inicio lee la última corrida del periodo (ya está en el historial de asignaciones) y muestra su veredicto, su fecha y su origen: «Asignación automática · hoy 02:00 · conforme».
