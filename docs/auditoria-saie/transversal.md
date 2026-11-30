# Transversal: lo que vale para todos los roles

> Parte de la [auditoría de SAIE](README.md). Aquí va lo que no es de un solo rol: formatos, controles, navegación, tipografía y los fallos técnicos de la API o de los datos de prueba. Cada archivo de rol remite aquí en lugar de repetirlo. Cada hallazgo sigue el [formato común](README.md#formato-de-cada-hallazgo).

---

## 1. Formatos y controles

### 1.1 Resumen: un formato por concepto

| Concepto | Formas encontradas | Formato único | Hallazgo |
|---|---|---|---|
| Sección | «202SW0707 · 2-LAB» · «Grupo 2 · Laboratorio» · «2-LAB» · «202SW0702 · Grupo 2» | «Redes y Transmisión de Datos · Grupo 2 · Laboratorio» | T-01 |
| Día y hora | «Sábado 10:00 – 12:00» · «SABADO 10:00-12:00» · «sábado 10:00–12:00» | «Sábado 10:00–12:00» | T-02 |
| Espacio | «Aula 203» · «Aula 203 / Antiguo Pabellón · piso 2» · «… — Antiguo Pabellón, piso 2» · «NUE-206» | «Aula 203 · Antiguo» / «Aula 203 · Antiguo Pabellón, piso 2» | T-03 |
| Estado de asignación | «Aula confirmada» · «En revisión» · «Anterior» | «Vigente» · «En revisión» · «Reemplazada» | T-04 |
| Personas y cursos | Todo en mayúsculas | Formato título al mostrar | T-05 |
| Estado del espacio | «En servicio» · «Disponible» · «No asignable» | Operativo + ocupación | C-06 |
| Motivo del motor | «…stack de software requerido: […]» | Motivo estructurado, redactado en el frontend | B-08 |

Todos los formateadores viven en `utils/etiquetas.ts`. Se agrega a la guía de revisión de código: **ningún enum ni texto del motor se muestra sin pasar por un formateador.**

### 1.2 Resumen: una regla por tipo de control

| Control | Hoy | Regla | Hallazgo |
|---|---|---|---|
| Acción de la página | 48 px, junto al H1 ✅ | Se mantiene; máximo una primaria por pantalla | — |
| «Actualizar datos» | Botón grande en el lugar de la acción principal | Botón de ícono ⟳ con «Actualizado hace 2 min» | T-07 |
| Acción de fila | Tres formas distintas | Fila clicable y menú «⋯» | T-08 |
| Grupo de acciones | Anchos distintos | `GrupoAcciones` | T-09 |
| Pestañas | Dos estilos | Un solo `SelectorSegmentado` | T-10 |
| Campos | Alturas distintas en una fila | 40 px en filtros, 44 px en formularios | T-11 |
| Flecha de los desplegables | Pegada al borde | Regla global en `index.css` | T-12 |
| Botón de enviar | Tres posiciones | Al pie, a la derecha | T-13 |
| Acción destructiva | Igual que las demás | Variante de peligro con confirmación | T-14 |

### T-01 · Una sección se escribe de cuatro formas, y ninguna dice el curso 🟠

> ✅ **Resuelto en `19bf098` y `4062eb6`.**

- **Dónde:** Inicio de Coordinación y de Jefatura (`pages/admin/InicioAdmin.tsx`), Secciones, Historial, Informe, Alertas y los portales.
- **Qué pasa:** la misma sección aparece como «202SW0707 · 2-LAB», «Grupo 2 · Laboratorio», «2-LAB» o «202SW0702 · Grupo 2». Donde va el código, no va el nombre del curso.
- **Por qué importa:** el código del curso y «2-LAB» son claves internas. Quien lee no sabe de qué curso se trata ni puede reconocer la sección sin cruzarla con otra pantalla. En una alerta o en una tarjeta en revisión, eso decide si se actúa o no.
- **Causa:** cada pantalla arma el texto de la sección por su cuenta; no hay un formateador común.
- **Decisión de producto (27 nov.):** mostrar la sección por su curso y su grupo; el código queda como dato secundario.
- **Solución:**
  - `formatearSeccion(seccion)` en `utils/etiquetas.ts` devuelve **«Redes y Transmisión de Datos · Grupo 2 · Laboratorio»**.
  - El código del curso (`202SW0707`) va como dato secundario, en gris y más pequeño, solo donde sirve para cruzar con el SUM: tablas de Coordinación, importaciones y PDF.
  - Nunca «2-LAB» ni «1-LAB» a la vista.
  - En celdas angostas se abrevia el curso («Redes y Transm. de Datos · G2 · Lab.»), no se reemplaza por el código.
- **Listo cuando:** ninguna pantalla muestra «-LAB» ni una sección solo por su código, y una prueba de `formatearSeccion` cubre teoría y laboratorio.
- **Relacionado:** J-04, J-14, T-05.

### T-02 · El día y la hora se escriben de tres formas 🟡

> ✅ **Resuelto en `a210e8c`.**

- **Dónde:** Informe de salones (`pages/admin/ReporteSalones.tsx`), Inicio y Secciones.
- **Qué pasa:** «Sábado 10:00 – 12:00», «SABADO 10:00-12:00» y «sábado 10:00–12:00». El Informe muestra el enum crudo del backend.
- **Por qué importa:** el Informe es el documento que se presenta; «SABADO» y «MIERCOLES» sin tilde se ven como un error.
- **Solución:** `formatearBloqueHorario(dia, inicio, fin)` en `utils/etiquetas.ts`, que devuelve «Sábado 10:00–12:00» (raya sin espacios), usado en todas las pantallas y en el PDF.
- **Listo cuando:** ningún día se muestra en mayúsculas ni sin tilde.
- **Relacionado:** A-08.

### T-03 · Un espacio se escribe de cuatro formas, a veces sin pabellón 🔴

> ✅ **Resuelto en `83df815`.** El formato único queda en pantallas y avisos.

- **Dónde:** todo el sistema; los casos graves están en ES-01, DO-02 y C-05.
- **Qué pasa:** «Aula 203», «Aula 203 / Antiguo Pabellón · piso 2», «… — Antiguo Pabellón, piso 2» y «NUE-206». Hay dos Aulas 101 a 205 y 301, y dos «Laboratorio 01» a «04» y «08», uno en cada pabellón.
- **Por qué importa:** sin el pabellón, el alumno, el docente o Jefatura pueden ir al espacio equivocado.
- **Solución:** `formatearEspacio(espacio, 'corto' | 'largo')`: corto **«Aula 203 · Antiguo»**, largo **«Aula 203 · Antiguo Pabellón, piso 2»**. Los laboratorios: «Lab 07 · Nuevo (Aula 306)». Nunca solo el número ni el código interno «NUE-206».
- **Listo cuando:** ninguna pantalla muestra un espacio sin pabellón.
- **Relacionado:** ES-01, DO-02, C-05, J-12.

### T-04 · El estado de una asignación tiene tres vocabularios 🟡

> ✅ **Resuelto en `19bf098`.**

- **Dónde:** Secciones, Historial (`pages/admin/AuditoriaAdmin.tsx`), `components/ui/EstadoAsignacion.tsx` y `utils/diccionarios.ts`.
- **Qué pasa:** el mismo estado se dice «Aula confirmada», «En revisión» o «Anterior», según la pantalla.
- **Por qué importa:** «Anterior» no dice si la asignación fue reemplazada, retirada o perdida.
- **Solución:** un solo vocabulario en `diccionarios.ts`: **«Vigente»**, **«En revisión»** y **«Reemplazada»**, con el mismo color en todas las pantallas.
- **Listo cuando:** los tres estados se nombran igual en todo el panel.

### T-05 · Nombres de personas y cursos en mayúsculas 🟡

> ✅ **Resuelto en `19bf098`.**

- **Dónde:** Secciones, Inicio de Jefatura, Informe y el detalle de sección.
- **Qué pasa:** los nombres se muestran como vienen del SUM: «APELLIDO APELLIDO , NOMBRE NOMBRE», con un espacio antes de la coma, y los cursos en mayúsculas.
- **Por qué importa:** el texto en mayúsculas se lee más lento y se ve como un error de carga.
- **Solución:** `formatearNombre()` en `utils/etiquetas.ts`: formato título, sin el espacio antes de la coma («Apellido Apellido, Nombre»), respetando las preposiciones («de», «y»). Los datos se guardan como vienen al importar; solo se formatean al mostrar.
- **Listo cuando:** ningún nombre de persona ni de curso se muestra en mayúsculas.

### T-06 · Tres familias tipográficas que no combinan 🟡

> ✅ **Resuelto en `19bf098`.**

- **Dónde:** `frontend/src/index.css` (`--font-serif`, línea 35) y las clases `font-serif` y `font-mono` de cada pantalla.
- **Qué pasa:** Playfair Display en el H1, Inter en el resto y una monoespaciada en 9 archivos para los códigos. Ver el diagnóstico completo en §2.
- **Por qué importa:** la jerarquía se aplana (el H2 tiene el tamaño del cuerpo) y cada portal se ve distinto.
- **Solución:** Inter como única familia, con la escala de tokens de §2.2.
- **Listo cuando:** `font-serif` y `font-mono` ya no aparecen en la UI, y los títulos usan los tokens de la escala.

### T-07 · «Actualizar datos» ocupa el lugar de la acción principal 🟡

> ✅ **Resuelto en `c3f2510`.**

- **Dónde:** 12 usos en el panel, entre ellos Alertas, Incidencias y Laboratorios.
- **Qué pasa:** un botón de 166 × 48 px en el lugar donde va la acción principal de la pantalla.
- **Por qué importa:** recargar no es lo que el usuario viene a hacer; el botón compite con las acciones reales.
- **Solución:** botón de ícono ⟳ junto al título, con el texto «Actualizado hace 2 min» al lado, en un componente común (`BotonActualizar`).
- **Listo cuando:** ninguna pantalla tiene «Actualizar datos» como botón de texto.
- **Relacionado:** J-31.

### T-08 · Cada tabla abre el detalle de una forma distinta 🟡

> ✅ **Resuelto en `61228bd`, `01d92db` y `833adca`.**

- **Dónde:** Espacios, Secciones, Historial e Incidencias.
- **Qué pasa:** un enlace «Ver detalle», un botón «Editar» con borde o la fila completa clicable, según la pantalla.
- **Por qué importa:** el usuario tiene que descubrir en cada pantalla dónde pulsar.
- **Solución:** toda la fila es clicable y abre el detalle (con foco de teclado y `Enter`); las acciones extra van en un menú «⋯» (`components/ui/MenuMas.tsx`, que ya existe).
- **Listo cuando:** todas las tablas del panel abren el detalle al pulsar la fila.
- **Relacionado:** C-09.

### T-09 · Los botones de un mismo grupo tienen anchos distintos 🟡

> ✅ **Resuelto en `833adca`.**

- **Dónde:** tarjetas del Inicio de Coordinación (`FilaEscalada` en `InicioAdmin.tsx`) y otras tarjetas con dos o más acciones.
- **Qué pasa:** «Revisar laboratorios» mide 278 px y «Reintentar», 103 px, en la misma fila.
- **Por qué importa:** dos botones de tamaños distintos parecen de importancia distinta, y la acción principal no destaca.
- **Solución:** un componente `GrupoAcciones`: misma altura, ancho según el contenido, alineado a la derecha, la acción principal en variante primaria.
- **Listo cuando:** los grupos de acciones usan el componente.
- **Relacionado:** B-07.

### T-10 · Las pestañas tienen dos estilos 🟡

> ✅ **Resuelto en `2de9aad` y `6508ce1`.** Lo reemplaza el rediseño del panel.

- **Dónde:** pestañas en píldora de radio 8 en algunas bandejas y pestañas de ancho completo en otras.
- **Qué pasa:** unas pantallas usan pestañas en píldora de radio 8 y otras, pestañas de ancho completo, para lo mismo: elegir una vista.
- **Por qué importa:** el mismo control con dos formas parece dos controles distintos.
- **Solución:** un solo componente, `SelectorSegmentado`, con radio 12, en todas las pantallas.
- **Listo cuando:** no quedan pestañas implementadas a mano.

### T-11 · Campos de alturas distintas en la misma fila ⚪

> ✅ **Resuelto en `f1110e7`, `61228bd` y `01d92db`.**

- **Dónde:** filtros de varias pantallas.
- **Qué pasa:** un `input` de 48 px junto a un `select` de 44 px.
- **Por qué importa:** campos desalineados en una misma fila se ven descuidados y dificultan leer los filtros como un grupo.
- **Solución:** 40 px en filtros y 44 px en formularios, definidos en `components/ui/campos.ts`.
- **Listo cuando:** los campos de una misma fila tienen la misma altura.

### T-12 · La flecha de los desplegables queda pegada al borde 🟡

> ✅ **Resuelto en `b410c79`.** Sin comprobar en pantalla.

- **Dónde:** los 37 `select` del frontend, entre ellos los filtros de Software, Laboratorios e Incidencias.
- **Qué pasa:** la flecha nativa queda a unos 8 px del borde derecho, mientras el texto empieza a 16 px del borde izquierdo y la esquina tiene radio 12.
- **Por qué importa:** el control se ve descuidado en todas las pantallas que filtran, y en los textos largos la flecha queda encima del texto.
- **Causa:** los `select` comparten `CLASE_CAMPO` con los `input`, y el `px-4` no mueve la flecha nativa.
- **Solución:** una regla global en `index.css` para `select:not([multiple])`: `appearance: none`, una flecha propia (chevron SVG de 16 px en `saie-muted`) con `background-position: right 1rem center` y `padding-right: 2.75rem`, para que el texto largo no la tape. Se ve igual en Chrome, Firefox y Safari, y se corrige en un solo lugar.
- **Listo cuando:** la flecha queda a 16 px del borde en todos los desplegables.

### T-13 · El botón de enviar cambia de lugar entre formularios ⚪

> ✅ **Resuelto en `833adca` y `31b643d`.**

- **Dónde:** formularios del panel y de los portales.
- **Qué pasa:** en algunos formularios ocupa todo el ancho y en otros es pequeño, a la izquierda.
- **Por qué importa:** el usuario busca el botón en un lugar distinto en cada formulario.
- **Solución:** al pie del formulario, a la derecha, junto a «Cancelar».
- **Listo cuando:** todos los formularios del panel siguen la regla.

### T-14 · Las acciones destructivas se ven igual que las demás 🟡

> ✅ **Resuelto en `c3f2510`, `833adca` y `31b643d`.**

- **Dónde:** «Cerrar periodo» (A-06), «Desactivar», «Retirar».
- **Qué pasa:** cerrar un periodo, desactivar o retirar usan el mismo botón que cualquier otra acción y, en algunos casos, no piden confirmación.
- **Por qué importa:** una acción que no se puede deshacer se pulsa con la misma facilidad que «Actualizar».
- **Solución:** variante de peligro de `Boton`, dentro de un menú «⋯» y siempre con `DialogoConfirmacion`. Las que no se pueden deshacer piden escribir el nombre de lo que se borra.
- **Listo cuando:** ninguna acción destructiva es un botón principal a la vista.
- **Relacionado:** A-06.

---

## 2. Tipografía (detalle de T-06)

### 2.1 Diagnóstico

La guía (`07_guia_de_estilos_ui_ux.md`) combina **Playfair Display** para títulos con **Inter** para el resto. **No son compatibles** en este producto:

| Rasgo | Playfair Display | Inter | Efecto al combinarlas |
|---|---|---|---|
| Familia y origen | Serif de transición/didona, de alto contraste, pensada para titulares editoriales | Sans neogrotesca diseñada para pantallas e interfaces | Dos épocas y dos propósitos distintos en la misma línea de lectura |
| Contraste de trazo | Muy alto: trazos finos casi invisibles a menos de 24 px | Bajo y uniforme | El título parece de una revista y el resto de un software |
| Altura de x | Baja | Muy alta | Con el mismo tamaño, Playfair se ve más pequeña y «apretada» |
| Uso en el panel | Solo el H1 de cada pantalla | Todo lo demás, a 14–16 px | Un elemento aislado con otra personalidad se lee como error, no como recurso |

Además: los H2 del panel están en Inter de 16 px (la guía pide serif de 24), así que de un H1 de 30 px se salta al tamaño del cuerpo sin escalón intermedio. El portal del alumno sí usa serif en sus H2, de modo que cada portal se ve distinto. Y una **tercera familia, monoespaciada**, aparece para los códigos.

### 2.2 Decisión recomendada: Inter como única familia

Inter tiene un rango de pesos (100–900) y rasgos (`tabular-nums`, `ss01`, `cv11`) que bastan para toda la jerarquía. Es la elección habitual en herramientas de datos y ya está autoalojada en el proyecto (`@fontsource-variable/inter`).

| Token | Tamaño / interlineado | Peso | Tracking | Uso |
|---|---|---|---|---|
| `--texto-display` | 32 / 40 | 700 | −0.02 em | Home pública y login |
| `--texto-h1` | 24 / 32 | 700 | −0.015 em | Título de pantalla |
| `--texto-h2` | 18 / 26 | 600 | −0.01 em | Secciones de una pantalla |
| `--texto-h3` | 15 / 22 | 600 | 0 | Título de tarjeta o bloque |
| `--texto-kpi` | 30 / 36 | 700 | −0.02 em, `tabular-nums` | Cifras destacadas |
| `--texto-cuerpo` | 14 / 20 | 400 | 0 | Texto, tablas y formularios del panel |
| `--texto-pequeno` | 13 / 18 | 400–500 | 0 | Ayudas y metadatos |
| `--texto-etiqueta` | 12 / 16 | 500 | +0.02 em | Badges y cabeceras de tabla |

Reglas:
- Los **códigos** (cursos, secciones, alumnos) van en Inter 500 con `tabular-nums`; se elimina `font-mono` de la UI.
- La **jerarquía** se hace con tamaño y peso, no con otra familia.
- La **marca** queda en el logo SVG; Playfair se retira de los títulos (se puede conservar solo en el wordmark si el logo la usa).
- El cuerpo del **panel** baja a 14 px; los **portales** de alumno y docente mantienen 16 px, que es mejor en móvil.
- Se actualiza la guía de estilos y se reemplazan las clases sueltas (`font-serif text-xl font-bold`, `text-base font-bold`) por clases de la escala.

*Alternativa, si se quiere conservar un serif institucional:* usar una superfamilia diseñada para convivir, como **Source Serif 4 + Source Sans 3** o **IBM Plex Serif + Plex Sans**, con el serif solo en H1 y H2. No se recomienda para el panel por la densidad de datos.

---

## 3. Navegación y layout

### L-01 · La navegación esconde la mitad de los destinos de Coordinación 🟠

> ✅ **Resuelto en `e6769d7`.**

- **Dónde:** barra superior del panel (`components/admin/LayoutAdmin.tsx`, `BarraPestanas.tsx`, `pestanasDeRol` en `utils/admin.ts`).
- **Qué pasa:** Coordinación tiene 18 destinos: 8 se ven en la barra, 3 van a «Más» incluso en una pantalla de 2560 px, 6 solo se alcanzan desde la tarjeta «Accesos» del Inicio y 1 no tiene entrada.
- **Por qué importa:** pantallas como Periodos, Historial o Claves no se encuentran sin pasar por el Inicio; un usuario nuevo no sabe que existen.
- **Solución:**
  - **Barra lateral** de 240 px (contraíble a 64) con grupos: **Hoy** (Inicio, Alertas, Solicitudes), **Periodo** (Datos académicos, Asignación e historial, Informe), **Infraestructura** (Espacios, Laboratorios, Software, Mapa), **Administración** (Periodos).
  - Al pie: logo, rol, «Cambiar mi clave» y «Cerrar sesión».
  - Contadores de pendientes junto a cada entrada.
  - En móvil, la barra inferior actual con 4 destinos y «Más».
- **Listo cuando:** todo destino del rol está en la barra lateral, y la tarjeta «Accesos» desaparece del Inicio.
- **Relacionado:** J-29, ES-03, Jefatura §9.

### L-02 · El contenido usa menos de la mitad de una pantalla ancha 🟠

> ✅ **Resuelto en `e6769d7`.**

- **Dónde:** `components/ui/Contenedor.tsx` (`max-w-7xl` en paneles y tableros).
- **Qué pasa:** el contenido queda fijo en 1216 px: el 63 % de una pantalla de 1920 px y el 47 % de una de 2560.
- **Por qué importa:** las tablas de 228 filas y las 18 tarjetas de Laboratorios obligan a desplazarse mientras sobran márgenes vacíos.
- **Solución:** ancho por tipo de pantalla, con una prop `ancho` en `LayoutAdmin`: **fluido** para tablas, tableros y mapa; `max-w-4xl` para formularios.
- **Listo cuando:** las pantallas de tablas y tableros ocupan todo el ancho disponible menos la barra lateral.
- **Relacionado:** J-28.

### L-03 · Nada queda fijo al desplazarse en pantallas largas 🟠

> ✅ **Resuelto en `e6769d7`.**

- **Dónde:** Espacios (unos 3 900 px de alto), Historial (4 800) e Informe (20 000); `components/ui/TablaDatos.tsx`.
- **Qué pasa:** al bajar se pierden el título, los filtros y las cabeceras de la tabla.
- **Por qué importa:** en la fila 150 del Informe no se sabe qué columna es cuál ni se puede filtrar sin volver arriba.
- **Solución:** barra lateral fija, cabecera de página (título, acciones y filtros) `sticky` y `thead` `sticky` en `TablaDatos`.
- **Listo cuando:** en las tres pantallas, los filtros y la cabecera de la tabla siguen a la vista al desplazarse.

### L-04 · El detalle tapa la tabla 🟡

> ✅ **Resuelto en `61228bd`, `01d92db` y `3e61e55`.**

- **Dónde:** `components/ui/Drawer.tsx`, usado en Secciones, Espacios e Historial.
- **Qué pasa:** el detalle se abre en un cajón modal que tapa la tabla; para ver otra fila hay que cerrarlo.
- **Por qué importa:** revisar varias filas seguidas (por ejemplo, todas las secciones en revisión) obliga a abrir y cerrar el cajón una y otra vez.
- **Solución:** en pantallas de 1440 px o más, panel lateral fijo (maestro y detalle) que permite recorrer las filas con ↑ y ↓; en pantallas angostas, el cajón actual.
- **Listo cuando:** en una pantalla ancha se puede pasar de una fila a otra sin cerrar el detalle.

### L-05 · El Historial se llena de ruido 🟡

> ✅ **Resuelto en `01d92db`, `3e61e55` y `ade501a`.**

- **Dónde:** Historial, pestañas «Asignaciones» y «Registro de actividad» (`pages/admin/AuditoriaAdmin.tsx`, `utils/historial.ts`).
- **Qué pasa:**
  - después de cada corrida aparece un evento «Comprobación correcta» con un badge rosado, el color de un problema;
  - la fecha se parte en 4 líneas;
  - la misma sección aparece dos veces: la asignación vigente y la reemplazada.
  - en «Registro de actividad», «Comprobación correcta: 232 asignaciones revisadas» lleva una etiqueta rojiza con icono de aviso (28 nov.);
  - aprobar un pedido de piso 1 agregó 16 filas «Comprobación con 3 incumplimientos», una por sección, intercaladas con las asignaciones;
  - las ediciones de laboratorio muestran nombres internos (`pcsMalogradas: 0 → 14`);
  - las importaciones y la aprobación o el rechazo de un pedido de piso 1 no figuran entre los tipos de evento.
- **Por qué importa:** encontrar qué cambió en una sección exige leer eventos que no aportan.
- **Solución:**
  - badge verde o neutro para la comprobación correcta, y la comprobación agrupada dentro del evento de su corrida (`agruparPorCorrida` ya agrupa por corrida);
  - fecha en una línea («26 nov., 12:28»);
  - la asignación reemplazada se pliega bajo la vigente.
  - rojo solo con incumplimientos, y una sola comprobación por operación;
  - textos llanos en lugar de nombres internos;
  - registrar las importaciones y cada decisión de Coordinación.
- **Listo cuando:** cada corrida es un solo bloque con su veredicto, y cada sección aparece una vez por corrida. El color distingue el resultado, y una aprobación se lee como un solo hecho con sus cambios.
- **Relacionado:** C-14, J-36, AC-04, DA-05.

### UI-04 · En móvil, las pestañas de Alertas se enciman 🟠

> ✅ **Resuelto en `093db83`.** Sin comprobar en pantalla.

- **Dónde:** *Centro de alertas*, Coordinación y Jefatura, a 390 px de ancho.
- **Qué pasa:** «Software (0)», «Capacidad (0)» y «Accesibilidad (0)» se superponen y la última queda cortada.
- **Solución:** desplazamiento horizontal o dos filas, sin reducir el área de toque.
- **Listo cuando:** las cuatro pestañas se leen completas a 360 px.

### UI-06 · En móvil, la cabecera corta el nombre del rol 🟡

> ✅ **Resuelto en `093db83`.** Sin comprobar en pantalla.

- **Dónde:** cabecera del panel a 390 px.
- **Qué pasa:** se lee «Coordinación Aca» y «Jefatura de Labo», y «Cerrar sesión» ocupa dos líneas.
- **Solución:** pasar «Cerrar sesión» al menú «Más» o usar el nombre corto del rol.
- **Listo cuando:** nada se corta a 360 px.
- **Relacionado:** F-19, L-01.

---

## 4. Hallazgos funcionales comunes

### F-02 · Las incidencias de aulas teóricas no le llegan a nadie 🔴

> ✅ **Resuelto en `75af5a5`.**

- **Dónde:** Incidencias del docente, la bandeja de Jefatura (`pages/admin/IncidenciasAdminPage.tsx`, `incidenciaAdmin.service.ts`) y el Inicio de Coordinación.
- **Qué pasa:**
  1. Como docente, reportar «El proyector no enciende» en su clase de Aula 201 (aula teórica). Se registra con su número de seguimiento.
  2. Como Jefatura, abrir *Incidencias*: «0 incidencias por atender». El backend solo le devuelve las de sus laboratorios.
  3. Como Coordinación, el Inicio dice «Incidencias pendientes: 1». Al pulsar «Ver incidencias» sale «Acceso no autorizado».
- **Por qué importa:** el docente recibe un número de seguimiento de un reporte que nadie puede abrir. Un proyector o un aula dañada sigue así hasta que alguien se queja por otro canal.
- **Causa:** el backend sí deja a Coordinación listar y cerrar incidencias (`GET /admin/incidencias`), pero el frontend le niega la página; y Jefatura filtra por sus laboratorios.
- **Decisión de producto (27 nov.):** **Jefatura atiende todas las incidencias.** En SAIE hay una sola Jefatura y es el soporte técnico de todos los espacios.
- **Solución:**
  - El backend deja de filtrar por «sus laboratorios»: Jefatura ve y cierra también las de aulas teóricas.
  - Coordinación no las atiende: su Inicio deja de contarlas y el enlace desaparece (D-01).
  - **Contadores honestos:** cada contador del Inicio cuenta solo lo que ese rol puede abrir.
  - El formulario del docente dice «Lo atenderá Soporte técnico (Jefatura)» (DO-10).
- **Listo cuando:**
  - toda incidencia creada, en un aula o en un laboratorio, aparece en la bandeja de Jefatura;
  - QA tiene una prueba automática de eso.
- **Relacionado:** D-01, DO-10, F-18.

### F-12 · La plantilla del seed no pasa el validador y el seed no carga el software 🟠

> ✅ **Resuelto en `291516f`.** El software sale de CSV versionados sacados de la base real; la CI valida esos CSV porque el Excel no está en git.

- **Dónde:** `backend/prisma/seed.ts` y `seed-plantilla.xlsx`.
- **Qué pasa:**
  1. `npx tsx prisma/seed.ts` termina con «El Excel tiene 4 error(es). No se cargó nada»: en `Cursos_Secciones`, filas 106 y 107, el nombre de `202SW0302` trae pegado otro curso («ESTADÍSTICA Y PROBABILIDADES 4.0 1 -- 30 7 -- VIERNES…»), y eso arrastra 2 errores en `Horarios`.
  2. Con esas dos filas corregidas en una copia, el seed carga, pero el catálogo de software queda vacío y ningún laboratorio tiene software.
  3. Por eso `demo/cursos-secciones.csv`, que el README presenta como «carga normal: se guarda», se rechaza con 107 errores `SOFTWARE_NO_REGISTRADO`.
- **Por qué importa:** nadie puede levantar una base de prueba desde el repositorio sin corregir el Excel a mano, y una base sembrada no permite probar ninguna regla de software.
- **Solución:**
  - Corregir las filas 106 y 107 de la plantilla.
  - Agregar a la plantilla las hojas `Software` (catálogo) y `Software_Laboratorios` (instalado), para que el seed deje la base como la del deploy.
  - Un script `npm run seed:validar` (que corre con `SEED_SOLO_VALIDAR=1`) en el CI, cada vez que cambie la plantilla.
- **Listo cuando:** el seed carga sin errores en una base vacía, los laboratorios tienen software y `demo/cursos-secciones.csv` se importa.

### F-13 · Un JSON mal formado responde «Error interno» (500) 🟡

> ✅ **Resuelto en `7c85a72`.**

- **Dónde:** `backend/src/app.ts:43` (`express.json()` sin manejador de error).
- **Qué pasa:** enviar a `POST /docente/incidencias` un cuerpo con un carácter de control dentro de una cadena responde 500 «Error interno del servidor», y el log muestra `SyntaxError` de `body-parser`.
- **Por qué importa:** un error del cliente queda registrado como fallo del servidor y ensucia el monitoreo.
- **Causa:** el manejador `errorDeCuerpo` existe, pero solo para `/import` (`routes/import.routes.ts:33`).
- **Solución:** mover `errorDeCuerpo` a un middleware común y registrarlo en `app.ts` después de `express.json()`, para toda la API: 400 «El cuerpo no es un JSON válido».
- **Listo cuando:** un JSON mal formado responde 400 en cualquier ruta.

### F-14 · Mensajes de validación en inglés 🟡

> ✅ **Resuelto en `5511812`.**

- **Dónde:** esquemas Zod de incidencias, alta de docentes y cambio de clave.
- **Qué pasa:** cerrar una incidencia sin comentario, dar de alta un docente sin `codigoDocente` o cambiar la clave sin `claveActual` responden «Invalid input: expected string, received undefined».
- **Por qué importa:** el mensaje llega tal cual a la pantalla y no dice qué falta.
- **Solución:** configurar Zod en español una sola vez (`z.config(z.locales.es())`) y, en cada campo obligatorio, un mensaje propio: `z.string({ error: 'El comentario es requerido' })`.
- **Listo cuando:** ninguna respuesta 400 de la API está en inglés.

### F-17 · Sin periodo vigente, el panel no lo dice 🟡

> ✅ **Resuelto en `7080e02`.** Las incidencias pendientes siguen visibles sin periodo activo.

- **Dónde:** Inicio de Coordinación y de Jefatura, después de F-01.
- **Qué pasa:** sin ningún periodo vigente, el Inicio de Jefatura se ve normal y sigue mostrando la alerta del periodo cerrado. Pasa lo mismo si el periodo vigente está vacío: el 28 nov., tras activar 2027-1, el Inicio de Coordinación mostraba 7 alertas pendientes del periodo cerrado.
- **Causa:** la lista de alertas no filtra por periodo (`alerta.service.ts:215-221`).
- **Por qué importa:** el usuario trabaja sobre datos de un periodo que ya no existe.
- **Solución:**
  - Aviso fijo en todas las pantallas del panel: «No hay periodo vigente. Activa uno en Periodos», con el enlace solo para Coordinación.
  - Las alertas y bandejas muestran solo lo del periodo vigente.
  - Al cerrar un periodo se cierran sus alertas.
- **Listo cuando:** sin periodo vigente, todas las pantallas lo dicen y no muestran pendientes de otro periodo.
- **Relacionado:** F-01, UI-01.

### F-18 · «Acceso no autorizado» le dice a Coordinación que hable con Coordinación 🟡

> ✅ **Resuelto en `5511812`.**

- **Dónde:** `components/auth/AccesoDenegado.tsx:22`.
- **Qué pasa:** Coordinación, en `/admin/incidencias`, lee «Si crees que es un error, comunícate con Coordinación Académica».
- **Por qué importa:** el mensaje manda a Coordinación a hablar consigo misma; no ayuda a nadie a salir del error.
- **Solución:**
  - El texto depende del rol; a Coordinación no se le muestra esa línea.
  - Ningún enlace lleva a una página que el rol no puede abrir (lo corrige F-02).
- **Listo cuando:** el mensaje nunca remite al propio rol del usuario.
- **Relacionado:** F-02.

### F-19 · Docentes y alumnos no pueden cambiar su clave por iniciativa propia 🟠

> ✅ **Resuelto en `e6769d7`.**

- **Dónde:** la ruta `/cambiar-clave` (`config/rutas.ts:10`, `AppRoutes.tsx:83`) y los menús de los portales.
- **Qué pasa:** la ruta existe para los cuatro roles, pero solo se llega a ella cuando el sistema obliga a cambiar la clave inicial (`RutaProtegida.tsx:44`). Ningún enlace del portal del docente ni del alumno lleva ahí. El panel sí tiene «Claves» y Jefatura tiene «Cambiar mi clave».
- **Por qué importa:** quien sospecha que alguien conoce su clave no puede cambiarla; tiene que pedir a Coordinación que la restablezca.
- **Solución:** «Cambiar mi clave» en el menú de la cuenta de todos los roles, el mismo menú que reúne Configuración, Ayuda y Cerrar sesión (ES-03, L-01).
- **Listo cuando:** desde cualquier portal se llega a cambiar la clave en dos clics.
