# Jefatura de Laboratorios

> Parte de la [auditoría de SAIE](README.md). **Entornos:** el deploy (`develop` en `62c42d3`) para la UI/UX y una copia local con datos para lo funcional. Las decisiones comunes (tipografía, formatos, controles, barra lateral) están en [transversal.md](transversal.md) y no se repiten aquí. **Cada hallazgo trae su solución.**

---

## 0. El trabajo de Jefatura

Jefatura no asigna aulas: **mantiene los laboratorios** para que la asignación funcione. Su trabajo tiene cuatro flujos:

| Flujo | Qué dispara | Qué tiene que lograr |
|---|---|---|
| **A · Desbloquear secciones** | Una sección de laboratorio quedó sin aula porque ningún laboratorio libre a su hora tiene el software | Instalar el software en un laboratorio adecuado y que la sección reciba aula |
| **B · Mantener el estado** | Se instala o desinstala software; una PC se malogra o se repara | Que SAIE refleje el software y el aforo real de cada laboratorio |
| **C · Atender incidencias** | Un docente reporta un problema en un laboratorio | Resolverlo y cerrar la incidencia con un comentario |
| **D · Revisar alertas** | Un cambio de Jefatura dejó a una sección asignada sin el software o sin lugar | Corregir el laboratorio o avisar a Coordinación |

La pregunta para cada pantalla fue: **¿ayuda a terminar uno de estos flujos sin salir a buscar datos a otra parte?**

Severidad: 🔴 bloquea o lleva a error · 🟠 obliga a trabajo extra · 🟡 confunde o se ve descuidado.

---

## 1. Resumen ejecutivo

### 1.1 Problemas principales

| # | Problema | Solución | Sev. |
|---|---|---|---|
| 1 | Para desbloquear una sección, Jefatura tiene que recordar tres programas, adivinar qué laboratorio está libre el sábado de 10:00 a 12:00 y luego esperar a que Coordinación pulse «Reintentar» (J-02). | Tarjeta con los laboratorios candidatos y botón «Instalar en Lab 05», que abre el formulario con el laboratorio y el software ya marcados; al guardar, SAIE reintenta la asignación solo. | 🔴 |
| 2 | Resolver una incidencia de «Equipo que no funciona» o «Falta software» no cambia el laboratorio; hay que ir a otra pantalla y volver a cerrarla (J-08). | Acciones dentro de la incidencia que actualizan el laboratorio y la cierran en un solo paso. | 🟠 |
| 3 | Desmarcar un programa puede dejar sin software a secciones ya asignadas y el formulario no lo advierte (J-16). | Mostrar «Lo piden 3 secciones» junto a cada programa y una vista previa de las alertas antes de guardar. | 🔴 |
| 4 | Las tarjetas de Laboratorios no abren nada: no se ve qué software tiene, cuándo está libre ni sus incidencias (J-11). | Detalle del laboratorio con horario semanal, software, PCs, incidencias e historial. | 🟠 |
| 5 | Las solicitudes de software de los docentes llegan solo a Coordinación, aunque quien instala es Jefatura (J-19). | Las solicitudes aprobadas aparecen en Jefatura como «Por instalar». | 🟠 |
| 6 | Hay tres bandejas separadas (secciones que esperan software, alertas e incidencias) con estilos distintos, y «Alertas: 0» convive con una sección bloqueada por software (J-06). | Una bandeja «Pendientes» con tres tipos y el mismo formato. | 🟠 |

### 1.2 Decisiones que se proponen

1. **Jefatura trabaja desde el laboratorio.** El detalle de cada laboratorio concentra horario, software, PCs, incidencias e historial. «Cambio de laboratorio» deja de ser una pantalla aparte y pasa a ser la edición de ese detalle.
2. **Ningún traspaso manual entre roles.** Cuando Jefatura instala lo que falta, SAIE reintenta la asignación y avisa a Coordinación del resultado. Cuando Coordinación aprueba software, Jefatura recibe la tarea.
3. **Antes de guardar, se ve el efecto.** Todo cambio de software o de PCs muestra qué secciones gana o pierde.
4. **Un solo lugar para lo pendiente,** con el mismo formato de bandeja que Coordinación.

---

## 2. Flujo A · Desbloquear una sección que espera software

Hoy, en el Inicio:

