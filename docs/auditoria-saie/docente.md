# Portal del docente

> Parte de la [auditoría de SAIE](README.md). **Entorno:** copia local de `develop` (`62c42d3`) con datos sembrados, y una cuenta de docente de prueba con 2 secciones (teoría y laboratorio del mismo curso). Se probaron todas las pantallas en Claude in Chrome y todas las acciones por la API, incluidos los casos límite. Las decisiones comunes (tipografía, formatos, barra lateral) están en [transversal.md](transversal.md). **Cada hallazgo trae su solución.**

El docente consulta su horario y sus aulas, revisa su laboratorio, reporta incidencias y hace tres tipos de pedidos: software, dictar en laboratorio y aulas en el piso 1.

---

## 1. Resumen

| # | Problema | Solución | Sev. |
|---|---|---|---|
| 1 | Un docente puede pedir software para la sección de otro docente (F-03) | Validar que la sección sea suya, como ya lo hace «Dictar en laboratorio» | 🔴 |
| 2 | Los pedidos del docente están en tres lugares distintos, y uno se esconde en una pestaña «Laboratorio» del Horario (DO-06) | Una sola pantalla «Mis solicitudes» con los tres tipos | 🟠 |
| 3 | El pedido de software no deja elegir la sección ni ver el catálogo (DO-09) | Selector de sección y búsqueda en el catálogo antes de pedir | 🟠 |
| 4 | El explorador de espacios es una lista de 49 tarjetas que no abren nada (DO-07) | Agrupar, mostrar el aforo real y abrir el horario de cada espacio | 🟡 |
| 5 | Repetir un pedido de software crea otro (F-11) | Detectar el pendiente repetido | 🟠 |

---

## 2. Inicio

| ID | Hallazgo | Solución | Sev. |
|---|---|---|---|
| DO-01 | El login pide el código con el ejemplo «Ej. D001», pero los códigos reales tienen otra forma (`0A2021`, `07364594`). | Ejemplo con la forma real, o sin ejemplo: «Tu código de docente, el mismo del SUM». | 🟡 |
| DO-02 | La tarjeta de la próxima clase dice «Grupo 1 · Teoría · Teoría Aula 201»: repite «Teoría» y no dice el pabellón, aunque hay un Aula 201 en cada uno. | `formatearEspacio` de [Transversal §1.1](transversal.md): «Aula 201 · Nuevo Pabellón, piso 2». | 🟠 |
| DO-03 | «28 alumnos a cargo» suma la teoría (14) y el laboratorio (14) del mismo grupo; si son los mismos alumnos, se cuentan dos veces. | Contar alumnos distintos («14 alumnos en 1 curso»), o rotular «28 matrículas». | 🟡 |
| DO-04 | El formulario «Aulas en el piso 1» ocupa el Inicio para siempre, aunque se usa una vez. Su campo de fecha no tiene nombre accesible. | Moverlo a «Mis solicitudes» (DO-06) y dejar en el Inicio solo su estado si hay uno pendiente o aprobado. `aria-label` en el campo de fecha. | 🟡 |

## 3. Horario

| ID | Hallazgo | Solución | Sev. |
|---|---|---|---|
| DO-05 | La vista de día abre en «hoy», que puede no tener clases («Hoy no tienes clases programadas»), en lugar del próximo día con clases. Cada clase repite «Docente: [el propio docente]». | Abrir en el próximo día con clases. No mostrar el docente en el portal del propio docente. | ⚪ |
| DO-06 | **Las solicitudes están repartidas:** «Aulas en el piso 1» en el Inicio, «Dictar en laboratorio» como pestaña «Laboratorio» del Horario (un nombre que no dice que ahí se pide algo) y el software en su propia pantalla. Para ver en qué quedó cada pedido hay que recordar dónde se hizo. | Una pantalla **«Mis solicitudes»** en el menú, con un botón «Nueva» que ofrece los tres tipos y una lista única con su estado y la respuesta de Coordinación. Es la contraparte de la bandeja única que se propone para Coordinación (§5 de [Coordinación](coordinacion.md)). | 🟠 |

## 4. Espacios

