# Coordinación Académica

> Parte de la [auditoría de SAIE](README.md). **Entornos:** el deploy (`develop` en `62c42d3`) para la UI/UX y una copia local con datos para lo funcional (método en el README).
>
> **Prototipo:** [coordinacion.html](prototipos/coordinacion.html) muestra estas soluciones; qué hallazgo ilustra cada vista está en [prototipos/README.md](prototipos/README.md).
>
> Cada hallazgo sigue el [formato común](README.md#formato-de-cada-hallazgo). Los IDs (A-01, F-06…) no cambian entre archivos, así que se pueden citar desde cualquier parte.

Coordinación prepara el periodo, asigna las aulas, resuelve las secciones que quedan sin aula y gestiona a las personas (docentes, alumnos y sus cuentas).

---

## 1. Resumen

### 1.1 Problemas principales

| # | Problema | Solución en una línea | Gravedad |
|---|---|---|---|
| 1 | El panel muestra solo 50 espacios: 4 laboratorios no se pueden ver ni editar (C-01) | Pedir todos los espacios y paginar en pantalla | 🔴 |
| 2 | «Ver incidencias» del Inicio lleva a «Acceso no autorizado», y las incidencias de aulas teóricas no le llegan a nadie (F-02) | Jefatura atiende todas las incidencias y el enlace desaparece del Inicio de Coordinación | 🔴 |
| 3 | El Inicio olvida la última asignación al recargar (A-01, F-10) | Leer la última corrida desde el backend | 🔴 |
| 4 | Una sección repartida en dos aulas no mejora al volver a asignar, y no hay botón para forzarlo (F-21) | Conservar solo si no hay algo mejor, y botones para buscar una mejor aula | 🔴 |
| 5 | Aprobar «Dictar en laboratorio» puede dejar al grupo sin ningún aula (AC-01) | Simular antes de confirmar y no aprobar si no hay lugar | 🔴 |
| 6 | Las aulas con el mismo nombre abren y editan la del otro pabellón (AC-02) | Identificar el espacio por su `id` | 🔴 |
| 7 | El Inicio dice que todas las secciones tienen aula sin haber asignado (UI-01) | Distinguir «sin asignar» de «todo asignado» | 🔴 |
| 8 | Resolver una sección en revisión es un callejón sin salida (§3) | Rehacer la tarjeta con los datos para decidir y tres acciones claras | 🟠 |
| 9 | No se puede crear ni editar una sección, un curso o una matrícula sin CSV (DA-02, DA-03) | Nueva área **«Datos académicos»** con alta, edición e importación en el mismo lugar (§8) | 🟠 |
| 10 | Importar un CSV parcial **borra** datos (DA-01) | Importación en modo «agregar y actualizar» por defecto, con vista previa de cambios | 🟠 |
| 11 | Las métricas del Inicio no reflejan el trabajo de Coordinación (M-01) | Cuatro KPI que piden acción (§7) | 🟠 |
| 12 | Playfair e Inter no combinan y la jerarquía se aplana (T-06) | **Inter como única familia** del producto | 🟡 |
| 13 | La navegación esconde 9 de 18 destinos y el contenido no usa la pantalla (L-01, L-02) | Barra lateral agrupada y área de trabajo fluida | 🟡 |
| 14 | El PDF exportado no parece un documento institucional (P-01) | Formato de documento común, generado en el backend (§9) | 🟡 |

### 1.2 Decisiones que se proponen

1. **Una sola tipografía:** Inter en todo el producto; el logo SVG queda como única pieza de marca.
2. **Una sola forma de mantener datos:** cada tipo de dato (secciones, docentes, alumnos) tiene una lista con alta, edición individual, edición en lote e importación. Cargar datos y darlos de alta dejan de ser pantallas distintas.
3. **Importar nunca borra sin avisar:** el modo por defecto agrega y actualiza; reemplazar es una opción explícita que muestra qué se quitará.
4. **El reporte del SUM en PDF es la vía principal** para iniciar el periodo; los CSV quedan como alternativa.
5. **Barra lateral** en escritorio, con contadores de pendientes.

---

## 2. Flujo A · Preparar el periodo y asignar aulas

**Recorrido actual:** Periodos → Carga de datos (4 tarjetas) → Inicio: «Asignar aulas del periodo» → Comprobación → revisar pendientes → Informe de salones.

### A-01 · El Inicio no recuerda la última asignación 🔴

> ✅ **Resuelto en `7edc23d`.** El Inicio lee la última corrida de `GET /admin/asignaciones/ultima`.

- **Dónde:** Inicio de Coordinación (`pages/admin/InicioAdmin.tsx`, tarjeta de asignación y de comprobación).
- **Qué pasa:** después de recargar, la tarjeta dice «Asigna las aulas del periodo…» y la comprobación, «Corre la asignación para ver el veredicto», aunque el Historial tiene «Comprobación correcta: 228 asignaciones revisadas — 26 nov., 12:28».
- **Por qué importa:** Coordinación no sabe si el periodo ya está asignado ni si la última corrida salió bien, y puede volver a asignar sin necesidad.
- **Causa:** el resumen de la corrida vive en el estado local de la pantalla (`resumenCorrida` en `useState`) y se pierde al recargar o al cambiar de pantalla.
- **Solución:**
  - Backend: `GET /admin/asignaciones/ultima?periodo=` que devuelva la fecha, el origen (manual o automática), los totales (asignadas, mantenidas, escaladas) y el veredicto de la comprobación. Los datos ya están en el historial de asignaciones y en el registro de actividad.
  - La tarjeta muestra: «Última asignación: 26 nov., 12:28 · automática · 228 revisadas · ✅ Conforme · [Ver en el Historial] [Asignar de nuevo]».
- **Listo cuando:** al recargar el Inicio se ve la última corrida con su fecha, origen y veredicto.
- **Relacionado:** F-10 (la versión funcional), M-01.

### UI-01 · El Inicio dice «Todas tienen un espacio asignado» sin haber asignado 🔴

> ✅ **Resuelto en `6d232a0`.**

- **Dónde:** Inicio de Coordinación; `InicioAdmin.tsx:313-318`.
- **Qué pasa:** con la base recién cargada (228 secciones, ninguna corrida), «Secciones que requieren revisión» dice «No hay secciones pendientes de revisión. Todas tienen un espacio asignado».
- **Por qué importa:** es un dato falso: Coordinación puede creer que el periodo ya está listo.
- **Causa:** la frase se elige con «0 escaladas y 0 incompletas», sin comprobar que exista alguna asignación.
- **Solución:** distinguir «sin asignar» («228 secciones todavía no tienen aula», con el botón de asignar) de «todo asignado».
- **Listo cuando:** antes de la primera corrida no se afirma que hay aulas asignadas.
- **Relacionado:** A-01, F-10.

### A-02 · Carga de datos dice «Sin cargar» cuando los datos existen 🟠

> ✅ **Resuelto en `f1dba71`, `7b3e023` y `f989da1`.**

- **Dónde:** Carga de datos (`pages/admin/CargaDatos.tsx`).
- **Qué pasa:** «Matrículas» y «Docentes» aparecen como «Sin cargar», pero esos datos existen en la base (se crearon con el seed o con altas individuales).
- **Por qué importa:** Coordinación puede volver a importar sobre datos buenos, y con DA-01 eso borra matrículas.
- **Causa:** el estado solo refleja si hubo una carga por CSV en el periodo, no lo que hay en la base.
- **Solución:** calcular el estado de cada tipo de dato sobre la base, con `GET /admin/periodo/estado`: «116 secciones · 3 sin horario · 1 sin docente». Es el panel «Estado del periodo» de §8.3.
- **Listo cuando:** el estado de cada dato coincide con lo que hay en la base, venga de donde venga.
- **Relacionado:** A-03, §8.3.

### A-03 · El aviso de la carga mezcla dos ideas y no dice cómo desbloquear 🟡

> ✅ **Resuelto en `f1dba71`, `f989da1` y `a516a36`.**

- **Dónde:** `CargaDatos.tsx`.
- **Qué pasa:** «Sigue el orden 1 → 2 → 3 → 4. Si un archivo tiene filas con problemas… no se asignan aulas en ese periodo». Mezcla el orden de carga con el bloqueo de la asignación, y no dice qué hacer.
- **Por qué importa:** Coordinación lee que «no se asignan aulas», pero no sabe qué archivo ni qué fila lo impide, así que no puede desbloquear la asignación sin abrir cada carga.
- **Solución:** reemplazarlo por la lista de verificación del periodo (§8.3), que dice qué falta («3 secciones sin horario») y lleva a resolverlo.
- **Listo cuando:** cada bloqueo de la asignación tiene un enlace que lleva a corregirlo.
- **Relacionado:** A-02, A-05.

### A-04 · Los textos de ayuda de la carga se repiten cuatro veces 🟡

> ✅ **Resuelto en `f989da1`.**

- **Dónde:** las cuatro tarjetas de `CargaDatos.tsx`.
- **Qué pasa:** «Se aceptan archivos .csv de hasta 10 MB…» y «Elige un archivo para habilitar la importación» aparecen en cada tarjeta.
- **Por qué importa:** el texto repetido hace que la pantalla parezca más compleja de lo que es y esconde lo que distingue a cada tarjeta.
- **Solución:** decirlo una vez, dentro del asistente de importación (§8.5).
- **Listo cuando:** cada texto de ayuda aparece una sola vez.

### A-05 · La carga y la asignación no forman un recorrido 🟡

> ✅ **Resuelto en `f1dba71`, `f989da1` y `a516a36`.**

- **Dónde:** la asignación vive en el Inicio y la carga en otra pantalla.
- **Qué pasa:** no hay un hilo de «paso X del periodo»; Coordinación tiene que saber que después de cargar se asigna desde el Inicio.
- **Por qué importa:** un usuario nuevo carga los datos y no sabe cuál es el paso siguiente; uno con experiencia tiene que ir y volver entre dos pantallas en cada periodo.
- **Solución:** la lista de verificación del periodo termina con el botón «Asignar aulas» cuando todo está listo.
- **Listo cuando:** desde la carga se llega a asignar sin cambiar de pantalla.
- **Relacionado:** §8.3.

### A-06 · «Cerrar periodo» tiene el mismo estilo que «Actualizar datos» 🟡

> ✅ **Resuelto en `2e85c9b`.**

- **Dónde:** Periodos (`pages/admin/PeriodosAdmin.tsx`).
- **Qué pasa:** la acción que cierra un periodo para siempre se ve igual que la de recargar.
- **Por qué importa:** cerrar un periodo no se puede deshacer (F-01); con el mismo estilo que un botón inofensivo, se puede pulsar por error.
- **Solución:** la regla de T-14: variante de peligro, en un menú «⋯» del periodo, con un diálogo que lista los efectos y pide escribir el código del periodo para confirmar.
- **Listo cuando:** cerrar un periodo exige escribir su código.
- **Relacionado:** T-14, F-01.

### A-07 · Periodos pone el alta arriba, aunque se usa dos veces al año ⚪

> ✅ **Resuelto en `2e85c9b`.**

- **Dónde:** `PeriodosAdmin.tsx`.
- **Qué pasa:** el formulario «Registrar periodo» ocupa la parte de arriba y la lista de periodos, que es lo que se consulta, queda debajo.
- **Por qué importa:** cada visita a Periodos empieza por un formulario que se usa dos veces al año, y el periodo vigente no se ve de un vistazo.
- **Solución:** lista primero (el periodo vigente destacado, los siguientes y los cerrados) y un botón «Registrar periodo» que abre un panel.
- **Listo cuando:** la lista de periodos es lo primero que se ve.

### A-08 · El Informe muestra los días en mayúsculas y sin tilde 🟠

> ✅ **Resuelto en `a210e8c`.**

- **Dónde:** Informe de salones (`pages/admin/ReporteSalones.tsx`).
- **Qué pasa:** «SABADO 10:00-12:00», «MIERCOLES»: el enum del backend sin formatear.
- **Por qué importa:** el Informe es el documento que se presenta a la Escuela.
- **Solución:** el formateador único de T-02: «Sábado 10:00–12:00».
- **Listo cuando:** el Informe y su PDF no muestran ningún día en mayúsculas.
- **Relacionado:** T-02.

### A-09 · El Informe no se puede buscar ni filtrar 🟡

> ✅ **Resuelto en `ea6b37e` y `c90f224`.**

- **Dónde:** `ReporteSalones.tsx`.
- **Qué pasa:** 228 filas sin búsqueda, filtro ni agrupación, y la fila «Sin aula» no enlaza a resolverla.
- **Por qué importa:** para encontrar una sección o un aula en el Informe hay que usar la búsqueda del navegador, y la única fila que pide acción (sin aula) no lleva a resolverla.
- **Solución:**
  - Filtros por ciclo, tipo, día y estado, y búsqueda por curso o docente.
  - Vista agrupada por ciclo (como el SUM) o por aula.
  - La fila sin aula enlaza a la sección.
- **Listo cuando:** se puede encontrar una sección del Informe sin desplazarse por las 228 filas.

### A-10 · La columna Software del Informe está vacía en la mitad de las filas ⚪

> ✅ **Resuelto en `ea6b37e`.**

- **Dónde:** `ReporteSalones.tsx`.
- **Qué pasa:** dice «—» en 121 de 228 filas (las de aulas teóricas).
- **Por qué importa:** una columna casi vacía ocupa ancho en una tabla ya larga, y en el PDF deja la mitad de las celdas con una raya.
- **Solución:** mostrarla solo para laboratorios; en pantalla, como ícono con un tooltip con los programas.
- **Listo cuando:** la columna no ocupa espacio en las filas que no la usan.

### IM-01 · El informe de errores cambia los valores por «N» 🟠

> ✅ **Resuelto en `ddb6b6d`.**

- **Dónde:** *Carga* → «Ver el resultado completo»; `frontend/src/utils/erroresImportacion.ts:16-22`.
- **Qué pasa:** con `demo/pruebas/30-horarios-todo-o-nada.csv`, los títulos dicen «La hora de inicio (N) debe ser menor a la hora de fin (N)», «…en el periodo N-N» y «la franja DOMINGO N de DEMO002-B se repite (ya aparece en la fila N)».
- **Por qué importa:** parece un error del sistema, y el valor solo se ve al desplegar cada grupo.
- **Causa:** `tipoDeError` reemplaza los números por `N` para agrupar, y esa clave se usa como título.
- **Solución:** agrupar por la clave genérica, pero titular con un texto propio por tipo («Hora de inicio posterior a la de fin»). Si el grupo tiene una sola fila, mostrar su mensaje original. Empezar los mensajes con mayúscula.
- **Listo cuando:** ningún título muestra «N» en lugar de un dato.

### IM-02 · «Fila 2» es la fila 3 del archivo 🟠

> ✅ **Resuelto en `ddb6b6d`.**

- **Dónde:** `validacionImportacion.service.ts:34-35` e importadores (`Fila ${i + 1}`).
- **Qué pasa:** en el mismo archivo, la hora invertida está en la línea 3 (la 1 es la cabecera) y el informe dice «Fila 2».
- **Por qué importa:** al corregir en Excel se edita la fila equivocada.
- **Solución:** informar el número de línea de la hoja (`i + 2`), también en «ya aparece en la fila…».
- **Listo cuando:** el número coincide con el que muestra Excel.

### IM-03 · La pantalla dice que las filas buenas se guardan, y no se guarda ninguna 🟠

> ✅ **Resuelto en `ddb6b6d`.**

- **Dónde:** aviso superior de *Carga* (`CargaDatos.tsx`).
- **Qué pasa:** el aviso dice «Si un archivo tiene filas con problemas, las demás sí se guardan». Con una fila válida y cuatro con errores, el resultado es «0 guardadas» y «No se guardó ninguna fila».
- **Causa:** el texto quedó anterior a la regla «todo o nada» (Issue 1.16).
- **Solución:** «Si el archivo tiene alguna fila con problemas, no se guarda nada. Corrígelo y súbelo de nuevo».
- **Listo cuando:** el aviso y el resultado dicen lo mismo.
- **Relacionado:** A-03.

### IM-04 · Cargar 3 secciones asigna aulas a todo el periodo sin avisarlo 🟠

> ✅ **Resuelto en `0d95016`.**

- **Dónde:** diálogo «¿Importar este archivo?» y `importacion.service.ts` (`dispararAsignacionSiPeriodoCompleto`).
- **Qué pasa:** el diálogo anuncia «Se creará 1 curso» y «Se agregarán 3 secciones». Al confirmar, además, se asignan **227 secciones** que no tenían aula.
- **Por qué importa:** Coordinación no sabe que está asignando, y la asignación avisa y cambia lo que ven docentes y alumnos.
- **Solución:** decirlo en la confirmación («Después se asignarán las aulas del periodo 2026-2») y dejar desmarcarlo para cargar varios archivos antes de asignar.
- **Listo cuando:** ninguna asignación corre sin estar anunciada antes de confirmar.

### IM-05 · «Cursos procesados» y «alumnos procesados» cuentan filas 🟡

> ✅ **Resuelto en `ddb6b6d`.**

- **Dónde:** resultado de la carga; `cursosSecciones.importer.ts:180` y el importador de matrículas.
- **Qué pasa:** el diálogo anuncia «1 curso» y «6 alumnos nuevos»; el resultado dice «cursos procesados 3» y «alumnos procesados 7». En la base hay 1 curso y 6 alumnos.
- **Causa:** el contador suma una vez por fila.
- **Solución:** contar códigos distintos y usar los mismos conceptos que la vista previa. Escribir «matrículas» con tilde.
- **Listo cuando:** las cifras de antes y después coinciden.

### IM-06 · Un archivo rechazado se registra con filas aceptadas 🟡

> ✅ **Resuelto en `fd715f5`.**

- **Dónde:** `importacionRegistro.service.ts:47-53`, tabla `importaciones`.
- **Qué pasa:** el archivo de 5 filas con 4 errores queda como `aceptadas 1, rechazadas 4`, aunque no se guardó ninguna.
- **Causa:** `filasAceptadas = recibidas - rechazadas`.
- **Solución:** si la carga no se guardó, `filasAceptadas = 0` y un resultado `RECHAZADA`, distinto de la carga parcial.
- **Listo cuando:** el registro coincide con lo guardado.
- **Relacionado:** DA-05.

### IM-07 · Dos alumnos pueden quedar con el mismo correo 🟠

> ✅ **Resuelto en `7b6bbab`.** Alumno.correo pasa a ser único.

- **Dónde:** importador de matrículas; `schema.prisma`, `Alumno.correo` sin `@unique`.
- **Qué pasa:** un CSV con un alumno nuevo que usa el correo de otro se guarda como «Carga completada sin errores», y la vista previa no lo advierte.
- **Por qué importa:** el correo deja de identificar a la persona.
- **Solución:** validar correos repetidos en el archivo y contra la base antes de guardar. Decidir si el modelo exige unicidad. Corregir el comentario de `importacion.service.ts` que la da por hecha.
- **Listo cuando:** el archivo se rechaza indicando la fila y el alumno que ya usa ese correo.

### IM-09 · Tras importar, el archivo sigue «listo para importar» ⚪

> ✅ **Resuelto en `ddb6b6d`.**

- **Dónde:** tarjetas de *Carga*.
- **Qué pasa:** con el resultado ya visible, el archivo sigue seleccionado y «Importar» activo. Los resultados anteriores quedan en pantalla con cifras viejas («4 secciones pendientes» cuando ya queda 1).
- **Solución:** limpiar la selección al terminar y marcar o cerrar los resultados superados.
- **Listo cuando:** no se puede reimportar sin volver a elegir el archivo.

### IM-10 · La vista previa no muestra los avisos ⚪

> ✅ **Resuelto en `ddb6b6d`.**

- **Dónde:** diálogo de confirmación.
- **Qué pasa:** dice «1 aviso: los verás en el resultado», cuando el aviso (un alumno con dos clases a la vez) es justo lo que ayuda a decidir. También sobran líneas como «Se marcarán inactivas 0 secciones», y el resumen dice «1 filas leídas».
- **Solución:** listar los avisos en el diálogo, omitir las líneas en cero y concordar el singular.
- **Listo cuando:** todo aviso se lee antes de confirmar.

---

## 3. Flujo B · Resolver una sección en revisión

Caso real: **Redes y Transmisión de Datos · Grupo 2 · Laboratorio** (`202SW0707`), sábado 10:00–12:00, 6 alumnos, requiere Cisco Packet Tracer, GNS3 y Wireshark.

### 3.1 La tarjeta del Inicio hoy

| Línea | Contenido | Problema |
|---|---|---|
| 1 | «REDES Y TRANSMISIÓN DE DATOS · Grupo 2 · Laboratorio» | Curso en mayúsculas; repite la línea 2 con otro formato |
| 2 | «202SW0707 · 2-LAB · 6 alumnos» | — |
| 3 | Badge «Software faltante» + «Ningún laboratorio disponible en la franja horaria cuenta con el stack de software requerido: [Cisco Packet Tracer, GNS3, Wireshark].» | Mensaje crudo del motor, con corchetes y «stack». Segunda vez que se dice la causa |
| 4 | «Falta Cisco Packet Tracer, GNS3 y Wireshark. Pide a Jefatura que los instale… el sábado 10:00–12:00 (6 alumnos) y luego pulsa Reintentar.» | **Tercera vez** que se dice qué falta. El horario va escondido al final del párrafo |
| 5 | «▸ Código de soporte» → `SOFTWARE_FALTANTE` | Código interno sin utilidad para Coordinación |
| Botones | «Revisar laboratorios» (278 × 44, enlace) y «Reintentar» (103 × 44, botón) | Tamaños distintos. «Revisar laboratorios» abre **Espacios**, sin filtro |

**Lo que falta para decidir:** qué laboratorios tienen el software (Software solo dice «3 laboratorios»); por qué esos no sirven (¿ocupados a esa hora? ¿por qué sección?); que la sección **ya estuvo en «Aula 306 - Laboratorio 07»** y lo perdió el 25 nov. (solo se ve en el Historial); el docente; y qué laboratorios están libres a esa hora.

### 3.2 Solución conjunta: tarjeta de decisión

```
┌───────────────────────────────────────────────────────────────────────────────┐
│ Redes y Transmisión de Datos · Grupo 2 · Laboratorio       [⚠ Falta software] │
│ Sábado 10:00–12:00 · 6 alumnos · Docente F                                    │
│ Antes estaba en Lab 07 · Nuevo (Aula 306) · lo perdió el 25 nov.  [Historial] │
├───────────────────────────────────────────────────────────────────────────────┤
│ Necesita     Cisco Packet Tracer · GNS3 · Wireshark                          │
│ Lo tienen    Lab A · Lab B · Lab C   → ocupados a esa hora (ver quién)       │
│ Libres       Lab D · Lab E           → les falta el software                 │
├───────────────────────────────────────────────────────────────────────────────┤
│ [Pedir instalación en Lab D ▾]   [Asignar a mano ▾]   [Reintentar]           │
└───────────────────────────────────────────────────────────────────────────────┘
```

**Backend:** el mismo `GET /admin/secciones-escaladas/:id/candidatos` de Jefatura (J-01), con los laboratorios que tienen el software y quién los ocupa, y los libres con lo que les falta.

### B-01 · La tarjeta pide hablar con Jefatura, pero el sistema no tiene cómo 🟠

> ✅ **Resuelto en `7749cf8`.**

- **Dónde:** tarjeta de la sección en revisión (`FilaEscalada` en `InicioAdmin.tsx`).
- **Qué pasa:** el texto dice «Pide a Jefatura que los instale», pero no hay ninguna acción para pedírselo; se hace por fuera del sistema.
- **Por qué importa:** el pedido no queda registrado, nadie sabe si Jefatura lo recibió, y la sección puede quedar semanas en revisión.
- **Solución:**
  - **«Pedir instalación»** crea una solicitud para Jefatura con el laboratorio elegido, los programas y una fecha límite. Aparece en los Pendientes de Jefatura (J-06) y en su Inicio.
  - La tarjeta muestra después «Pedido a Jefatura el 27 nov. · pendiente».
  - Cuando Jefatura instala, la sección se reasigna sola (J-03).
- **Listo cuando:** Coordinación pide la instalación desde la tarjeta, y Jefatura la ve en su bandeja.
- **Relacionado:** J-01, J-03, J-19.

### B-02 · Coordinación no puede asignar un aula a mano 🟠

> ✅ **Resuelto en `a860a5c`.**

- **Dónde:** la misma tarjeta y el detalle de la sección.
- **Qué pasa:** si Jefatura no puede instalar, la sección queda sin aula, aunque Coordinación sepa de un laboratorio que serviría.
- **Por qué importa:** Coordinación tiene la autoridad para decidir un aula, pero el sistema no le deja ejercerla; la sección queda sin aula aunque haya una solución conocida.
- **Decisión de producto (27 nov.):** **se permite**, con un motivo.
- **Solución:**
  - **«Asignar a mano»** abre un selector con los espacios libres en todas las franjas de la sección, con capacidad, software que tienen y que les falta.
  - Se fija uno con un motivo obligatorio. Si le falta software o capacidad, se avisa y se pide confirmar.
  - La asignación queda marcada «manual» en el Historial. El motor la respeta: no la mueve al volver a asignar, salvo que el espacio se deshabilite.
  - Backend: `POST /asignaciones/seccion/:id/manual` con `{ espacioIds, motivo }`, y un campo `origen: 'MANUAL'` en la asignación.
- **Listo cuando:** una sección asignada a mano sigue en su espacio después de una corrida completa, y el Historial muestra el motivo.

### B-03 · «Reintentar» no dice si algo cambió 🟡

> ✅ **Resuelto en `88f2c03` y `427fac9`.**

- **Dónde:** botón «Reintentar» de la tarjeta.
- **Qué pasa:** se puede pulsar una y otra vez sin saber si cambió algo desde el último intento.
- **Por qué importa:** Coordinación reintenta a ciegas, y cuando el reintento falla igual no sabe si debe esperar o hacer otra cosa.
- **Solución:**
  - Si no cambió el software de ningún laboratorio ni la ocupación, mostrar «Sin cambios desde el último intento (hace 2 h)».
  - Cuando Jefatura registre la instalación, avisar en la tarjeta: «Ya hay un laboratorio con el software: reintenta». Con J-03 el reintento es automático.
- **Listo cuando:** la tarjeta dice si vale la pena reintentar.

### B-04 · Secciones no se puede filtrar por estado 🟠

> ✅ **Resuelto en `012f851`.**

- **Dónde:** Secciones (`pages/admin/SeccionesAdmin.tsx`; hoy filtra por búsqueda y tipo).
- **Qué pasa:** para encontrar las secciones en revisión hay que recorrer la lista.
- **Por qué importa:** el pendiente más importante de Coordinación (las secciones sin aula) no se puede listar; con 228 secciones, recorrerlas a mano es inviable.
- **Solución:** filtro **Estado** (Con aula, En revisión, Sin horario, Inactiva) y cifras por estado en el encabezado de la lista. El filtro va en la URL, para que otras pantallas enlacen a él.
- **Listo cuando:** `?estado=EN_REVISION` muestra solo esas secciones, con su cifra.
- **Relacionado:** B-06, M-01.

### B-05 · El detalle de la sección no muestra el motivo ni las acciones 🟠

> ✅ **Resuelto en `012f851`.**

- **Dónde:** el cajón de detalle de Secciones (`SeccionesAdmin.tsx:749`).
- **Qué pasa:** dice «Sin aula» y «Asignada el 25 nov.»; no muestra el motivo ni «Reintentar».
- **Por qué importa:** quien abre una sección para entender por qué no tiene aula no encuentra la causa ni una forma de actuar, y tiene que volver al Inicio.
- **Solución:** el detalle de sección (§8.4) incluye el bloque **Aula** con el estado, el motivo legible, la línea de tiempo resumida (C-14) y las mismas tres acciones de la tarjeta.
- **Listo cuando:** desde el detalle de una sección en revisión se ve por qué y se puede actuar.
- **Relacionado:** C-14, §8.4.

### B-06 · «Ver secciones en revisión →» lleva a la lista de abajo 🟡

> ✅ **Resuelto en `427fac9`.**

- **Dónde:** Inicio de Coordinación.
- **Qué pasa:** el enlace de la métrica baja a la lista que está justo debajo en la misma pantalla.
- **Por qué importa:** el enlace promete llevar a algo nuevo y solo desplaza la pantalla; enseña que los enlaces del Inicio no son confiables.
- **Solución:** la métrica lleva a Secciones filtrada por «En revisión» (B-04).
- **Listo cuando:** la métrica abre Secciones con el filtro aplicado.

### B-07 · Los botones de la tarjeta tienen tamaños distintos 🟡

> ✅ **Resuelto en `5151b4c`.** Se creó `GrupoAcciones`.

- **Dónde:** `FilaEscalada` en `InicioAdmin.tsx`.
- **Qué pasa:** los dos botones piden ancho completo, pero su contenedor pasa de `grid` a `sm:flex` desde 640 px y en `flex` cada botón mide su texto: 278 y 103 px. Uno es enlace y el otro, botón.
- **Por qué importa:** dos botones de tamaños y estilos distintos en la misma fila parecen de importancia distinta, y la acción principal no se distingue.
- **Solución:** `GrupoAcciones` (T-09): misma altura, alineados a la derecha, la principal en variante primaria y el ancho por contenido también en móvil.
- **Listo cuando:** los botones de la tarjeta tienen la misma altura y estilo coherente.
- **Relacionado:** T-09.

### B-08 · El texto crudo del motor y su código interno están a la vista 🟡

> ✅ **Resuelto en `88f2c03` y `427fac9`.**

- **Dónde:** la tarjeta; el texto sale de `backend/src/rules/escalamiento.ts:103`.
- **Qué pasa:** «Ningún laboratorio disponible en la franja horaria cuenta con el stack de software requerido: [Cisco Packet Tracer, GNS3, Wireshark]» y el código `SOFTWARE_FALTANTE`.
- **Por qué importa:** es texto para desarrolladores; con corchetes y «stack» no se lee como una explicación.
- **Solución:**
  - El backend devuelve un motivo estructurado: `{ tipo, programas[], franja, espacios[] }`.
  - El frontend lo redacta una sola vez: «Falta Cisco Packet Tracer, GNS3 y Wireshark en los laboratorios libres el sábado 10:00–12:00».
  - El código interno pasa al «Detalle técnico» del Historial.
- **Listo cuando:** ninguna pantalla muestra el texto del motor ni un código en mayúsculas.
- **Relacionado:** F-15.

---

## 4. Flujo C · Espacios, laboratorios y software

### C-01 · El panel muestra solo 50 espacios 🔴

> ✅ **Resuelto en `f609995`.**

- **Dónde:** Espacios, Laboratorios, Historial y la comprobación; `backend/src/services/espacioAdmin.service.ts:260` y `frontend/src/services/admin.ts:207`.
- **Qué pasa:** Espacios dice «50 de 50» y Laboratorios «14 de 14». Faltan Aula 304 - Lab 05, 305 - Lab 06, 306 - Lab 07 y 307 - Lab 08 del Nuevo Pabellón. En el Historial, los espacios que quedan fuera se leen como «un espacio» («202SW0802 · 3-LAB pasó a un espacio»; el 28 nov. se vio en 4 filas).
- **Por qué importa:** 4 laboratorios no se pueden ver ni editar desde el panel; Jefatura no puede actualizar su software y Coordinación no los ve al decidir.
- **Causa:** el backend pagina con `limite ?? 50`, y `obtenerEspacios()` hace una sola petición sin `limite` ni lectura del total.
- **Solución:**
  - **Inmediato:** `obtenerEspacios()` recorre las páginas (o pide `limite=500`), y la UI muestra el `total` del backend.
  - **Definitivo:** paginación en servidor con `Paginador`, como Secciones.
- **Listo cuando:** Espacios muestra todos los espacios del deploy, y QA tiene una prueba que falla si una lista muestra menos elementos que el total.
- **Relacionado:** C-02.

### C-02 · Software y Laboratorios no coinciden en el número de laboratorios 🔴

> ✅ **Resuelto en `f609995`.**

- **Dónde:** Software («En uso: 18 laboratorios») y Laboratorios (14).
- **Qué pasa:** Software dice «En uso: 18 laboratorios» y Laboratorios muestra 14.
- **Por qué importa:** cuando dos pantallas no cuadran, el usuario deja de confiar en las dos; y aquí la cifra correcta es la que no se ve en la lista.
- **Causa:** la de C-01.
- **Solución:** se corrige con C-01. Agregar una prueba de consistencia entre las dos cifras.
- **Listo cuando:** las dos pantallas muestran el mismo número de laboratorios.
- **Relacionado:** C-01.

### C-03 · «En uso» no dice qué laboratorios tienen cada programa 🟠

> ✅ **Resuelto en `1dc406b`.**

- **Dónde:** Software (`pages/admin/SoftwareAdminPage.tsx`).
- **Qué pasa:** la columna dice «3 laboratorios» pero no cuáles.
- **Por qué importa:** para resolver una sección en revisión, Coordinación necesita saber dónde está el programa.
- **Solución:** «En uso» se vuelve un enlace que abre un panel con los laboratorios que lo tienen y las secciones que lo exigen, con un filtro «Le falta a…».
- **Listo cuando:** desde el catálogo se ve en qué laboratorios está cada programa.
- **Relacionado:** J-26.

### C-04 · La categoría «Otro» agrupa 17 de 47 programas 🟡

> ✅ **Resuelto en `1dc406b`.**

- **Dónde:** catálogo de software; enum `CategoriaSoftware` en `schema.prisma:117` (SISTEMA_OPERATIVO, IDE, LENGUAJE, BASE_DATOS, REDES, SIMULACION, OFIMATICA, OTRO).
- **Qué pasa:** la categoría «Otro» agrupa 17 de los 47 programas del catálogo.
- **Por qué importa:** filtrar por categoría no sirve si un tercio está en «Otro»; con J-16, la lista de casillas se agrupa por categoría.
- **Solución:** agregar al enum: DISENO_MODELADO (Figma, StarUML, Bizagi, draw.io, Blender), DATOS_ANALITICA (Power BI, KNIME, Weka), HERRAMIENTAS_DESARROLLO (Git, Docker, Postman, JMeter, Selenium), VIRTUALIZACION (VirtualBox), NAVEGADOR, GESTION_PROYECTOS (GanttProject) y AUTOMATIZACION (UiPath). Una migración reclasifica los 17 programas.
- **Listo cuando:** «Otro» tiene menos de 5 programas.

### C-05 · Espacios con el mismo nombre en los dos pabellones 🟠

> ✅ **Resuelto en `6d60789`.**

- **Dónde:** Secciones, Inicio y Mapa.
- **Qué pasa:** hay dos «Laboratorio 01» (y 02, 03, 04, 08), y dos Aulas 101 a 205 y 301. Secciones e Inicio dicen «Aula 203» sin pabellón; el Mapa usa «NUE-206».
- **Por qué importa:** Coordinación puede asignar, editar o avisar sobre el espacio equivocado.
- **Solución:** el formateador único de T-03: «Aula 203 · Antiguo» en espacios reducidos y «Aula 203 · Antiguo Pabellón, piso 2» en detalles.
- **Listo cuando:** ninguna pantalla del panel muestra un espacio sin pabellón.
- **Relacionado:** T-03, ES-01.

### C-06 · Tres vocabularios para el estado de un espacio 🟡

> ✅ **Resuelto en `6d60789`.**

- **Dónde:** Espacios, Laboratorios y Mapa.
- **Qué pasa:** «En servicio / Fuera de servicio», «Disponible / No asignable» y «se ven sin datos».
- **Por qué importa:** «No asignable» y «Fuera de servicio» parecen lo mismo, y no se sabe si un espacio está roto, ocupado o excluido del motor.
- **Solución:** dos dimensiones separadas: **operativo** («En servicio» o «Fuera de servicio») y **ocupación ahora** («Libre» u «Ocupado hasta 12:00»). Las mismas palabras en todas las pantallas, definidas en `diccionarios.ts`.
- **Listo cuando:** el estado de un espacio se dice igual en las tres pantallas.

### C-07 · El Data center figura como laboratorio 🟡

> ✅ **Resuelto en `ac7a154`.**

- **Dónde:** Espacios, Laboratorios, métricas de Jefatura.
- **Qué pasa:** «Aula 206 - Data center» es un laboratorio con aforo 0 y 34 programas.
- **Por qué importa:** cuenta como laboratorio inactivo (J-22) y aparece en las listas donde se elige un laboratorio.
- **Solución:** un campo `asignable: false` en `Espacio` (o un tipo «No académico»), excluido del motor, de Laboratorios y de las métricas.
- **Listo cuando:** el Data center no aparece entre los laboratorios ni en las métricas.
- **Relacionado:** J-13, J-22.

### C-08 · La barra verde llena en todas las tarjetas de Laboratorios no aporta ⚪

> ✅ **Resuelto en `ac7a154`.**

- **Dónde:** tarjetas de Laboratorios (`pages/admin/LaboratoriosAdminPage.tsx`).
- **Qué pasa:** la barra de aforo está llena y verde en todas las tarjetas, porque ningún laboratorio tiene PCs fuera de servicio.
- **Por qué importa:** un elemento que se ve igual en todas las tarjetas no informa nada y ocupa espacio.
- **Solución:** mostrar la barra solo cuando el aforo real es menor que el nominal, en ámbar. Es el mismo cambio que J-13.
- **Listo cuando:** la barra solo aparece en los laboratorios con aforo reducido.
- **Relacionado:** J-13.

### C-09 · Espacios repite «No aplica» y «Ver detalle» en cada fila 🟡

> ✅ **Resuelto en `6d60789`.**

- **Dónde:** `pages/admin/EspaciosAdmin.tsx`.
- **Qué pasa:** «PCs malogradas: No aplica» en 36 de 50 filas y «Ver detalle» repetido 50 veces.
- **Por qué importa:** en una tabla de 50 filas, el texto repetido hace que cueste encontrar el dato que distingue a cada espacio.
- **Solución:** fila clicable con chevron (T-08); la columna PCs muestra «—» o se oculta al filtrar por aulas teóricas.
- **Listo cuando:** la tabla no repite texto que no aporta.
- **Relacionado:** T-08.

### C-10 · El subtítulo de Espacios habla de un solo pabellón ⚪

> ✅ **Resuelto en `6d60789`.**

- **Dónde:** `EspaciosAdmin.tsx`.
- **Qué pasa:** el subtítulo de Espacios dice «…del pabellón», en singular, aunque la lista incluye los dos pabellones.
- **Por qué importa:** sugiere que faltan los espacios de un pabellón, justo en la pantalla donde ya faltan espacios por C-01.
- **Solución:** «Aulas teóricas y laboratorios de los dos pabellones».
- **Listo cuando:** el subtítulo nombra los dos pabellones.

### C-11 · Cada pantalla ordena los espacios distinto ⚪

> ✅ **Resuelto en `ac7a154`.**

- **Dónde:** «Cambio de laboratorio» (`CambioLaboratorio.tsx`), Espacios (`EspaciosAdmin.tsx`) y Laboratorios.
- **Qué pasa:** Cambio de laboratorio ordena por pabellón; Espacios, por nombre.
- **Por qué importa:** quien busca el mismo espacio en dos pantallas lo encuentra en lugares distintos, y con nombres repetidos entre pabellones (C-05) es fácil elegir el equivocado.
- **Solución:** un mismo orden en todo el sistema: pabellón, piso y número, en una función `compararEspacios` de `utils/etiquetas.ts`.
- **Listo cuando:** todas las listas de espacios usan `compararEspacios`.
- **Relacionado:** J-12.

### C-12 · «Cambio de laboratorio» y «Dictar en laboratorio» se confunden 🟡

> ✅ **Resuelto en `ac7a154`.**

- **Dónde:** menús de Coordinación y de Jefatura.
- **Qué pasa:** las dos entradas del menú empiezan con «laboratorio» y ninguna dice qué hace: una edita el software y las PCs; la otra pide dictar la teoría en el laboratorio.
- **Por qué importa:** un usuario busca «cambiar de laboratorio a una sección» y abre cualquiera de las dos; ninguna hace eso.
- **Solución:** «Cambio de laboratorio» desaparece como pantalla y pasa a ser la edición del detalle de cada laboratorio (J-15). «Dictar en laboratorio» pasa a «Cambios de tipo de aula» (DO-11).
- **Listo cuando:** ninguna entrada del menú se llama «Cambio de laboratorio» ni «Dictar en laboratorio».
- **Relacionado:** J-15, DO-11.

### C-13 · El mapa es pequeño y sus etiquetas no identifican el espacio 🟡

> ✅ **Resuelto en `6d60789`.**

- **Dónde:** Mapa (`pages/admin/MapaAdminPage.tsx`).
- **Qué pasa:** el mapa queda en unos 530 px, y sus etiquetas («LAB», «Adm.») no dicen qué espacio es.
- **Por qué importa:** el mapa es la forma más rápida de ver la ocupación, pero a ese tamaño y con esas etiquetas hay que pulsar cada recinto para saber qué es.
- **Solución:** mapa a todo el ancho con un panel de detalle de unos 360 px; la etiqueta de cada recinto es «Lab 05» o el número de aula.
- **Listo cuando:** se reconoce cada espacio del mapa sin pulsarlo.

### C-14 · El detalle de la sección no enlaza a su historial 🟡

> ✅ **Resuelto en `b5308ec`.**

- **Dónde:** el detalle de Secciones (`SeccionesAdmin.tsx:749`) y la tarjeta de la sección en revisión del Inicio.
- **Qué pasa:** la línea de tiempo de una sección existe (`components/admin/LineaTiempoSeccion.tsx`), pero solo se abre desde el Historial, buscando la sección. El detalle de la sección solo dice «Asignada el 25 nov.».
- **Por qué importa:** para saber por qué una sección cambió de aula o perdió su laboratorio, hay que salir del detalle, ir al Historial y buscarla de nuevo. Es el dato que falta en la tarjeta de decisión (§3.1: «lo perdió el 25 nov.»).
- **Solución:**
  - En el detalle de la sección, un bloque **«Historial»** con los tres últimos eventos («25 nov. · Pasó a revisión: falta software · 13 oct. · Asignada a Lab 07 · Nuevo») y «Ver todo», que abre el Historial filtrado por esa sección.
  - En la tarjeta de decisión, «Antes estaba en Lab 07 · lo perdió el 25 nov.», con el mismo enlace.
  - Reutilizar `LineaTiempoSeccion` y `GET /admin/asignaciones/historial?seccionId=`, que ya existen.
- **Listo cuando:** desde el detalle de una sección se ve su historial sin buscarla en otra pantalla.
- **Relacionado:** B-05, J-36, L-05.

### UI-03 · «Nuevo espacio» se abre con los campos en rojo 🟠

> ✅ **Resuelto en `6d232a0`.**

- **Dónde:** *Espacios* → «Nuevo espacio».
- **Qué pasa:** antes de escribir, código, pabellón, piso y capacidad muestran su error, y «Crear espacio» está desactivado. «Tipo de espacio» aparece dos veces seguidas y «Pabellón» es texto libre.
- **Por qué importa:** parece que algo ya falló; un pabellón escrito distinto crea uno nuevo en los filtros.
- **Solución:** mostrar cada error al salir del campo o al intentar guardar; dejar un solo rótulo; elegir el pabellón de una lista.
- **Listo cuando:** el formulario se abre sin errores.

### AC-02 · Las aulas con el mismo nombre abren y editan la del otro pabellón 🔴

> ✅ **Resuelto en `0d266fd`.**

- **Dónde:** *Espacios* → «Ver detalle» y «Editar espacio»; `EspaciosAdmin.tsx:338` y `:407`.
- **Qué pasa:** al pulsar «Ver detalle» del Aula 105 del Nuevo Pabellón se abre la del Antiguo (41 puestos), y «Editar espacio» carga sus datos. Hay 14 nombres repetidos entre los dos pabellones.
- **Por qué importa:** Coordinación puede cambiar el aforo o deshabilitar el aula equivocada, y la del Nuevo Pabellón no se puede abrir.
- **Causa:** el detalle se guarda en la URL por `identificador` (`?espacio=Aula+105`) y se busca la primera coincidencia.
- **Solución:** usar el `id` del espacio en la URL, como ya hace Secciones, y mostrar el pabellón en el título del panel.
- **Listo cuando:** cada fila abre su propio espacio, también al recargar.
- **Relacionado:** C-05, C-01.

---

## 5. Flujo D · Bandejas de pendientes

| Pantalla | Pestañas hoy | Historial | Contador en Inicio |
|---|---|---|---|
| Alertas | Por tipo: Todas, Software, Capacidad, Accesibilidad | ❌ | ✅ |
| Accesibilidad | Pendientes · Aprobadas | Parcial | ❌ |
| Dictar en laboratorio | Pendientes · Resueltas | ✅ | ❌ |
| Solicitudes de software | Pendientes · Aprobadas · Rechazadas · Todas | ✅ | ❌ |
| Incidencias | — (Coordinación sin permiso) | — | ✅ pero lleva a acceso denegado |

### D-01 · «Ver incidencias →» abre «Acceso no autorizado» 🔴

> ✅ **Resuelto en `75af5a5`.** Junto con F-02.

- **Dónde:** Inicio de Coordinación (`InicioAdmin.tsx`).
- **Qué pasa:** la métrica «Incidencias pendientes» enlaza a una página que Coordinación no puede abrir.
- **Por qué importa:** la métrica cuenta algo que Coordinación no puede atender, y su enlace termina en un error.
- **Decisión de producto (27 nov.):** Jefatura atiende todas las incidencias (F-02).
- **Solución:** la métrica y el enlace salen del Inicio de Coordinación.
- **Listo cuando:** el Inicio de Coordinación no muestra incidencias.
- **Relacionado:** F-02, F-18.

### D-02 · Cuatro esquemas de pestañas para el mismo patrón 🟡

> ✅ **Resuelto en `2de9aad`.**

- **Dónde:** Alertas, Accesibilidad, Dictar en laboratorio y Solicitudes de software.
- **Qué pasa:** cada bandeja divide los pedidos de otra forma (tabla de arriba).
- **Por qué importa:** cada bandeja se aprende de nuevo, y es fácil no ver una solicitud porque está en una pestaña que en otra bandeja se llama distinto.
- **Solución:** un componente `Bandeja` común: pestañas **Pendientes · Resueltas · Todas**, filtro de tipo aparte, la misma tarjeta (quién pide, qué, cuándo, motivo, resolución y quién resolvió) y las mismas acciones (Aprobar, Rechazar con motivo).
- **Listo cuando:** las bandejas de Coordinación y de Jefatura usan el mismo componente.
- **Relacionado:** J-09, J-32, DO-06.

### D-03 · Accesibilidad aparece en dos lugares 🟡

> ✅ **Resuelto en `2de9aad`.**

- **Dónde:** pestaña «Accesibilidad» de Alertas y la pantalla Accesibilidad.
- **Qué pasa:** el subtítulo de Alertas solo habla de software y capacidad, pero tiene una pestaña de Accesibilidad, y además existe la pantalla propia.
- **Por qué importa:** un pedido de accesibilidad puede atenderse desde una pantalla y seguir pendiente en la otra, y no queda claro cuál es la oficial.
- **Solución:** **Alertas** son los problemas que detecta el sistema; las solicitudes que hacen personas (accesibilidad, cambios de tipo de aula, software y clases de un solo día) van a una bandeja **«Solicitudes»** con filtro por tipo. Se quita la pestaña duplicada.
- **Listo cuando:** cada pedido de una persona está en Solicitudes y no en Alertas.
- **Relacionado:** D-02, D-06.

### D-04 · «0 pendientes» repite «Todas (0)» ⚪

> ✅ **Resuelto en `2de9aad`.**

- **Dónde:** bandejas de solicitudes de Coordinación.
- **Qué pasa:** junto a las pestañas aparece «0 pendientes», que repite la cifra de la pestaña «Todas (0)».
- **Por qué importa:** una cifra repetida suma ruido y obliga a comprobar si las dos dicen lo mismo.
- **Solución:** quitar el contador suelto; la cifra ya está en la pestaña.
- **Listo cuando:** cada cifra aparece una sola vez.

### D-05 · El motivo del docente no tiene etiqueta y no dice quién resolvió ⚪

> ✅ **Resuelto en `2de9aad`.**

- **Dónde:** tarjetas de las bandejas de solicitudes.
- **Qué pasa:** el texto del docente aparece sin etiqueta, mezclado con el resto de la tarjeta, y una solicitud resuelta no dice quién la resolvió ni cuándo.
- **Por qué importa:** no se distingue lo que escribió el docente de lo que dice el sistema, y no queda constancia de quién tomó la decisión.
- **Solución:** etiquetas «Motivo del docente» y «Resuelta por Coordinación · 25 nov.».
- **Listo cuando:** cada tarjeta etiqueta el motivo del docente y, si está resuelta, quién y cuándo.

### D-06 · Las solicitudes que solo resuelve Coordinación no tienen contador 🟠

> ✅ **Resuelto en `2de9aad`.**

- **Dónde:** Inicio y menú de Coordinación.
- **Qué pasa:** accesibilidad, cambios de tipo de aula y software no tienen contador en ninguna parte.
- **Por qué importa:** un docente o alumno puede esperar días sin que Coordinación sepa que tiene pedidos.
- **Solución:** contador en la barra lateral y KPI «Solicitudes por atender» en el Inicio (M-01).
- **Listo cuando:** toda solicitud pendiente se cuenta en el Inicio.
- **Relacionado:** M-01, D-03.

### AC-16 · Textos de accesibilidad que llaman «alumno» al docente ⚪

> ✅ **Resuelto en `113fa6b`.**

- **Dónde:** *Accesibilidad* de Coordinación.
- **Qué pasa:** el subtítulo dice «Alumnos que pidieron aulas en el piso 1» y, al rechazar el pedido de un docente, «el alumno lo verá».
- **Solución:** «Personas» y «quien lo pidió», según el rol de la solicitud.
- **Listo cuando:** ningún texto llama alumno a un docente.

---

## 6. Flujo E · Cuentas de usuario

### E-01 · No hay directorio de usuarios 🟠

> ✅ **Resuelto en `b72633c` y `f83c2f5`.**

- **Dónde:** Claves (`pages/admin/ClavesAdminPage.tsx`).
- **Qué pasa:** para restablecer una clave hay que escribir un código a ciegas; no hay listas de docentes ni de alumnos.
- **Segunda pasada (28 nov.):** la confirmación repite lo escrito («Se generará una clave nueva para «abc !»»); el nombre aparece recién cuando la clave anterior ya no sirve.
- **Por qué importa:** un error de un dígito restablece la clave de otra persona.
- **Solución:** listas de Docentes y Alumnos en «Datos académicos» (§8), con el estado de la cuenta en cada fila: «Activa», «Debe cambiar la clave inicial», «Sin cuenta». «Restablecer clave» se hace desde la fila o el detalle.
  Mientras no existan las listas, buscar primero y mostrar nombre, rol y código en el diálogo de confirmación.
- **Listo cuando:** se busca a una persona por nombre o código antes de restablecer su clave, y la confirmación muestra su nombre.

### E-02 · «Claves y contraseñas» mezcla mi cuenta con la de otros 🟡

> ✅ **Resuelto en `b72633c` y `f83c2f5`.**

- **Dónde:** `ClavesAdminPage.tsx`.
- **Qué pasa:** la misma pantalla tiene «Cambiar mi clave» y «Restablecer la clave de un docente o alumno».
- **Por qué importa:** son dos tareas distintas, con riesgos distintos; juntas, es fácil cambiar la propia clave creyendo restablecer la de otro, o al revés.
- **Solución:** «Cambiar mi clave» se mueve al menú de la cuenta (L-01); «Restablecer clave» pasa a ser una acción en el detalle de cada docente o alumno.
- **Listo cuando:** cambiar la propia clave está en el menú de la cuenta y restablecer la de otro, en el detalle de esa persona.
- **Relacionado:** E-01, F-19.

### E-03 · Alta de alumnos y Alta de docentes son pantallas sueltas 🟡

> ✅ **Resuelto en `b72633c` y `f83c2f5`.**

- **Dónde:** `AltaAlumnoPage.tsx` y `AltaDocentePage.tsx`.
- **Qué pasa:** cada alta es una pantalla propia, a la que se llega desde la tarjeta «Accesos» del Inicio; después de crear a la persona no hay una lista donde verla.
- **Por qué importa:** crear, ver y editar a una persona están en lugares distintos, y algunos (ver, editar) no existen.
- **Solución:** se reemplazan por el botón «Nuevo» de cada lista en «Datos académicos».
- **Listo cuando:** se crea un docente o un alumno desde su lista, y aparece en ella.
- **Relacionado:** §8.

### E-04 · No se puede desactivar una cuenta 🟡

> ✅ **Resuelto en `b72633c` y `f83c2f5`.**

- **Dónde:** modelo `Cuenta` (`schema.prisma:333`), que no tiene estado.
- **Qué pasa:** no hay forma de quitarle el acceso a una persona sin borrar sus datos; el modelo `Cuenta` no tiene un estado activo o inactivo.
- **Por qué importa:** un docente que deja la Facultad conserva el acceso; la única salida es borrar datos.
- **Solución:** `Cuenta.activa` y `Cuenta.fechaBaja`; el login rechaza las cuentas inactivas. En el detalle: «Desactivar acceso», con motivo, y «Reactivar».
- **Listo cuando:** una cuenta desactivada no puede iniciar sesión y conserva sus datos.

### E-05 · Asteriscos de obligatorio inconsistentes ⚪

> ✅ **Resuelto en `8857ec8`.**

- **Dónde:** formularios de alta y de edición del panel.
- **Qué pasa:** unos formularios marcan los campos obligatorios con asterisco y otros no; algunos subtítulos repiten el rol («Coordinación Académica») en lugar de explicar la pantalla.
- **Por qué importa:** el usuario no sabe qué campos puede dejar vacíos hasta que el formulario falla.
- **Solución:** regla única: se marcan los opcionales («opcional») y no los obligatorios; el subtítulo de cada formulario describe la tarea, no el rol.
- **Listo cuando:** todos los formularios marcan los campos opcionales y ninguno usa asteriscos.

### AC-08 · El alta manual acepta cualquier código y cualquier correo 🟠

> ✅ **Resuelto en `7b6bbab`.** Formatos: alumno de 8 dígitos; docente de 6 a 8 caracteres con a lo sumo una letra; correo @unmsm.edu.pe.

- **Dónde:** *Alta de docentes*; `usuario.service.ts:16-35`.
- **Qué pasa:** se creó un docente con código `abc !` y un correo de Gmail en el campo «Correo institucional». La clave inicial es ese mismo código. En alumnos, según el código, tampoco se exigen los 8 dígitos (no se probó en pantalla).
- **Por qué importa:** el código es el usuario de acceso; un alumno sin 8 dígitos no puede usar la consulta pública.
- **Solución:** validar el formato del código (alumno: 8 dígitos; docente: el patrón que defina la Facultad) y decidir si se exige el dominio institucional. Aplicarlo igual en la importación.
- **Listo cuando:** el formulario explica el formato y rechaza lo que no cumple.
- **Relacionado:** E-03, IM-07.

### AC-15 · Alta y Claves no siguen la disposición del resto del panel 🟡

> ✅ **Resuelto en `e6769d7`.**

- **Dónde:** *Alta de docentes* y *Claves y contraseñas*, en escritorio.
- **Qué pasa:** el contenido es una columna angosta pegada a la izquierda, bajo el título va el nombre del rol en vez de una descripción, no se marca ninguna entrada del menú y tras un alta «Volver al inicio» se estira a todo el ancho, más grande que la acción principal.
- **Solución:** la cabecera y el ancho de las demás pantallas, y los botones del mismo tamaño entre sí.
- **Listo cuando:** estas pantallas se ven como Espacios o Periodos.
- **Relacionado:** E-03, J-26, J-28.

## 7. Las métricas del Inicio

### M-01 · Las métricas del Inicio no piden ninguna acción 🟠

> ✅ **Resuelto en `427fac9`.**

- **Dónde:** Inicio de Coordinación (`InicioAdmin.tsx`).
- **Qué pasa:** de las cinco métricas, dos casi siempre muestran «—» y una lleva a una página que Coordinación no puede abrir (análisis abajo).
- **Segunda pasada (28 nov.):** a 390 px, «Ver alertas», «Ver incidencias» y «Ver historial» miden 24 px de alto, y «Agregar horario», 20 px.
- **Por qué importa:** el Inicio debería decir qué hay que hacer hoy, y no lo dice.
- **Solución:** las cuatro métricas de §7.2, todas pulsables, y la tarjeta de la última asignación (A-01). Toda la tarjeta es el enlace y ningún enlace de acción baja de 44 px de alto en móvil.
- **Listo cuando:** cada métrica del Inicio cuenta un pendiente de Coordinación y lleva a resolverlo. En móvil, ningún enlace de acción baja de 44 px de alto.
- **Relacionado:** A-01, D-01, D-06, J-33.

### 7.1 Análisis de las cinco actuales

| Métrica | Qué cuenta realmente | Veredicto |
|---|---|---|
| Esperan revisión | Secciones escaladas por el motor menos las que solo tienen datos incompletos | ✅ Se queda, renombrada «Secciones sin aula», con el desglose «1 en revisión · 0 sin horario». Su enlace lleva a Secciones filtrada |
| Alertas pendientes | Alertas del sistema sobre espacios | ✅ Se queda |
| Incidencias pendientes | Incidencias de docentes; las atiende **Jefatura** | ❌ Sale: Coordinación no las atiende ni las puede abrir (F-02) |
| Con aula nueva | `resumenCorrida.asignadas`: solo existe tras correr la asignación en esa pestaña | ❌ Casi siempre «—» |
| Conservan la suya | `resumenCorrida.mantenidas`: igual | ❌ Misma razón. Con la anterior describe el **resultado de una corrida**, no un pendiente, y las dos llevan al mismo enlace |

### 7.2 Propuesta

| KPI | Muestra | Lleva a |
|---|---|---|
| **Secciones sin aula** | Total, con el desglose «en revisión · sin horario» | Secciones filtradas |
| **Solicitudes por atender** | Cambios de tipo de aula + accesibilidad + software + clases de un solo día | Bandeja de solicitudes |
| **Alertas pendientes** | Total, con tono rojo si hay de capacidad | Alertas |
| **Datos del periodo** | «Listo para asignar» o «3 secciones sin horario» | Estado del periodo (§8.3) |

Debajo, una **tarjeta de la última asignación** (A-01), que reemplaza la tarjeta guinda y la de comprobación. A su lado, la lista de secciones sin aula con las tarjetas de decisión de §3.2. La tarjeta «Accesos» desaparece porque la barra lateral muestra todos los destinos.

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

### DA-01 · Importar un CSV parcial borra datos 🟠

> ✅ **Resuelto en `f1dba71`, `7b3e023` y `f989da1`.**

- **Dónde:** Carga de datos e importadores (`backend/src/importers/`, `importacion.service.ts`).
- **Qué pasa:** dejar una sección fuera del CSV de cursos la **inactiva**, y las matrículas de cada sección incluida en el CSV **se reemplazan** por completo.
- **Por qué importa:** un archivo con una sola sección nueva desactiva las demás del curso; un CSV con un alumno deja a la sección con ese único alumno. La vista previa (Issue 1.17) muestra a quién quita, con el botón en rojo, pero no hay modo «agregar» ni forma de deshacerlo.
- **Solución:**
  - Importación con `modo: 'agregar' | 'sincronizar'`. Por defecto, **«Agregar y actualizar»**: lo que viene se crea o actualiza, y lo que no viene se deja como está.
  - «Sincronizar» es una opción explícita, con la lista de lo que se retirará y una casilla para confirmarlo.
  - Ampliar la vista previa actual con el antes y el después (§8.5) y «Deshacer» (DA-05).
- **Listo cuando:** importar un CSV con una sola sección no cambia ninguna otra, y QA lo cubre.

### DA-02 · No se puede crear una sección ni un curso sin CSV 🟠

> ✅ **Resuelto en `b72633c` y `de954ed`.**

- **Dónde:** Secciones; no existe `POST /admin/secciones` ni `POST /admin/cursos`.
- **Qué pasa:** abrir una sección nueva a mitad de la matrícula exige armar un CSV; si el CSV trae solo esa sección, las demás del curso quedan inactivas (DA-01).
- **Por qué importa:** las secciones nuevas aparecen sobre todo durante la matrícula, cuando no hay tiempo de armar archivos; y el camino del CSV puede desactivar secciones vigentes.
- **Solución:** «+ Nueva sección» y «Duplicar» en «Datos académicos» (§8.4), con los endpoints de §8.7.
- **Listo cuando:** se crea una sección desde la pantalla, con su horario y docente, sin archivos.

### DA-03 · No se puede matricular ni retirar a un alumno 🟠

> ✅ **Resuelto en `b72633c`, `de954ed` y `537ac92`.**

- **Dónde:** no hay endpoints de matrícula individual.
- **Qué pasa:** la única forma es un CSV, que reemplaza todas las matrículas de la sección (DA-01).
- **Por qué importa:** las rectificaciones y retiros son lo que más cambia durante el periodo; sin una vía individual, cada uno es un riesgo de borrar las demás matrículas.
- **Solución:** «+ Matricular» y «Retirar» en el detalle de la sección, y «Pegar lista» de códigos (§8.4 y §8.6), con `POST` y `DELETE /admin/secciones/:id/matriculas`.
- **Listo cuando:** se matricula y retira a un alumno desde el detalle de la sección.

### DA-04 · La importación del PDF del SUM no tiene pantalla 🟡

> ✅ **Resuelto en `4062eb6`.**

- **Dónde:** `propuesta_importacion_pdf_sum.md` (opción B, analizada).
- **Qué pasa:** el reporte de programación del SUM trae cursos, secciones, horarios y docentes, pero hay que convertirlo a cuatro CSV a mano.
- **Por qué importa:** convertir el reporte a mano es lento y es donde se cuelan los errores (como las filas 106 y 107 de F-12).
- **Solución:** un lector del PDF (`pdfjs-dist`, columnas por posición) que produce las mismas filas que los CSV, dentro del asistente de importación (§8.5), con una pestaña «A confirmar» para lo que el reporte no define.
- **Listo cuando:** el PDF del SUM se importa en el asistente y pasa por los mismos validadores.

### DA-05 · Las cuatro tarjetas de carga pesan igual y no hay historial de importaciones 🟡

> ✅ **Resuelto en `f1dba71`, `7b3e023` y `f989da1`.**

- **Dónde:** `CargaDatos.tsx`.
- **Qué pasa:** cursos, horarios y docentes se cargan una vez por periodo y las matrículas varias veces, pero las cuatro tarjetas pesan igual. No hay registro de qué se importó ni forma de deshacerlo.
- **Segunda pasada (28 nov.):** tras un rechazo y una recarga, la tarjeta muestra «Con errores» y la hora, sin enlace al informe, y esa fecha reemplaza la de la última carga buena.
- **Por qué importa:** después de un error en una importación no se sabe qué cambió ni se puede volver atrás; y la carga más frecuente (matrículas) no está más a mano que las otras.
- **Solución:**
  - Una pestaña «Importaciones» con cada lote: fecha, tipo, origen, quién y resultado, con «Descargar errores» y «Deshacer».
  - Tabla `LoteImportacion` y `POST /importaciones/:id/deshacer` (§8.7).
  - La carga de matrículas como acción frecuente; las demás, en el menú «Importar ▾».
  - Guardar los errores de cada intento, ofrecer «Ver errores» y mostrar aparte la última carga guardada.
- **Listo cuando:** cada importación queda registrada y se puede deshacer durante el periodo. El informe de errores se puede abrir después de recargar.
- **Relacionado:** IM-06, L-05.

**Consecuencia:** tampoco hay listas de docentes ni de alumnos (E-01), así que después de importar no hay dónde ver ni corregir lo que quedó.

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
 │  │ Cálculo I · Docente A │     │          │                   │    │         │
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
Redes y Transmisión de Datos · Grupo 2 · Laboratorio         [⋯]
202SW0707 · Ciclo 7
────────────────────────────────────────────────────────────────
DATOS                                               [Editar]
  Tipo de aula      Laboratorio
  Docente           Apellido Apellido, Nombre (código)   ↗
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

### P-01 · El PDF exportado no parece un documento institucional 🟡

> ✅ **Resuelto en `14a51dc`, `c90f224` y `d2cbc89`.**

- **Dónde:** Informe de salones, botón «Imprimir o guardar como PDF» (`ReporteSalones.tsx:58`, `window.print()`).
- **Qué pasa:** el PDF sale sin cabecera ni número de página, con 228 filas en una sola tabla, Playfair + Inter y un badge ámbar que se pierde en blanco y negro; el navegador agrega su URL al pie (comparación completa en §9.1).
- **Por qué importa:** es el documento que se entrega a la Escuela y se compara con el reporte del SUM.
- **Causa:** se imprime la pantalla; el resultado depende del navegador y de su configuración de impresión.
- **Solución:** generar el PDF en el backend con la plantilla común de §9.2: `GET /admin/reporte.pdf?periodo=`, con cabecera, bloque de datos, tablas por ciclo con bordes, Inter de 8–9 pt, «SIN AULA» en negrita y «Página X de Y». En pantalla, «Descargar PDF» y «Descargar Excel».
- **Listo cuando:** el PDF se ve igual en cualquier equipo, agrupado por ciclo y con número de página.
- **Relacionado:** A-08, T-02.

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
│ │ 202SW0104 -  │ 1  │ Docente A    │ 14  │ Aula 203 · A │ Mié 8-10│ │
│ │ Cálculo I    │1LAB│ Docente B    │     │ Lab 09 · A   │ Mié10-14│ │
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

> ✅ **Resuelto en `a378589`.** Se eligió un estado nuevo, CONCLUIDO, para el periodo anterior; cerrar es un paso aparte que exige escribir el código.

- **Dónde:** Periodos (`PeriodosAdmin.tsx`) y `POST /admin/periodos/:codigo/activar` (`periodo.service.ts:173`).
- **Qué pasa:**
  1. En *Periodos*, registrar `2027-1` (queda «En preparación», sin secciones, horarios ni matrículas).
  2. Activarlo. `2026-2` pasa a CERRADO.
  3. Intentar reactivar `2026-2`: responde «El periodo 2026-2 está cerrado y no se puede reactivar».
  4. Asignar aulas en `2027-1`: responde «conforme» con 0 secciones revisadas.
- **Segunda pasada (28 nov.):** el diálogo avisa que el cierre no se puede deshacer, pero no que 2027-1 no tiene secciones. Tras activarlo, todos los alumnos y docentes quedan sin clases y el Inicio dice «Todas tienen un espacio asignado» (UI-01).
- **Por qué importa:** un clic equivocado (activar `2027-1` en lugar de abrirlo para cargar datos) cierra el semestre en curso, y el error no se puede corregir desde el sistema. El diálogo dice «no se puede deshacer», pero no dice que el periodo nuevo está vacío.
- **Causa:** `activarPeriodo` no comprueba que el periodo tenga datos, y activar uno cierra el anterior en la misma operación.
- **Solución:**
  - **Comprobar que el periodo esté listo:** responder 422 si no tiene secciones, horarios y matrículas. El diálogo muestra los conteos antes de confirmar: «2027-1: 0 secciones · 0 horarios · 0 matrículas. No se puede activar todavía».
  - **Separar las dos acciones:** activar el periodo nuevo deja el anterior en solo consulta; se cierra con una acción propia. Mientras no esté cerrado, una activación equivocada se puede revertir.
  - **Confirmación fuerte** para cerrar: escribir el código del periodo (A-06).
  - **Asignación sin datos:** si el periodo no tiene secciones, la corrida no dice «conforme»: «No hay secciones que asignar en 2027-1».
- **Listo cuando:** no se puede activar un periodo vacío, y activar uno no cierra el anterior. QA cubre los dos casos.
- **Relacionado:** A-06, F-17, UI-01.

### F-04 · Los docentes y alumnos importados no pueden entrar 🔴

> ✅ **Resuelto en `72096ff`.**

- **Dónde:** importadores de docentes y de matrículas, `POST /admin/docentes` y `/admin/alumnos`, y el mensaje del seed; la clave sale de `generarClaveInicial()` (`backend/src/lib/claves.ts:13`).
- **Qué pasa:**
  1. Después del seed, que anuncia «Docentes y alumnos reales: código / código», intentar entrar con el código como clave: «Credenciales inválidas», tanto para docentes como para alumnos.
  2. El importador de docentes y el de matrículas crean la cuenta con una clave aleatoria y el backend la devuelve en la respuesta (`clavesIniciales`), pero la pantalla de *Carga* no la muestra ni permite descargarla: el resultado dice «cuentas creadas 2», sin las claves.
  3. En cambio, el alta individual usa el código como clave.
- **Por qué importa:** tras una carga masiva, ninguna persona importada puede entrar. Coordinación tendría que restablecer la clave de cada una en *Claves*. Y la clave inicial depende de cómo se creó la cuenta.
- **Decisión de producto (27 nov.):** clave aleatoria siempre, sin correo. SAIE no envía correos ni lo hará.
- **Solución:**
  - **Una sola regla:** clave aleatoria para todos, también en el alta individual (el código como clave es adivinable).
  - **Producción:** al terminar una importación que crea cuentas, «Descargar credenciales iniciales» da un CSV y una hoja por sección (código, nombre y clave, una persona por recorte) para imprimir y entregar en la primera clase o por el delegado. La descarga se ofrece una sola vez y queda registrada en Importaciones; después, solo «Restablecer clave».
  - **Alta individual:** muestra la clave generada, como ya lo hace «Restablecer clave».
  - El primer ingreso obliga a cambiar la clave, como ya pasa al restablecerla.
  - **Demo:** el seed usa el mismo mecanismo y escribe las credenciales en `backend/credenciales-demo.csv`, ignorado por git; su mensaje dice dónde están.
  - **Más adelante:** si la importación trae el DNI (también lo necesita F-20), «Activar mi cuenta» con código + DNI evita repartir papeles.
- **Listo cuando:** toda cuenta creada, por importación o alta, tiene una clave que alguien puede entregar, y el mensaje del seed es cierto.

### F-06 · Cambiar el tipo de espacio de una sección no la reasigna ni avisa 🟠

> ✅ **Resuelto en `d82e28d`.**

- **Dónde:** edición de la sección en Secciones y `actualizarSeccion` (`seccionAdmin.service.ts:442`).
- **Qué pasa:** editar `202SW0104 · 1` (teórica, en Aula 201) y cambiar el tipo a **Laboratorio**. Se guarda con `alertas: []`, `advertencias: []` y `reasignacion: null`. La sección sigue en Aula 201, un aula teórica, aunque ahora pide laboratorio.
- **Por qué importa:** la sección queda en un aula que no cumple su requisito hasta la próxima asignación completa, y nadie se entera.
- **Causa:** `actualizarSeccion` reasigna cuando cambia el horario y genera una alerta cuando cambia el software, pero no hace nada cuando cambia el tipo. El verificador lo detecta (`TIPO_HOMOGENEO`), pero recién en la siguiente asignación completa.
- **Solución:** tratar el cambio de tipo como un cambio de horario: reasignar la sección con `ejecutarAsignacionADemanda` y mostrar el resultado («Se movió a Lab 05 · Nuevo» o «Queda en revisión: ningún laboratorio libre a su hora»).
- **Listo cuando:** cambiar el tipo de una sección la reasigna en el momento, y QA lo cubre.

### F-07 · Tras reubicar, el motivo del escalamiento es falso 🟠

> ✅ **Resuelto en `37ff9fb`.**

- **Dónde:** «Reubicar secciones» de una alerta de capacidad (`reubicacion.service.ts:27`) frente a «Reintentar» (`asignacionDemanda.service.ts`).
- **Qué pasa:**
  1. `202SW0104 · 1-LAB` exige MATLAB y GNU Octave, que solo tiene Lab 01, y Lab 01 tiene 11 PCs malogradas.
  2. Coordinación pulsa «Reubicar secciones» en la alerta. La sección queda escalada con «Sin bloque contiguo: existen espacios disponibles con capacidad sumada suficiente (113 vacantes)…».
  3. Pulsar «Reintentar» en la misma sección muestra el motivo correcto: «Software faltante: falta MATLAB 2024a y GNU Octave 9».
- **Por qué importa:** con el primer motivo, Coordinación busca espacios contiguos que no le sirven, en lugar de pedir el software.
- **Causa:** la reubicación diagnostica con su propio orden de filtros (contigüidad antes que software).
- **Solución:** que la reubicación use el mismo diagnóstico que la asignación por sección, filtrando por software antes que por contigüidad.
- **Listo cuando:** las dos rutas dan el mismo motivo para la misma sección; QA lo cubre con un caso que compare los dos.

### F-08 · Aprobar software «para la sección» la deja sin laboratorio posible, sin avisar 🟠

> ✅ **Resuelto en `f4054dc`.**

- **Dónde:** Solicitudes de software (`SolicitudesSoftwareAdminPage.tsx`, `aprobarSolicitud`).
- **Qué pasa:** el docente pide GNU Octave 9 para su sección y Coordinación lo aprueba con «Agregar a la sección». El software entra al catálogo y la sección lo exige como versión **EXACTA**. Ningún laboratorio lo tiene, así que en la siguiente asignación la sección queda en revisión. Nadie se lo dijo a Coordinación al aprobar, ni a Jefatura, que es quien debe instalarlo.
- **Además:** el requisito se agrega como `EXACTA`, mientras que la edición manual y la importación usan `CUALQUIERA` cuando no hay versión. La misma petición termina con reglas distintas según por dónde entró.
- **Por qué importa:** aprobar un pedido le quita el aula a la sección que lo pidió.
- **Solución:**
  - **Vista previa al aprobar:** «Ningún laboratorio tiene GNU Octave 9. La sección quedará en revisión hasta que Jefatura lo instale».
  - **Tarea para Jefatura:** al aprobar, se crea un «Por instalar» en sus Pendientes (J-19).
  - **Misma regla de versión:** `CUALQUIERA` por defecto, o un selector de versión en la aprobación.
- **Listo cuando:** aprobar avisa del efecto, crea la tarea de Jefatura y usa la misma regla de versión que la edición manual.
- **Relacionado:** F-03, J-19, DO-09.

### F-09 · Reubicar puede quitarle el aula a una sección que tenía una 🟠

> ✅ **Resuelto en `13a9402`.** Sin alternativa, la sección conserva su espacio por defecto; dejarla sin aula se elige sección por sección.

- **Dónde:** «Reubicar secciones» de una alerta de capacidad (`reubicacion.service.ts`).
- **Qué pasa:** con 10 PCs malogradas en Lab 01 (11 puestos), reubicar desde la alerta. De 9 secciones, 7 reciben otro laboratorio y 2 (una de 41 alumnos que tenía un bloque de 32 puestos, y otra) quedan **sin ningún espacio**. Su docente, en *Mi horario*, ve la clase sin aula.
- **Segunda pasada (28 nov.):** por faltar 1 y 2 puestos, reubicar dejó sin ningún laboratorio a dos secciones de 50 y 51 alumnos que tenían tres cada una.
- **Por qué importa:** si no hay alternativa, la sección pierde el espacio que tenía aunque fuera algo mejor que nada. El diálogo avisa que «las que no encuentren otro espacio quedarán…», pero no dice cuáles antes de confirmar.
- **Solución:**
  - **Simular antes de confirmar:** «7 cambian de laboratorio; 2 no tienen alternativa». Para esas 2, Coordinación elige: conservar la asignación actual marcada «con capacidad insuficiente», o dejarlas sin aula.
  - **El resultado lista por nombre** las secciones que quedaron sin aula, con enlace a cada una.
- **Listo cuando:** ninguna reubicación deja a una sección sin aula sin que Coordinación lo haya elegido.
- **Relacionado:** J-17.

### F-10 · El Inicio no muestra la última asignación automática 🟠

> ✅ **Resuelto en `7edc23d`.**

- **Dónde:** Inicio de Coordinación.
- **Qué pasa:** asignar el periodo por la API, o con la tarea programada de las 02:00, y abrir el Inicio. Dice «Con aula nueva: — tras asignar», «Conservan la suya: —» y «Corre la asignación para ver el veredicto», aunque hay una corrida conforme de hace minutos con 228 secciones.
- **Por qué importa:** la asignación diaria es automática. Cada mañana, Coordinación ve el Inicio como si nunca se hubiera asignado.
- **Solución:** la de A-01: al cargar, el Inicio lee la última corrida del periodo y muestra su veredicto, su fecha y su origen: «Asignación automática · hoy 02:00 · conforme».
- **Listo cuando:** después de la corrida nocturna, el Inicio la muestra sin que nadie haga nada.
- **Relacionado:** A-01.

### F-21 · Volver a asignar no mejora una sección repartida en dos aulas, y no hay forma de forzarlo 🔴

> ✅ **Resuelto en `b6d0c86`.** Se hizo el motor y «Buscar una mejor aula»; los demás botones quedan para la Etapa 3.

- **Dónde:** el motor (`puedeConservarse` y `espaciosSiguenSirviendo` en `backend/src/rules/orquestadorAsignacion.ts`), la asignación del periodo, `POST /asignaciones/seccion/:id` y «Reorganizar con prioridad» (Issue 2.26).
- **Qué pasa:**
  1. Una sección queda repartida en dos aulas contiguas porque ninguna sola alcanza su aforo.
  2. Se aumenta el aforo de una de las dos, de modo que ahora la sección cabe entera en ella.
  3. Se vuelve a correr la asignación. La sección sigue en las dos aulas.
- **Por qué importa:** alumnos de un mismo grupo separados en dos salones durante todo el periodo, y un aula ocupada que otra sección podría usar. Es grave porque **ningún botón lo arregla a mitad del ciclo**:
  - asignar una sola sección (`POST /asignaciones/seccion/:id`) también recibe la asignación previa y la conserva;
  - «Reorganizar con prioridad» no conserva nada y mueve todas las secciones del periodo, pero solo se permite al inicio del ciclo.
- **Causa:** el motor conserva una asignación vigente siempre que sus espacios «sigan sirviendo»: habilitados, del tipo pedido, con capacidad y software suficientes. No mira si ahora hay una solución mejor. Un bloque de dos aulas sigue siendo válido, así que nunca se reduce.
- **Por qué no recalcular todo en cada corrida:** conservar es intencional (Issue 2.20). La asignación corre sola cada noche; si cada corrida buscara la solución óptima desde cero, un cambio pequeño podría mover decenas de secciones y los alumnos encontrarían otra aula al día siguiente. Por eso la corrección no es reorganizar, sino reemplazar una asignación conservada solo cuando la mejora es clara y medible. El primer criterio es el de este caso (menos espacios para la misma sección); se pueden sumar otros con la misma regla, como volver al piso 1 si una sección con movilidad reducida quedó arriba.
- **Decisión de producto (27 nov.):** siempre se tiene que poder volver a asignar a mano, en cualquier momento del ciclo.
- **Solución automática:**
  - **Conservar solo si no hay un bloque con menos espacios.** Si la asignación previa ocupa más de un espacio, el motor busca un bloque con menos espacios para esa sección; si lo encuentra, la reasigna, y si no, conserva la previa.
  - **Preferir lo que ya tiene:** entre los bloques más chicos, elegir primero uno que sea parte del anterior (aquí, el aula ampliada), para que la mayoría de los alumnos no cambie de salón.
  - **Registrar el motivo** en el Historial: «Reasignada: ahora cabe en un solo espacio (Aula 203 · Antiguo, piso 2)».
- **Solución manual (botones):**

| Dónde | Botón | Qué hace |
|---|---|---|
| Detalle de la sección | **«Buscar una mejor aula»** | Corre el motor para esa sección **sin conservar** la asignación actual y muestra el antes y el después antes de aplicar: «Hoy: Aula 203 y Aula 204 · Antiguo, piso 2 (2 espacios, 70 lugares para 35 alumnos). Propuesta: Aula 203 · Antiguo, piso 2 (40 lugares)». Si no hay nada mejor, lo dice: «La asignación actual ya es la mejor posible». Al aplicar, avisa a los alumnos y al docente por Telegram y queda en el Historial |
| Al guardar un cambio de aforo o de PCs | **«Revisar secciones que podrían mejorar»** | Si el cambio permite que alguna sección quede en menos espacios, un aviso lo dice al guardar («2 secciones podrían quedar en un solo salón con este cambio») y abre la misma vista previa, con «Reasignar» por sección o «Reasignar todas» |
| Asignación del periodo | **«Buscar mejoras»** | Revisa todas las secciones con asignación conservada y lista solo las mejoras claras (menos espacios, piso 1 para movilidad reducida), con su antes y después. Coordinación marca cuáles aplicar. A diferencia de «Reorganizar con prioridad», sirve en cualquier momento del ciclo y no mueve nada que no se elija |

- **Backend:** el mismo endpoint con dos parámetros: `POST /asignaciones/seccion/:id` con `conservar: false` para forzar la búsqueda y `simular: true` para la vista previa sin guardar.
- **Listo cuando:**
  - una sección en dos aulas, a la que se le amplía una, queda en una sola tras volver a asignar (prueba de QA);
  - «Buscar una mejor aula» funciona a mitad del ciclo y muestra el antes y el después antes de aplicar.

### AC-01 · Aprobar «Dictar en laboratorio» puede dejar al curso sin ningún aula 🔴

> ✅ **Resuelto en `e78f5de`.**

- **Dónde:** *Dictar en laboratorio* → «Aprobar»; `fusionLaboratorio.service.ts`.
- **Qué pasa:** al aprobar 202SW0806, grupo 2 (49 alumnos), la teoría se retiró y soltó el Aula 102, y el laboratorio, ya con todas las franjas, quedó en revisión. El curso, que tenía aula para la teoría y tres laboratorios para la práctica, quedó sin ningún espacio. En la prueba, uno de los laboratorios tenía 14 PCs marcadas como malogradas, lo que redujo el espacio disponible.
- **Por qué importa:** una aprobación quita las aulas al grupo en pleno ciclo y no hay botón para deshacerla.
- **Causa:** la teoría se desactiva en una transacción (`:361-384`) y la reasignación corre después; si no encuentra lugar, no se revierte nada.
- **Solución:** simular antes de confirmar. El diálogo dice dónde quedará el grupo o que no hay lugar. Si no hay lugar, no aprobar, o aplicar el cambio solo cuando la reasignación tenga éxito. Redactar el resultado sin código interno: hoy se lee «Aprobada. quedó en revisión: [CONTIGUEDAD_NO_ALCANZADA] … alumnos..».
- **Listo cuando:** ninguna aprobación deja a un grupo sin aula sin que Coordinación lo haya elegido sabiéndolo.
- **Relacionado:** F-09, DO-11.

### AC-04 · El Historial llama «Alerta generada» a una alerta resuelta 🟠

> ✅ **Resuelto en `113fa6b`.**

- **Dónde:** *Historial* → «Registro de actividad»; `frontend/src/utils/diccionarios.ts:60`.
- **Qué pasa:** la fila «Se marcó como resuelta una alerta de software» lleva la etiqueta roja «Alerta generada».
- **Por qué importa:** quien audita lee lo contrario de lo que pasó.
- **Causa:** el evento `ALERTA` se registra al resolver (`alerta.service.ts:258-265`) y su rótulo supone una creación.
- **Solución:** rótulo «Alerta resuelta», en verde, con el rol que la resolvió. Si se registran las creaciones, darles su propio tipo.
- **Listo cuando:** la etiqueta y la frase dicen lo mismo.
- **Relacionado:** L-05.