```
Secciones que esperan software (1)
Ningún laboratorio libre a su hora tiene el software que piden. Instálalo en un
laboratorio a tu cargo; después, Coordinación debe pulsar «Reintentar» para asignarles aula.
┌────────────────────────────────────────────────────────────┐
│ REDES Y TRANSMISIÓN DE DATOS · Grupo 2 · Laboratorio       │
│ 202SW0707 · 2-LAB                                          │
│ Falta: Cisco Packet Tracer, GNS3, Wireshark                │
│ Sábado 10:00 – 12:00 · 6 alumnos matriculados              │
└────────────────────────────────────────────────────────────┘
[Instalar en un laboratorio]
```

| ID | Hallazgo | Solución | Sev. |
|---|---|---|---|
| J-01 | Para elegir dónde instalar, falta lo esencial: **qué laboratorios están libres el sábado de 10:00 a 12:00, cuántos lugares tienen y qué les falta.** Jefatura tiene que cruzar a mano la lista de Laboratorios (que solo muestra el estado «ahora») con el catálogo. | Mostrar en la tarjeta los **candidatos**: laboratorios libres a esa hora con aforo suficiente, ordenados por cuántos programas les faltan («Lab 05 · Nuevo: faltan 3 · 21 lugares»). | 🔴 |
| J-02 | «Instalar en un laboratorio» lleva a `/admin/laboratorio` **sin laboratorio ni software marcados** (el enlace no pasa `?lab=`). Hay que elegir el laboratorio en un desplegable de 18 opciones y buscar los tres programas entre 47. | Un botón por candidato, **«Instalar en Lab 05»**, que abre la edición de ese laboratorio con los tres programas ya marcados y resaltados. Solo queda confirmar. | 🔴 |
| J-03 | El texto pide que, después de instalar, **Coordinación pulse «Reintentar»**. Nadie le avisa a Coordinación, así que la sección sigue sin aula hasta que alguien lo note. | Al guardar un cambio que cubre el software de secciones en espera, el backend **reintenta su asignación** y devuelve el resultado: «202SW0707 · 2-LAB quedó asignada a Lab 05». Si no se puede (por ejemplo, porque el laboratorio se ocupó), queda en espera con el motivo actualizado. Coordinación lo ve en su historial. | 🔴 |
| J-04 | La sección se rotula «REDES Y TRANSMISIÓN DE DATOS · Grupo 2 · Laboratorio», con el nombre en mayúsculas tal como viene del SUM, y debajo «202SW0707 · 2-LAB». En Coordinación se lee de otra forma. | Usar el formato único de sección ([Transversal §1.1](transversal.md)): **«202SW0707 · 2-LAB»** como título y «Redes y Transmisión de Datos · Laboratorio» debajo, con el nombre en tipo oración. | 🟡 |
| J-05 | No se dice **quién dicta** ni desde cuándo espera la sección, datos útiles para decidir la urgencia. | Agregar «Docente F · espera desde el 25 nov.». | 🟡 |

**Solución: tarjeta de decisión de Jefatura** (la contraparte de la tarjeta de Coordinación, [Coordinación §3.2](coordinacion.md)):

```
┌──────────────────────────────────────────────────────────────────────┐
│ 202SW0707 · 2-LAB                                  Espera desde 25 nov.│
│ Redes y Transmisión de Datos · Docente F · 6 alumnos                  │
│ Sábado 10:00–12:00 · Falta: Cisco Packet Tracer · GNS3 · Wireshark    │
│ ──────────────────────────────────────────────────────────────────── │
│ Libres a esa hora                                                     │
│  Lab 05 · Nuevo · piso 3     21 lugares   Faltan 3   [Instalar aquí]  │
│  Lab 11 · Antiguo · piso 1   21 lugares   Faltan 3   [Instalar aquí]  │
│ Ya lo tienen, pero están ocupados: Lab 01, 02 y 03 · Nuevo            │
└──────────────────────────────────────────────────────────────────────┘
```

*(Los laboratorios candidatos son de ejemplo.)*

Después de guardar la instalación: aviso «Instalado en Lab 05. 202SW0707 · 2-LAB quedó asignada a Lab 05» y la tarjeta desaparece.