| ID | Hallazgo | Solución | Sev. |
|---|---|---|---|
| DO-07 | **El explorador es una lista de 49 tarjetas sin agrupar que no abren nada.** No se ve cuándo se libera un espacio ocupado ni su horario de la semana, y en los laboratorios dice «21 puestos» (el aforo nominal), no los que funcionan. | Agrupar por pabellón y piso, y mostrar el aforo real en los laboratorios. Al pulsar una tarjeta, abrir el horario semanal del espacio y, si está ocupado, «libre desde las 12:00». Si se quiere que el docente pida un aula para recuperar una clase, ese pedido entraría en «Mis solicitudes» (decisión de producto). | 🟡 |
| DO-08 | En «Mi laboratorio», un curso que no pide software aparece como «Software completo», y el laboratorio dice «No hay software registrado». | «Tu curso no pide software». | ⚪ |

## 5. Incidencias y software

| ID | Hallazgo | Solución | Sev. |
|---|---|---|---|
| DO-09 | **El pedido de software no deja elegir la sección** (el `seccionId` solo llega por la API), así que la aprobación «Agregar a la sección» de Coordinación no se usa nunca desde la interfaz. Además, el docente no ve el catálogo para saber si el programa ya existe; lo descubre cuando el pedido falla («ya existe en el catálogo»). Los campos de texto no tienen nombre accesible (las etiquetas no están asociadas). | Selector de sección (solo las suyas). Un buscador del catálogo antes del formulario: «MATLAB 2024a ya está en el catálogo e instalado en 3 laboratorios». Etiquetas asociadas con `htmlFor`. | 🟠 |
| DO-10 | El formulario de incidencias dice «Jefatura de Laboratorios la atenderá», también para aulas teóricas, que Jefatura no ve (F-02 en [Transversal](transversal.md)). | El texto depende del espacio: «Lo atenderá Coordinación Académica» en aulas teóricas. | 🟡 |

---

## 6. Hallazgos funcionales

### F-03 · Un docente puede pedir software para la sección de otro docente 🔴

**Reproducir:**
1. Como el docente de `202SW0104`, crear por la API una solicitud de software con el `seccionId` de `202SW0402 · 1`, que dicta otro docente. Se acepta.
2. Si Coordinación la aprueba con «Agregar a la sección», el requisito se agrega a esa sección ajena, que puede quedar en revisión (F-08 en [Coordinación](coordinacion.md)).

**Qué falla:** `crearSolicitud` comprueba que la sección exista, pero no que sea del docente. «Dictar en laboratorio» sí lo valida: responde «No encontramos esa sección entre las tuyas».

**Solución:** la misma validación que «Dictar en laboratorio»: 403 si `seccion.docenteId` no es el docente. Al aprobar, mostrar de quién es la sección.

### F-11 · Se aceptan incidencias y solicitudes de software repetidas 🟠

**Reproducir:**
- Por la API, enviar dos veces seguidas la misma incidencia (misma clase, espacio, tipo y texto) crea dos incidencias distintas.
- Pedir dos veces el mismo software crea dos solicitudes pendientes.

**Matiz:** en la interfaz, el botón «Enviar reporte» sí evita el doble clic (se probó con doble clic y se creó una sola incidencia). El riesgo está en los reintentos de una conexión lenta y en el pedido de software, que no tiene esa protección. «Dictar en laboratorio» ya rechaza el duplicado: «Ya tienes una solicitud pendiente para esta sección».

**Solución:**
- **Incidencias:** si ya hay una pendiente para la misma asignación, espacio y tipo creada hace menos de 10 minutos, devolver esa en lugar de crear otra.
- **Software:** 409 «Ya pediste GNU Octave 9; está pendiente», igual que en «Dictar en laboratorio».

**Cambiar la clave:** el docente no tiene cómo cambiar su clave por su cuenta; está en F-19 de [Transversal](transversal.md), porque le pasa igual al alumno.

---

## 7. Lo que funciona bien

- **Dictar en laboratorio:** valida que la sección sea del docente, que sea de teoría y que no haya un pedido pendiente. Al aprobarse, la teoría y el laboratorio quedan en el mismo laboratorio («Aula 207 - Laboratorio 01 en todas sus franjas»), y el horario del docente se actualiza.
- **Aulas en el piso 1:** rechaza fechas pasadas, se puede retirar y queda pendiente hasta que Coordinación la aprueba.
- **Incidencias:**
  - solo se reporta sobre clases propias y vigentes;
  - el botón evita el doble envío;
  - el código de seguimiento y el comentario de cierre de Jefatura le llegan al docente.
- **Fotos de incidencias:** rechaza un archivo que no es imagen aunque diga `image/png`, rechaza más de 2 MB y no deja cambiar la foto de una incidencia ya cerrada.
- **Horario:** muestra el pabellón y el piso de cada espacio.