**Backend:** `GET /admin/secciones-escaladas/:id/candidatos` (laboratorios libres en el bloque, con aforo real y software faltante) y, al final de `PUT /admin/laboratorios/:id` (software y PCs), reasignación automática de las secciones escaladas por `SOFTWARE_FALTANTE` que ahora quedan cubiertas, con registro en el historial.

---

## 3. Flujo B · Mantener el estado del laboratorio

### 3.1 «Laboratorios y equipos»

| ID | Hallazgo | Solución | Sev. |
|---|---|---|---|
| J-10 | **«Ocupado» se muestra en rojo con un triángulo de advertencia,** el mismo tono que un problema. Que un laboratorio esté en uso es lo normal. | «Ocupado» en tono neutro o informativo; el rojo y el triángulo solo para «Con alerta» y PCs fuera de servicio. | 🟡 |
| J-11 | **Las tarjetas no abren ningún detalle.** «34 programas» no dice cuáles; no hay horario de la semana, así que no se sabe cuándo está libre para instalar o dar mantenimiento; no se ven sus incidencias ni su historial. | Tarjeta pulsable que abre el **detalle del laboratorio** (§3.3). | 🟠 |
| J-12 | El orden mezcla pabellones por número de aula: «Aula 206 - Data center» (Nuevo) junto a «Aula 206 - Laboratorio 09» (Antiguo), y «Laboratorio 01» a «08» existen en los dos pabellones. Es fácil confundir el laboratorio. | Agrupar por **pabellón y piso**, con encabezados, y usar el nombre corto único «Lab 07 · Nuevo · Aula 306» ([Transversal §1.1](transversal.md), `formatearEspacio`). | 🟠 |
| J-13 | La barra de aforo aparece **llena y verde** («Aforo real 40 de 40 nominal») en todos los laboratorios, porque no hay PCs fuera de servicio. Ocupa espacio sin aportar nada. El Data center muestra «0 de 0», «34 programas» y «Reportar cambio», aunque no es asignable. | Mostrar «40 PCs» y, solo si hay PCs malogradas, «3 fuera de servicio · aforo real 37» en ámbar. Llevar los espacios no asignables a un grupo plegado al final. | 🟡 |
| J-14 | «Ahora: 202SW0607 · Sección 1-LAB, 10:00 – 12:00» no dice el curso ni el docente. | «Ahora: 202SW0607 · 1-LAB · Sistemas Operativos · Docente E · hasta las 12:00». | 🟡 |

### 3.2 «Cambio de laboratorio»

| ID | Hallazgo | Solución | Sev. |
|---|---|---|---|
| J-15 | El nombre **«Cambio de laboratorio»** se lee como «mover una sección a otro laboratorio». En realidad es actualizar el software y las PCs. | Quitarla del menú: pasa a ser **«Editar»** dentro del detalle del laboratorio (§3.3), con los bloques «Software» y «PCs». La ruta `/admin/laboratorio?lab=` puede seguir existiendo como acceso directo. | 🟠 |
| J-16 | La lista de software tiene **47 casillas en orden alfabético**, dentro de un recuadro con su propio desplazamiento, sin categorías. **Desmarcar un programa no advierte** que hay secciones asignadas que lo exigen: la alerta aparece después, en otra pantalla. | Agrupar por categoría, con filtro «Instalados · No instalados». Junto a cada programa instalado, mostrar **«Lo piden 3 secciones»**. Antes de guardar, mostrar un **resumen del efecto**: «Se quita Wireshark: 2 secciones asignadas aquí quedarán sin software (202SW0707 · 1-LAB, …)», con la opción de cancelar. | 🔴 |
| J-17 | Las PCs se reportan con un solo número («Número total de PCs fuera de servicio»), sin decir cuál ni por qué, y sin mostrar el efecto en el aforo. | Conservar el número (es suficiente para la asignación) y agregar: el **efecto en vivo** («Aforo real: 21 → 19 · 1 sección de 21 alumnos quedará sin lugar»), una nota opcional y el vínculo con la incidencia que lo originó, si la hay. | 🟠 |
| J-18 | Hasta elegir el laboratorio, todo el formulario aparece desactivado bajo un desplegable de 18 opciones. | Al entrar desde el detalle, el laboratorio ya está elegido. El desplegable solo queda en el acceso directo, con búsqueda y agrupado por pabellón. | 🟡 |

### 3.3 Solución: detalle del laboratorio

Se abre al pulsar una tarjeta, en el mismo panel lateral que el detalle de sección de Coordinación ([Coordinación §8.4](coordinacion.md)):

```
Lab 07 · Nuevo Pabellón · Aula 306 · piso 3                     [Editar]
21 PCs · 0 fuera de servicio · Libre ahora
──────────────────────────────────────────────────────────────────────
ESTA SEMANA               Lun  Mar  Mié  Jue  Vie  Sáb
  08:00–10:00             ███  ░░░  ███  ░░░  ███  ░░░
  10:00–12:00             ░░░  ███  ░░░  ███  ░░░  ░░░   ← libre para instalar
  …                       (cada bloque ocupado muestra la sección al pasar el cursor)
SOFTWARE (40)                                   [Editar software]
  Redes          Falta: Cisco Packet Tracer · GNS3 · Wireshark
  IDE            Eclipse · IntelliJ IDEA · NetBeans · VS Code …   (ver todo)
PCS                                             [Reportar PCs]
  0 fuera de servicio · aforo real 21
INCIDENCIAS                                     1 pendiente
  Equipo que no funciona · Prioridad alta · hace 2 h          [Atender]
HISTORIAL
  25 nov. · Cambio de software (jefatura) → 202SW0707 · 2-LAB pasó a revisión
```

*(Horario, incidencia e historial de ejemplo.)*

El **historial** responde una pregunta que hoy la interfaz no contesta: por qué una sección perdió su laboratorio. En el deploy, 202SW0707 · 2-LAB estaba asignada a Lab 07 y pasó a revisión el 25 nov.; hoy Lab 07 no tiene ninguno de los tres programas que pide la sección. Ni Jefatura ni Coordinación pueden ver qué cambió ni quién lo hizo.

Al guardar, el formulario actual solo dice «Cambios guardados: …»; no informa las alertas que el cambio generó (verificado en `CambioLaboratorio.tsx`).

---

## 4. Flujo C · Atender incidencias

| ID | Hallazgo | Solución | Sev. |
|---|---|---|---|
| J-08 | Los tipos de incidencia son «Equipo que no funciona», «Falta software» y «Otro problema». **Cerrar una no actualiza el laboratorio:** si una PC se malogró, hay que ir a «Cambio de laboratorio», cambiar el número, volver y cerrar la incidencia con un comentario. | En el detalle de la incidencia, una acción según el tipo: **«Marcar 1 PC fuera de servicio»** o **«Registrar instalación»**. Actualiza el laboratorio y cierra la incidencia con un comentario automático que se puede editar. Y al revés: al guardar un cambio en un laboratorio con incidencias abiertas del mismo tipo, ofrecer cerrarlas. | 🟠 |
| J-09 | La pantalla se llama «Revisión de incidencias» y su subtítulo es «Jefatura de Laboratorios», que no explica nada; en Alertas el subtítulo sí describe la pantalla. El filtro de estado es un selector segmentado y el de prioridad, un desplegable. | Adoptar la plantilla única de bandeja ([Coordinación §5](coordinacion.md)): título igual al del menú, subtítulo que diga qué se atiende, y todos los filtros con el mismo control. | 🟡 |
| J-20 | La incidencia no dice **qué secciones usan el laboratorio** ni si la próxima clase empieza pronto, que es lo que define la urgencia real. | Agregar «Próxima clase: 202SW0607 · 1-LAB, hoy 14:00» en el detalle. La prioridad podría subir sola si la clase es en menos de dos horas. | 🟡 |

---

## 5. Flujo D · Alertas y la bandeja única

| ID | Hallazgo | Solución | Sev. |
|---|---|---|---|
| J-06 | El Inicio dice **«Alertas pendientes: 0»** y el filtro «Software (0)», mientras hay una sección bloqueada por software. Son cosas distintas en el código (las alertas solo nacen de un cambio de Jefatura que afecta a una asignación vigente), pero para Jefatura ambas son «falta software». | Una sola entrada de menú, **«Pendientes»**, con tres pestañas del mismo formato: **Secciones sin software · Incidencias · Alertas por cambios**. Cada tarjeta dice qué pasó, a qué sección o laboratorio afecta y qué hacer, con la acción principal a la derecha. | 🟠 |
| J-07 | El estado vacío dice «No hay alertas de software ni de capacidad», pero el filtro incluye «Accesibilidad». El título es «Centro de alertas» y en el menú, «Alertas». | Textos alineados con los filtros y con el menú. | 🟡 |

---

## 6. Inicio

**Métricas actuales:** Alertas pendientes 0 · Incidencias pendientes 0 · Laboratorios activos 17/18 · PCs operativas 376 · PCs inoperativas 0.

| ID | Hallazgo | Solución | Sev. |
|---|---|---|---|
| J-21 | **«PCs operativas» y «PCs inoperativas» son la misma información:** una es el total menos la otra. «376» en verde no pide ninguna acción. | Una sola métrica: **«PCs fuera de servicio: 0 de 376»**, que al ser mayor que cero dice en qué laboratorios. | 🟡 |
| J-22 | «Laboratorios activos 17/18» cuenta el Data center como laboratorio inactivo: el «1» que falta no es un problema. | Quitarla, o contar solo laboratorios asignables («17 laboratorios»). | 🟡 |
| J-23 | **Lo más urgente no es una métrica:** las secciones que esperan software están en una tarjeta más abajo. | Métricas propuestas: **Secciones sin software** (enlaza a Pendientes), **Incidencias pendientes** (con cuántas son de prioridad alta), **Alertas por cambios** y **PCs fuera de servicio**. | 🟠 |
| J-24 | La lista de accesos (Ver todos mis laboratorios, Alertas de mis laboratorios, Reportar cambio de laboratorio, Catálogo de software, Cambiar mi clave) **repite el menú**. El catálogo y el cambio de clave solo se alcanzan desde ahí. | Quitar la lista. El catálogo pasa al menú como «Software» y el cambio de clave, al menú de la cuenta. | 🟡 |
| J-25 | El mapa «Tus laboratorios en el mapa de ocupación» pinta **todas las aulas del edificio** en verde «Disponible», aunque Jefatura solo gestiona laboratorios (2 en el piso 1). No dice a qué hora corresponde la ocupación. | En Jefatura, resaltar solo los laboratorios y dejar las aulas en gris neutro; poner la hora («Ocupación ahora, 10:24»); al pulsar un laboratorio, abrir su detalle. Otra opción es llevar el mapa a Laboratorios como vista alternativa (Lista · Mapa) y dejar el Inicio para lo pendiente. | 🟡 |

---

## 7. Software: catálogo y solicitudes

| ID | Hallazgo | Solución | Sev. |
|---|---|---|---|
| J-19 | Las **solicitudes de software de los docentes** (`/admin/solicitudes-software`) solo las ve Coordinación. Al aprobarlas, el backend agrega el programa al catálogo y como requisito de la sección, pero **no lo instala ni avisa a Jefatura** (comentario de `aprobarSolicitud`). Jefatura se entera recién cuando la sección queda en revisión. | Al aprobar, crear una tarea **«Por instalar»** en los Pendientes de Jefatura, con el programa, la sección y los laboratorios candidatos (la misma tarjeta del Flujo A). Así se instala antes de que la sección se escale. | 🟠 |
| J-26 | El **catálogo no está en el menú**: se llega desde un acceso del Inicio y la pantalla ofrece «← Volver al inicio». Para Jefatura es de solo consulta. | Entrada **«Software»** en el menú. En la columna «En uso», «18 laboratorios · 1 sección» se puede pulsar y muestra cuáles. | 🟡 |
| J-27 | Jefatura no puede **agregar** un programa al catálogo, aunque es quien lo instala y quien sabe qué versión hay. | Decidir el responsable del catálogo. Si sigue siendo Coordinación, Jefatura necesita al menos un «Proponer programa» que llegue a la bandeja de Coordinación. | 🟡 |

---

## 8. Layout y consistencia visual

Medido en el deploy con una pantalla de 2560 px de ancho.

| ID | Hallazgo | Solución | Sev. |
|---|---|---|---|
| J-28 | **El contenido ocupa 1216 px de 2560 (47 %)** en todas las pantallas. En Laboratorios, eso deja 3 columnas de tarjetas de 397 × 278 px: los 18 laboratorios ocupan 6 filas y obligan a desplazarse unos 1 700 px, mientras sobran 670 px vacíos a cada lado. | El ancho fluido y la barra lateral de la [Transversal §1.3](transversal.md) (L-01, L-02). En Laboratorios, las tarjetas pasan a 5 o 6 columnas y se ofrece una vista de tabla compacta, que ordena por pabellón, piso, estado, PCs fuera de servicio o software. | 🟠 |
| J-29 | Barra superior con 5 entradas sueltas, y el rol se repite: la píldora «Jefatura de Laboratorios» de la cabecera y, otra vez, el subtítulo del H1 en Inicio e Incidencias. | Barra lateral con grupos (§9) y subtítulos que describan la pantalla, no el rol. | 🟡 |
| J-30 | **Tipografía:** el H1 va en Playfair de 30 px y los H2 en Inter de 16 px y peso 700, el mismo tamaño que los títulos de tarjeta («Aula 104 - Laboratorio 08»): no se distingue un nivel del otro. Los textos del plano (números de aula) caen en la `sans-serif` genérica del navegador, porque el SVG no hereda Inter. | La escala única de [Transversal §2](transversal.md) (solo Inter; H1 24/32, H2 18/26, H3 15/22) y `font-family: inherit` en el texto del SVG del mapa. | 🟡 |
| J-31 | «Actualizar datos» es un botón de 166 × 48 px en el lugar de la acción principal en Alertas, Incidencias y Laboratorios, más grande que cualquier acción real de esas pantallas. | Botón de ícono ⟳ con «Actualizado hace 2 min», como en la [Transversal §1.2](transversal.md). | 🟡 |
| J-32 | **Cada bandeja filtra distinto:** en Alertas, 4 pestañas de 145 px; en Incidencias, 3 pestañas de 117 px más un desplegable de prioridad de 320 × 48 px; en Laboratorios, 3 controles de 48 px en una grilla a todo el ancho. | La plantilla única de bandeja: pestañas para el estado y una fila de filtros de 40 px de alto, alineada a la izquierda y del ancho de su contenido. | 🟡 |
| J-33 | En el Inicio, las métricas se abren con un enlace de texto de 16 px («Ver alertas →») y no con toda la tarjeta; debajo, 5 accesos de 497 × 66 px repiten el menú (J-24). | Toda la tarjeta de la métrica es el enlace; se quitan los accesos repetidos. | 🟡 |
| J-34 | En «Cambio de laboratorio», la lista de software es un recuadro de 320 px con su propio desplazamiento: muestra 11 de 47 programas. **«Guardar cambios» queda debajo del borde de la pantalla** (empieza en y = 1018 con una ventana de 945 px de alto), así que, después de marcar, hay que bajar a buscarlo. | Sin recuadro con desplazamiento propio: la lista crece con la página, agrupada por categoría. Una **barra inferior fija** con el estado («2 cambios sin guardar · 1 sección afectada») y los botones Cancelar y Guardar. | 🟠 |
| J-35 | La barra de aforo no tiene `role="progressbar"` ni valor accesible, así que un lector de pantalla no la anuncia. Un `?lab=` inválido en la URL se ignora sin avisar. | Agregar `role="meter"` con `aria-valuenow` y `aria-valuemax`, o quitar la barra (J-13). Si el laboratorio de la URL no existe, avisarlo. | 🟡 |

La flecha de los desplegables pegada al borde también aparece en los filtros de Laboratorios e Incidencias; la corrección es global ([Transversal §1.2](transversal.md)).

---

## 9. Navegación propuesta para Jefatura

Con la misma barra lateral guinda que Coordinación ([Transversal §1.3](transversal.md)):

```
HOY
  Inicio
  Pendientes            3      ← secciones sin software, incidencias y alertas
LABORATORIOS
  Laboratorios                 ← lista o mapa; el detalle incluye editar software y PCs
  Software                     ← catálogo
─────────
  Cambiar mi clave
  Cerrar sesión
```

Pasan de cinco entradas sueltas a cuatro, agrupadas por tarea. Desaparece «Cambio de laboratorio» como pantalla independiente.

### 9.1 Prototipo

Hay un prototipo interactivo (artefacto «SAIE Jefatura de Laboratorios»), con datos de ejemplo y la misma estética y barra lateral que el de Coordinación ([Coordinación §8.9](coordinacion.md)). Muestra:

- **Inicio:** las cuatro métricas propuestas (J-23), todas pulsables; las tareas «Para atender»; y «Laboratorios ahora» con el estado de cada uno.
- **Flujo A completo (J-01 a J-03):** la tarjeta de la sección con los laboratorios libres a su hora. «Instalar aquí» abre ese laboratorio con los programas que faltan ya marcados y resaltados, y su semana con el bloque de la sección. Al guardar, la sección queda asignada y el pendiente desaparece, con la opción de deshacer.
- **Cambios seguros (J-16, J-17):** software agrupado por categoría con «Lo piden N secc.»; al desmarcar uno que piden, el efecto aparece en rojo antes de guardar. Las PCs se ajustan con − y +, con el aforo real resultante en vivo. La barra de Guardar queda fija.
- **Incidencias (J-08):** «Marcar 1 PC fuera de servicio y cerrar» actualiza el laboratorio y cierra la incidencia en un paso.
- **Pendientes (J-06):** una sola bandeja con tres pestañas del mismo formato.
- **Laboratorios (J-11, J-12, J-28):** agrupados por pabellón y piso, con vista de tarjetas o de tabla, y un detalle con la semana, el software, las PCs, las incidencias y el historial.
- **Software (J-26):** el catálogo en el menú, con «Instalado en N laboratorios» pulsable y «Proponer programa».

---

---

## 10. Hallazgos funcionales

Probados en la copia local, con alertas e incidencias reales creadas para la prueba.

### F-05 · Las alertas no se cierran solas cuando su causa desaparece 🟠

**Reproducir (tres casos):**
1. **Software:** Coordinación exige MATLAB en `202SW0104 · 1-LAB` (Lab 01), lo que crea una alerta de software. Jefatura instala MATLAB en Lab 01. La alerta sigue **Pendiente** y sigue diciendo que falta MATLAB.
2. **Capacidad:** Jefatura marca 10 PCs malogradas en Lab 01 y se crea una alerta de capacidad. Luego las deja en 0. La alerta sigue abierta.
3. **Aforo:** Coordinación baja el aforo de Aula 201 a 5 y se crea una alerta. Lo sube a 40. La alerta sigue abierta. Además, si después se deshabilita y se vuelve a habilitar el aula, la alerta acumula «el espacio fue deshabilitado» aunque ya no lo esté.

**Por qué importa:** las bandejas se llenan de alertas que ya no son ciertas, y el Inicio de Jefatura muestra como «Alerta más reciente» un problema que ya resolvió.

**Lo que sí funciona:** la misma causa no crea alertas duplicadas, y «Reubicar» sobre una alerta vencida no movió secciones sin motivo (ver «Lo que funciona bien» en el [README](README.md#lo-que-funciona-bien)).

**Solución:**
- **Reevaluar en cada cambio.** Después de cada cambio de software, PCs, aforo o habilitación, `deteccionAlertas` vuelve a evaluar las alertas abiertas de ese espacio.
- **Cierre automático.** Si ya no hay asignaciones afectadas, la alerta se cierra con la nota «Resuelta automáticamente: se instaló MATLAB 2024a (Jefatura, 27/11 10:40)».
- **Motivo al día.** El motivo se rehace con el estado actual; no se acumula.

### F-15 · La tarjeta de alerta de software arma mal la frase 🟡
**Ver:** en *Alertas* y en el Inicio de Jefatura se lee «Falta instalar en Software incompatible en Aula 207 - Laboratorio 01: 202SW0104 sec. 1-LAB (Aula 207 - Laboratorio 01: MATLAB 2024a).». El frontend recorta el texto libre del motivo.
**Solución:** el backend envía la alerta con datos estructurados (`{ seccion, faltantes: [{ nombre, version }] }`) y el frontend escribe «Falta MATLAB 2024a para 202SW0104 · 1-LAB».

### F-16 · Deshabilitar un espacio crea «Capacidad insuficiente» 🟡
**Ver:** al deshabilitar Aula 201 aparece «Capacidad insuficiente en Aula 201: … (el espacio fue deshabilitado)», bajo el filtro *Capacidad*.
**Solución:** motivo propio, «Espacio deshabilitado: 12 secciones sin aula», con su propia etiqueta.
