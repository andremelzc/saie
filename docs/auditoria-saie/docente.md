# Portal del docente

> Parte de la [auditoría de SAIE](README.md). **Entorno:** copia local de `develop` (`62c42d3`) con datos sembrados, y una cuenta de docente de prueba con 2 secciones (teoría y laboratorio del mismo curso). Se probaron todas las pantallas en Claude in Chrome y todas las acciones por la API, incluidos los casos límite. Las decisiones comunes (tipografía, formatos, barra lateral) están en [transversal.md](transversal.md). Cada hallazgo sigue el [formato común](README.md#formato-de-cada-hallazgo).
>
> **Prototipo:** [docente.html](prototipos/docente.html) muestra estas soluciones; qué hallazgo ilustra cada vista está en [prototipos/README.md](prototipos/README.md).

El docente consulta su horario y sus aulas, revisa su laboratorio, reporta incidencias y hace tres tipos de pedidos: software, dictar en laboratorio y aulas en el piso 1.

---

## 1. Resumen

| # | Problema | Solución | Sev. |
|---|---|---|---|
| 1 | Un docente puede pedir software para la sección de otro docente (F-03) | Validar que la sección sea suya, como ya lo hace «Dictar en laboratorio» | 🔴 |
| 2 | Los pedidos del docente están en tres lugares distintos, y uno se esconde en una pestaña «Laboratorio» del Horario (DO-06) | Una sola pantalla «Mis solicitudes» con los tres tipos | 🟠 |
| 3 | El pedido de software no deja elegir la sección ni ver el catálogo (DO-09) | Selector de sección y búsqueda en el catálogo antes de pedir | 🟠 |
| 4 | El explorador de espacios es una lista de 49 tarjetas que no abren nada (DO-07) | Agrupar por pabellón y piso y abrir el horario de cada espacio | 🟡 |
| 5 | Repetir un pedido de software crea otro (F-11) | Detectar el pendiente repetido | 🟠 |

---

## 2. Inicio

### DO-01 · El login de docente muestra un ejemplo de código que no existe 🟡

> ✅ **Resuelto en `256c204`.**

- **Dónde:** login del docente (`pages/LoginDocente.tsx:42`).
- **Qué pasa:** el campo de código muestra «Ej. D001». Los códigos reales tienen otra forma: de 6 a 8 caracteres, con dígitos y a veces letras.
- **Por qué importa:** un docente que entra por primera vez duda de cuál es su código y puede escribirlo con el formato del ejemplo.
- **Solución:** quitar el ejemplo y poner una ayuda: «Tu código de docente, el mismo del SUM».
- **Listo cuando:** el login no muestra un ejemplo con forma distinta a los códigos reales.

### DO-02 · La próxima clase repite «Teoría» y no dice el pabellón 🟠

> ✅ **Resuelto en `83df815`.**

- **Dónde:** tarjeta «Próxima clase» del Inicio del docente (`pages/docente/InicioDocentePage.tsx`).
- **Qué pasa:** la tarjeta dice «Grupo 1 · Teoría · Teoría Aula 201». Repite «Teoría» y no dice el pabellón, aunque hay un Aula 201 en cada uno.
- **Por qué importa:** el docente puede ir al pabellón equivocado; la repetición hace que la línea se lea como un error.
- **Causa:** la misma de ES-01: el nombre del espacio se arma con el prefijo de tipo (`utils/horario.ts:162`) y sin pabellón.
- **Solución:** usar `formatearEspacio` ([Transversal §1.1](transversal.md)): «Redes y Transmisión de Datos · Grupo 1 · Teoría — Aula 201 · Nuevo Pabellón, piso 2».
- **Listo cuando:** el Inicio del docente muestra siempre el pabellón y nombra el tipo de clase una sola vez.
- **Relacionado:** ES-01, C-05.

### DO-03 · «28 alumnos a cargo» cuenta dos veces a los mismos alumnos 🟡

> ✅ **Resuelto en `256c204`.**

- **Dónde:** métricas del Inicio del docente (`pages/docente/InicioDocentePage.tsx:92`).
- **Qué pasa:** la cifra suma los alumnos de cada sección activa. La teoría (14) y el laboratorio (14) del mismo grupo tienen los mismos alumnos, así que se cuentan dos veces.
- **Por qué importa:** el docente ve el doble de alumnos de los que tiene.
- **Causa:** `asignacionesActivas.reduce((t, a) => t + a.numeroAlumnos, 0)` suma por sección, no por alumno.
- **Solución:** que el backend devuelva el número de alumnos distintos del docente (`COUNT(DISTINCT alumnoId)` sobre sus matrículas activas) y la pantalla diga «14 alumnos en 1 curso».
- **Listo cuando:** un docente con teoría y laboratorio del mismo grupo ve el número real de alumnos.

### DO-04 · El formulario «Aulas en el piso 1» ocupa el Inicio para siempre 🟡

> ✅ **Resuelto en `5f3405f`.**

- **Dónde:** Inicio del docente (`InicioDocentePage.tsx:274`, `components/docente/AccesibilidadDocente.tsx`).
- **Qué pasa:** el formulario completo está siempre en el Inicio, aunque se usa una vez por periodo, como mucho.
- **Por qué importa:** desplaza hacia abajo lo que el docente consulta a diario.
- **Solución:**
  - Mover el formulario a «Mis solicitudes» (DO-06).
  - En el Inicio, mostrar solo una línea de estado cuando haya un pedido: «Aulas en el piso 1: aprobado hasta el 15 dic.».
- **Listo cuando:** el Inicio no tiene formularios y el pedido se hace desde «Mis solicitudes».
- **Nota:** en `develop`, el campo de fecha ya tiene nombre accesible (`Campo` lo envuelve en un `<label>`). Lo que se vio en el deploy era una versión anterior.
- **Relacionado:** DO-06.

---

## 3. Horario

### DO-05 · La vista de día abre en un día sin clases y repite el nombre del docente ⚪

> ✅ **Resuelto en `2df0d8b`.**

- **Dónde:** Horario del docente (`pages/docente/HorarioDocentePage.tsx`, que usa `components/estudiante/HorarioDia.tsx`).
- **Qué pasa:** la vista de día abre en «hoy», que puede no tener clases («Hoy no tienes clases programadas»), en lugar del próximo día con clases. Cada clase repite «Docente: [el propio docente]» (`HorarioDia.tsx:169`).
- **Por qué importa:** el docente tiene que avanzar día por día para encontrar su próxima clase, y lee su propio nombre en cada tarjeta.
- **Solución:**
  - Abrir en el próximo día con clases, con «Hoy no tienes clases; la próxima es el jueves» si hoy no hay.
  - Una propiedad `mostrarDocente` en `HorarioDia` que el portal del docente pasa en `false`.
- **Listo cuando:** la vista de día del docente abre en un día con clases y no muestra su nombre.

### DO-06 · Los pedidos del docente están repartidos en tres lugares 🟠

> ✅ **Resuelto en `5f3405f`.**

- **Dónde:** «Aulas en el piso 1» en el Inicio, «Dictar en laboratorio» como pestaña «Laboratorio» del Horario (`HorarioDocentePage.tsx:37` y `:140`) y «Solicitudes de software» en su propia pantalla.
- **Qué pasa:** cada tipo de pedido está en un lugar distinto. La pestaña «Laboratorio» no dice que ahí se pide algo.
- **Por qué importa:** para ver en qué quedó cada pedido hay que recordar dónde se hizo. Un pedido rechazado puede pasar inadvertido.
- **Solución:**
  - Una pantalla **«Mis solicitudes»** en el menú, con un botón «Nueva» que ofrece los tipos: software, cambiar el tipo de aula (DO-11), aulas en el piso 1, y las clases de un solo día (DO-12).
  - Una lista única con el tipo, la fecha, el estado y la respuesta de Coordinación, con filtro por estado.
  - Backend: `GET /docente/solicitudes` que reúne los tres tipos en un mismo formato (`{ tipo, estado, creadaEn, resumen, respuesta }`).
  - Quitar la pestaña «Laboratorio» del Horario.
- **Listo cuando:** todos los pedidos del docente se hacen y se siguen desde «Mis solicitudes».
- **Relacionado:** D-02, D-03 (la bandeja única de Coordinación), DO-04, DO-11, DO-12.

---

## 4. Espacios

### DO-07 · El explorador de espacios no se puede recorrer ni abrir 🟡

> ✅ **Resuelto en `2df0d8b`.**

- **Dónde:** Espacios del docente (`pages/docente/EspaciosDocentePage.tsx`).
- **Qué pasa:** una lista de 49 tarjetas sin agrupar que no abren nada. No se ve cuándo se libera un espacio ocupado ni su horario de la semana.
- **Por qué importa:** el docente que busca dónde dar una clase extra o dónde hay un laboratorio libre tiene que recorrer las 49 tarjetas, y aun así no sabe a qué hora estará libre.
- **Decisión de producto (27 nov.):** el explorador queda como consulta. Para pedir un aula un día (cambio o recuperación), el docente usa «Mis solicitudes» (DO-12).
- **Solución:**
  - Agrupar por pabellón y piso, con filtros de tipo y de «libre ahora».
  - Al pulsar una tarjeta, abrir el horario semanal del espacio; si está ocupado, «Libre desde las 12:00».
- **Listo cuando:** el docente encuentra un laboratorio libre a una hora dada sin recorrer toda la lista.
- **Nota:** en `develop` el explorador ya muestra el aforo real, y «de 21 puestos» cuando hay PCs fuera de servicio (`EspaciosDocentePage.tsx:53`).
- **Relacionado:** DO-12.

### DO-08 · Un curso que no pide software aparece como «Software completo» ⚪

> ✅ **Resuelto en `2df0d8b`.**

- **Dónde:** «Mi laboratorio» en Espacios del docente (`EspaciosDocentePage.tsx:270` y `:308`).
- **Qué pasa:** si la sección no exige software, la tarjeta dice «Software completo», y el laboratorio dice «No hay software registrado».
- **Por qué importa:** las dos frases juntas se contradicen.
- **Solución:** si la sección no tiene requisitos, decir «Tu curso no pide software» en lugar del estado.
- **Listo cuando:** una sección sin requisitos de software no muestra «Software completo».

### AC-14 · El explorador del docente no parte del momento actual 🟡

> ✅ **Resuelto en `113fa6b`.**

- **Dónde:** portal del docente → *Espacios*.
- **Qué pasa:** «Consultar otro día u hora» empieza en lunes 08:00–10:00 un sábado; «Mi laboratorio» abre el primero de la lista y no el de la clase en curso; «0 PCs inoperativas» va en rojo.
- **Solución:** partir de hoy y de la clase en curso o siguiente; usar el color neutro cuando es cero.
- **Listo cuando:** los valores iniciales corresponden a hoy.

---

## 5. Incidencias y software

### DO-09 · El pedido de software no deja elegir la sección ni ver el catálogo 🟠

> ✅ **Resuelto en `5f3405f`.**

- **Dónde:** Solicitudes de software del docente (`pages/docente/SolicitudesSoftwareDocentePage.tsx`) y `solicitudSoftware.service.ts`.
- **Qué pasa:**
  - el formulario pide nombre, versión y categoría, pero no la sección. `seccionId` es opcional en el esquema (`solicitudSoftware.service.ts:62`) y solo llega por la API, así que la aprobación «Agregar a la sección» de Coordinación no se usa nunca desde la interfaz;
  - el docente no ve el catálogo, así que no sabe si el programa ya existe; lo descubre cuando el pedido falla («ya existe en el catálogo»).
- **Segunda pasada (28 nov.):** agregar una versión evita esa comprobación. Con «Blender» en el catálogo e instalado en 18 laboratorios, se aceptó el pedido «Blender 4.2» y, al aprobarlo, quedaron dos entradas; la nueva, «Sin uso». El diálogo no menciona la que ya existe ni deja corregir la categoría. La comprobación de repetidos compara nombre y versión juntos (`solicitudSoftware.service.ts:179-187` y `:287-312`).
- **Por qué importa:** un pedido sin sección no llega a ser requisito de ninguna clase, que es lo que el docente quiere. Y el error de «ya existe» llega después de llenar el formulario.
- **Solución:**
  - Selector de sección, solo con las del docente, obligatorio.
  - Un buscador del catálogo antes del formulario: «MATLAB 2024a ya está en el catálogo e instalado en 3 laboratorios. ¿Quieres pedirlo para tu sección?». Si ya existe, el pedido es «agregar como requisito», sin crear el programa.
  - Docente y Coordinación ven las entradas del catálogo con el mismo nombre, aunque cambie la versión, y se ofrece usar la existente.
- **Listo cuando:** todo pedido creado desde la interfaz tiene sección, y no se puede pedir como nuevo un programa que ya está en el catálogo. Tampoco se crea una segunda entrada del mismo programa sin que Coordinación la haya visto junto a la primera.
- **Nota:** en `develop`, los campos ya tienen nombre accesible (`Campo` los envuelve en un `<label>`).
- **Relacionado:** F-03, F-08, F-11.

### DO-10 · El formulario de incidencias promete que Jefatura las atiende, también en aulas teóricas 🟡

> ✅ **Resuelto en `75af5a5`.**

- **Dónde:** Incidencias del docente (`pages/docente/IncidenciasDocentePage.tsx:465`).
- **Qué pasa:** el formulario dice «Jefatura de Laboratorios la atenderá», también para aulas teóricas, que hoy Jefatura no ve (F-02).
- **Por qué importa:** el docente cree que alguien atenderá su reporte, y nadie lo ve.
- **Decisión de producto (27 nov.):** Jefatura atiende todas las incidencias (F-02).
- **Solución:** «Lo atenderá Soporte técnico (Jefatura)» para todos los espacios, junto con el cambio de F-02.
- **Listo cuando:** el texto coincide con quién recibe la incidencia, en aulas y en laboratorios.
- **Relacionado:** F-02.

### UI-05 · El reporte de incidencia preselecciona otra clase 🟠

> ✅ **Resuelto en `6d232a0`.**

- **Dónde:** portal del docente → *Incidencias*, «Clase afectada».
- **Qué pasa:** con 202SW0806, grupo 2, en curso en el Aula 102, el formulario propone 202SW0207, sección 4, en el Aula 210 (la primera de la lista).
- **Por qué importa:** quien reporta con prisa puede enviar la incidencia de otra aula.
- **Solución:** preseleccionar la clase en curso o la siguiente de hoy; si no hay, dejar «Elige la clase».
- **Listo cuando:** durante una clase, el formulario abre con su aula.

### AC-11 · El enlace de evidencia acepta cualquier texto 🟡

> ✅ **Resuelto en `113fa6b`.** Las evidencias ya guardadas que no son enlaces se siguen mostrando como texto.

- **Dónde:** reporte de incidencia del docente.
- **Qué pasa:** «esto no es un enlace» se guarda y Jefatura lo ve como «Evidencia».
- **Solución:** exigir `http` o `https`, y mostrarlo como enlace.
- **Listo cuando:** un texto que no es un enlace se rechaza bajo el campo.

### AC-12 · «Mis incidencias» no muestra lo que el docente reportó 🟡

> ✅ **Resuelto en `5f3405f`.**

- **Dónde:** Incidencias del docente.
- **Qué pasa:** se ven código, tipo, estado, aula, clase y respuesta; faltan descripción, foto, enlace y prioridad.
- **Solución:** un desplegable «Ver detalle» en la misma tarjeta.
- **Listo cuando:** el docente puede releer su reporte completo.

---

## 6. Hallazgos funcionales

### F-03 · Un docente puede pedir software para la sección de otro docente 🔴

> ✅ **Resuelto en `0262f25`.**

- **Dónde:** `POST /docente/solicitudes-software` (`solicitudSoftware.controller.ts:22`, `solicitudSoftware.service.ts:156`).
- **Qué pasa:**
  1. Como el docente de `202SW0104`, crear por la API una solicitud de software con el `seccionId` de `202SW0402 · 1`, que dicta otro docente. Se acepta.
  2. Si Coordinación la aprueba con «Agregar a la sección», el requisito se agrega a esa sección ajena, que puede quedar en revisión (F-08).
- **Por qué importa:** un docente puede cambiar los requisitos de la clase de otro, y dejarla sin aula.
- **Causa:** `crearSolicitud` comprueba que la sección exista (`:163`), pero no que `seccion.docenteId` sea el docente. «Dictar en laboratorio» sí lo valida: «No encontramos esa sección entre las tuyas».
- **Solución:**
  - La misma validación que «Dictar en laboratorio»: 403 «No encontramos esa sección entre las tuyas» si la sección no es del docente.
  - Al aprobar, la bandeja de Coordinación muestra de quién es la sección.
- **Listo cuando:** pedir software para la sección de otro docente responde 403, y QA lo cubre con una prueba.
- **Relacionado:** DO-09, F-08.

### F-11 · Se aceptan incidencias y solicitudes de software repetidas 🟠

> ✅ **Resuelto en `199097d`.** Una incidencia igual dentro de 10 minutos devuelve la existente.

- **Dónde:** `POST /docente/incidencias` (`docente.controller.ts:98`) y `POST /docente/solicitudes-software`.
- **Qué pasa:**
  - enviar por la API dos veces seguidas la misma incidencia (misma clase, espacio, tipo y texto) crea dos incidencias distintas;
  - pedir dos veces el mismo software crea dos solicitudes pendientes.
- **Matiz:** en la interfaz, el botón «Enviar reporte» sí evita el doble clic (se probó y se creó una sola incidencia). El riesgo está en los reintentos de una conexión lenta y en el pedido de software, que no tiene esa protección. «Dictar en laboratorio» ya rechaza el duplicado: «Ya tienes una solicitud pendiente para esta sección».
- **Por qué importa:** Jefatura y Coordinación atienden dos veces lo mismo y las cifras de pendientes se inflan.
- **Solución:**
  - **Incidencias:** si ya hay una pendiente del mismo docente para la misma asignación, espacio y tipo, creada hace menos de 10 minutos, devolver esa (200 con la existente) en lugar de crear otra.
  - **Software:** 409 «Ya pediste GNU Octave 9; está pendiente», igual que en «Dictar en laboratorio».
- **Listo cuando:** el segundo envío idéntico no crea un registro nuevo en ninguno de los dos casos.

**Cambiar la clave:** el docente no tiene cómo cambiar su clave por su cuenta. Está en F-19 de [Transversal](transversal.md), porque le pasa igual al alumno.

---

## 7. Lo que funciona bien

- **Dictar en laboratorio:** valida que la sección sea del docente, que sea de teoría y que no haya un pedido pendiente. Al aprobarse, la teoría y el laboratorio quedan en el mismo laboratorio («Aula 207 - Laboratorio 01 en todas sus franjas»), y el horario del docente se actualiza. Esto vale cuando hay un laboratorio libre; si no lo hay, el grupo queda sin aula (AC-01).
- **Aulas en el piso 1:** rechaza fechas pasadas, se puede retirar y queda pendiente hasta que Coordinación la aprueba.
- **Incidencias:**
  - solo se reporta sobre clases propias y vigentes;
  - el botón evita el doble envío;
  - el código de seguimiento y el comentario de cierre de Jefatura le llegan al docente.
- **Fotos de incidencias:** rechaza un archivo que no es imagen aunque diga `image/png`, rechaza más de 2 MB y no deja cambiar la foto de una incidencia ya cerrada.
- **Horario:** muestra el pabellón y el piso de cada espacio.

---

## 8. Propuesta: pedir el cambio en el otro sentido, o solo por un día

Consulta del Maintainer (27 nov.): hoy el docente puede pedir **«Dictar en laboratorio»**, que fusiona su teoría con su laboratorio (riesgo #22 de `riesgos_y_brechas.md`, Issue 7.17). ¿Puede pedirlo al revés, o solo para un día? **Ninguna de las dos está prevista** en las specs ni en el modelo. Este diseño se hizo sobre el código de `develop` (`62c42d3`).

### DO-11 · Dictar todo en aula teórica 🟡

> ✅ **Resuelto en `4fd96ec`.**

- **Dónde:** «Dictar en laboratorio» del docente (`components/docente/DictarEnLaboratorio.tsx`), su bandeja en Coordinación (`pages/admin/SolicitudesLaboratorioAdminPage.tsx`) y `fusionLaboratorio.service.ts`.
- **Qué pasa:** un docente que no usa las PCs en sus horas de laboratorio ocupa un laboratorio que otra sección podría necesitar, y no tiene cómo devolverlo. Solo existe el sentido inverso: fusionar la teoría en el laboratorio.
- **Por qué importa:** los laboratorios son el recurso escaso; las secciones que esperan software o aforo se quedan sin aula mientras otro laboratorio se usa como aula teórica.
- **Problema adicional encontrado:** la fusión actual solo valida que la sección **de origen** sea del docente. Si otro docente dicta el laboratorio del grupo, la fusión le cambia su sección sin preguntarle.
- **Solución:** la misma fusión con origen y destino invertidos, detallada abajo.
- **Listo cuando:**
  - un docente pide «Dictar todo en aula teórica» para su laboratorio, Coordinación lo aprueba y el laboratorio queda libre en esas franjas;
  - pedir una fusión en cualquier sentido cuando la otra sección es de otro docente responde 403;
  - QA espeja las pruebas de `fusionLaboratorio.test.ts` para el sentido nuevo.

**Cómo funciona hoy la fusión** (`fusionLaboratorio.service.ts`):
1. El docente elige una sección de teoría suya (`2`). El sistema busca el laboratorio del mismo grupo (`2-LAB`) y crea la solicitud.
2. Coordinación la aprueba. En una transacción:
   - copia las franjas de la teoría al laboratorio;
   - matricula en el laboratorio a los alumnos de la teoría que no estaban;
   - retira la teoría (`activa = false`) y pasa su asignación a `HISTORICA`, lo que libera el aula;
   - registra los dos cambios en la auditoría.
3. Reasigna el laboratorio con el motor y avisa a los alumnos por Telegram (`seccion.fusionada`).

**DO-11 es el mismo flujo con origen y destino invertidos:** se retira el laboratorio y sus franjas pasan a la teoría.

#### Cambios en el modelo (`schema.prisma`)

| Cambio | Detalle |
|---|---|
| Enum nuevo `SentidoFusion` | `A_LABORATORIO` (lo que existe hoy) y `A_TEORIA` (lo nuevo) |
| Campo nuevo en `SolicitudFusionLaboratorio` | `sentido SentidoFusion @default(A_LABORATORIO)`. Las solicitudes existentes quedan como `A_LABORATORIO` sin tocar datos |
| Relaciones | `seccionTeoria` y `seccionLaboratorio` no cambian: siempre son el par del grupo. El `sentido` dice cuál de las dos sobrevive |

Se conserva el nombre de la tabla para no hacer una migración de renombre. Después: `npx prisma generate`.

#### Cambios en el backend

| Archivo | Cambio |
|---|---|
| `fusionLaboratorio.service.ts` | `CrearFusionSchema` pasa a `{ seccionId, sentido, justificacion }`. Con `A_TEORIA` se valida que la sección sea de laboratorio, del docente y activa, y se busca la teoría del grupo con una función nueva, `buscarTeoriaDelGrupo` (`2-LAB` → `2`, tipo `AULA_TEORICA`), simétrica a `buscarLaboratorioDelGrupo` |
| (mismo) | **Validar que las dos secciones sean del docente.** Hoy solo se valida la de origen; si otro docente dicta el laboratorio del grupo, la fusión le cambia su sección sin preguntarle. Vale para los dos sentidos |
| (mismo) | `resolverSolicitudFusion` elige `origen` y `destino` según el `sentido`, y el resto del código ya sirve: copiar franjas, matricular, retirar el origen, pasar su asignación a `HISTORICA`, auditar y reasignar el destino. Al pasar a teoría, los requisitos de software del laboratorio quedan en la sección retirada y el motor no los exige en el aula |
| (mismo) | Textos según el sentido: «Solo se puede pedir para una sección de laboratorio», «Sección 2-LAB retirada: se dicta todo en 2». El resultado nombra el espacio completo: «Aula 201 · Nuevo Pabellón, piso 2, en todas sus franjas» |
| `events/tipos.ts` y `telegram/avisoFusion.ts` | El evento `seccion.fusionada` lleva el `sentido`. El aviso dice: «Tus clases de laboratorio de Redes y Transmisión de Datos (Grupo 2) ahora son en Aula 201 · Nuevo, piso 2» |
| `fusionLaboratorio.controller.ts` y rutas | Sin rutas nuevas: `POST /docente/solicitudes-laboratorio` y `PATCH /admin/solicitudes-laboratorio/:id/resolver` aceptan el `sentido` |

#### Cambios en el frontend

| Archivo | Cambio |
|---|---|
| `components/docente/DictarEnLaboratorio.tsx` | Pasa a **«Cambiar el tipo de aula»**. El docente elige una de sus secciones; si es de teoría, ofrece «Dictar todo en laboratorio»; si es de laboratorio, «Dictar todo en aula teórica». Muestra el efecto antes de enviar: «Tu laboratorio del jueves 20:00–22:00 pasará a un aula teórica». Queda dentro de «Mis solicitudes» (DO-06) |
| `pages/admin/SolicitudesLaboratorioAdminPage.tsx` | Se llama **«Cambios de tipo de aula»**. Columna «Pedido» («Todo en laboratorio» o «Todo en aula teórica») y el efecto al aprobar: «Libera Lab 04 (Aula 303 · Nuevo, piso 3) los jueves 20:00–22:00». Si el laboratorio pide software, se avisa: «El curso pide MATLAB; en un aula teórica no habrá PCs» |
| `types/fusionLaboratorio.ts`, `utils/fusionLaboratorio.ts`, `services/fusionLaboratorio.ts` | El campo `sentido` y sus etiquetas |

#### Casos que hay que cubrir

- **Franjas que se cruzan** entre teoría y laboratorio: ya se rechazan; vale igual en los dos sentidos.
- **Alumnos del laboratorio que no están en la teoría:** se matriculan en la teoría, como hoy al revés.
- **Una sección ya fusionada** no tiene par en su grupo: el pedido responde «Esta sección no tiene una teoría en su grupo».
- **No se puede deshacer** con otra fusión, porque el par ya no existe. Si se necesita volver atrás, Coordinación reactiva la sección retirada (conserva su historial).
- **Pruebas (QA):** espejar los casos de `tests/unit/services/fusionLaboratorio.test.ts` para `A_TEORIA` y agregar el caso del laboratorio de otro docente.

**Esfuerzo trabajando con IA: medio día.** El código sale en un par de horas; el resto es revisar, probar en la copia local y que QA agregue sus casos.

**Recomendación:** hacerla con la etapa 7. Libera laboratorios, que son el recurso escaso.

### DO-12 · Clases de un solo día: cambiar el aula o recuperar una clase ⚪

> ✅ **Resuelto en `20da4b3`, `8ea3f58` y `7f8ea7e`.** El docente ve los avisos en el portal (solo los alumnos vinculan Telegram), una recuperación se cambia anulándola y creándola de nuevo, y la reubicación automática corre tras las asignaciones del motor.

- **Dónde:** no existe; es una función nueva para el docente («Mis solicitudes»), Coordinación (su bandeja) y Jefatura (detalle del espacio).
- **Qué pasa:** a veces una clase necesita otra aula un día puntual (un examen práctico en laboratorio, un aula en reparación, un evento) o una clase de recuperación. SAIE asigna por semana: cada sección tiene franjas semanales (`Horario.diaSemana`, usado en 28 archivos del backend y 20 del frontend) y un aula para todo el periodo. No existe «esta fecha, otra aula».
- **Por qué importa:** hoy esos cambios se hacen fuera del sistema. Los alumnos ven en SAIE un aula que ese día no es la correcta, y nadie sabe qué aula queda libre.
- **Decisión de producto (27 nov.):** solo cambia el aula, no la hora; Coordinación aprueba siempre, como paso de información y autoridad, y el aula queda reservada al pedirla; sin antelación mínima; las recuperaciones entran como clase de un solo día de la misma sección, no como sección temporal (detalle en «Decisiones tomadas», abajo).
- **Solución:** una tabla de clases de un solo día y una función central que responde dónde es cada clase cada día, detallada abajo.
- **Listo cuando:**
  - un docente pide un cambio de aula para una fecha y, al aprobarse, todas las vistas de esa fecha (Inicio, Horario, Ruta, consulta, mapa, Telegram) muestran el aula nueva, y las de otras fechas, la de siempre;
  - una recuperación se pide con su fecha y hora, bloquea si el docente tiene clase y avisa cuántos alumnos tienen otra;
  - el verificador detecta un aula con dos clases la misma fecha y hora.

#### Alcance que se propone

**Solo cambia el aula, no la hora.** Cambiar la hora haría chocar la clase con otras clases de los alumnos y del docente, y eso es otro problema. Un cambio es: una franja semanal de una sección, en una fecha concreta, pasa a otro espacio.

**Quién lo hace:**
- **el docente**, desde «Mis solicitudes». El pedido **reserva el aula al instante** (nadie más puede tomarla) y queda pendiente hasta que Coordinación lo apruebe. Se da por hecho que se aprobará: la aprobación es un paso de información y de autoridad, no un filtro técnico, porque el sistema ya comprobó que el aula está libre y sirve;
- **Coordinación y Jefatura**, igual. Le sirve a Jefatura cuando un aula queda fuera de servicio un día: mueve las clases de esa fecha en lugar de dejarlas sin aula.

#### Cambios en el modelo

```prisma
model ClaseEnFecha {
  id              String          @id @default(uuid())
  seccionId       String          @map("seccion_id")   // siempre una sección existente del curso
  // Cambio de aula: la franja semanal que se mueve; la hora es la de esa franja.
  // Recuperación: null, y la clase lleva su propia hora.
  horarioId       String?         @map("horario_id")
  fecha           DateTime        @db.Date
  horaInicio      String?         @map("hora_inicio")  // obligatoria si horarioId es null
  horaFin         String?         @map("hora_fin")
  motivo          String
  estado          EstadoSolicitud @default(PENDIENTE)
  docenteId       String?         @map("docente_id")   // si lo pidió un docente
  creadaPorId     String          @map("creada_por_id")
  resueltaPorId   String?         @map("resuelta_por_id")
  fechaResolucion DateTime?       @map("fecha_resolucion")
  motivoRechazo   String?         @map("motivo_rechazo")
  espacios        ClaseEnFechaEspacio[]                // uno o un bloque contiguo, como Asignacion

  @@index([fecha])
  @@index([seccionId])
  @@map("clases_en_fecha")
}
```

**Una sola tabla para los dos casos.** Un cambio de aula apunta a una franja semanal y conserva su hora; una recuperación no tiene franja y lleva su propia hora. Las dos son de una sección que ya existe, así que heredan su curso, su docente y sus alumnos sin copiar matrículas. Una franja tiene a lo sumo un cambio aprobado por fecha. Los espacios van en una tabla aparte, como `AsignacionEspacio`, porque una sección grande puede necesitar un bloque.

#### Reglas al crearlo y aprobarlo

- La **fecha** está dentro del periodo, no es pasada y cae en el día de la franja (si la franja es los jueves, solo jueves).
- **Sin antelación mínima:** se puede pedir hasta que termina la clase, porque a veces el cambio surge cuando la clase ya empezó. Un pedido para una clase que empieza en menos de 2 horas, o que ya empezó, se marca como **urgente**: le llega a Coordinación por Telegram y encabeza su bandeja. Al aprobarlo, el aviso a los alumnos sale con prioridad («Tu clase de hoy 18:00 cambió de aula: ahora es en Lab 04 · Aula 303 · Nuevo, piso 3») y el Inicio del alumno lo muestra arriba de todo.
- **Espacios ajustados:** se ofrecen primero los que mejor se ajustan al número de alumnos. Si el elegido tiene más del doble de lugares que alumnos, la bandeja de Coordinación lo señala al aprobar.
- El **espacio está libre esa fecha y a esa hora:** no lo ocupa ninguna asignación semanal de ese día (salvo que esa clase también se haya movido esa fecha) ni otro cambio aprobado.
- **Capacidad** para los alumnos; si es un laboratorio y la sección pide software, que lo tenga.
- Si algún alumno tiene **movilidad reducida** aprobada, el espacio tiene que estar en el piso 1.
- El aula semanal queda libre esa fecha **para otros cambios**, no para el motor.

#### El punto central: una sola función que responde «¿dónde es esta clase este día?»

`aulaDeClaseEnFecha(seccionId, horarioId, fecha)` devuelve el espacio del cambio aprobado si existe y, si no, el de la asignación semanal. Todas las pantallas que muestran una clase concreta tienen que pasar por ella. Es el riesgo principal: una vista que se olvide mostraría el aula equivocada ese día.

| Dónde | Archivo | Qué cambia |
|---|---|---|
| Inicio del alumno y del docente («hoy», «próxima clase») | `alumno.service.ts`, `docente.service.ts` | Usar la función con la fecha de la clase |
| Horario semanal | `GridHorarioSemanal.tsx`, `ListaMisCursos.tsx`, `HorarioDocentePage.tsx` | La semana muestra fechas reales; la clase con cambio lleva una marca: «Solo el jueves 12 dic.: Lab 04 (Aula 303 · Nuevo, piso 3)» |
| Ruta | `components/ruta/clases.ts` | La ruta de hoy va al aula del cambio |
| Consulta pública | `consulta.service.ts`, `TarjetaResultado.tsx` | La clase de hoy con su aula real |
| Mapa de ocupación «ahora» | `ocupacion.service.ts` | El aula del cambio aparece ocupada y la semanal, libre |
| Espacios libres | `disponibilidad.service.ts`, `EspaciosDocentePage.tsx` | Una variante por fecha, que también usa el formulario del cambio para listar aulas libres |
| Telegram | `resumenDiario.service.ts`, `consultasBot.service.ts`, `notificador.ts` | El resumen diario usa la función; un aviso nuevo al aprobar y otro el día anterior |
| Informe y PDF | servicio del reporte | Una sección «Cambios por fecha» al final; la tabla semanal no cambia |
| Incidencias | servicio de incidencias | El docente reporta sobre el aula donde está ese día |
| Verificador | `verificador.service.ts` | Una regla más: ningún espacio con dos clases la misma fecha y hora |

#### Choque con la asignación semanal

El motor sigue asignando por semana y no mira los cambios. Si una corrida nueva pone una sección en un aula que un cambio futuro ya usa esa fecha, **el verificador lo detecta después de la corrida**: el sistema busca otra aula para el cambio y, si no encuentra, crea una alerta para Coordinación: «El cambio del jueves 12 dic. de Redes (Grupo 2) se quedó sin aula». Así el motor no se complica y nada choca en silencio.

#### Pantallas nuevas

- **Docente, en «Mis solicitudes»:** «Recuperar una clase». Elige la sección, la fecha y la hora; ve si él o sus alumnos tienen otra clase a esa hora y las aulas libres; elige una y queda reservada hasta que Coordinación la apruebe. En el horario del alumno aparece ese día como «Recuperación: Redes y Transmisión de Datos (Grupo 2), 16:00–18:00, Aula 201 · Nuevo, piso 2».
- **Docente, en «Mis solicitudes»:** «Cambiar el aula un día». Elige la clase, la fecha (el calendario solo deja elegir días válidos, incluido hoy), el tipo de espacio y el motivo. Ve las aulas libres a esa hora, ordenadas de la que mejor se ajusta a la que menos, elige una, que queda reservada hasta que Coordinación apruebe el cambio.
- **Coordinación:** los pedidos entran en la **misma bandeja que «Dictar en laboratorio»** (que pasa a ser la bandeja de solicitudes de aula), con el antes y el después («Jueves 12 dic., 18:00–20:00: Aula 201 · Nuevo, piso 2 → Lab 04 · Aula 303 · Nuevo, piso 3»), quién lo pidió y el motivo. Los urgentes van primero. Aprobar aplica el cambio y avisa a los alumnos; rechazar libera el aula reservada y avisa al docente con el motivo. Una vista «Clases de un solo día» muestra los aprobados de hoy y los próximos días, y cuántos lleva cada docente en el periodo. Coordinación y Jefatura pueden hacer cambios directos, sin pasar por la bandeja.
- **Coordinación y Jefatura:** «Mover clases de este día» en el detalle de un espacio. Lista las clases de esa fecha y propone dónde llevarlas.
- **Cancelar:** el docente retira su pedido antes de que se apruebe; Coordinación puede anular un cambio aprobado (avisa otra vez).

#### Decisiones tomadas (27 nov.)

| Pregunta | Decisión |
|---|---|
| ¿Cambia solo el aula, o también la hora? | **Solo el aula.** Cambiar la hora haría chocar la clase con otras de los alumnos y del docente |
| ¿Aprobación? | **Siempre de Coordinación**, como paso de información y de autoridad. Se da por hecho que se aprobará, porque el sistema ya comprobó el aula. Mientras tanto, el aula queda reservada para que nadie más la tome; los pedidos urgentes avisan a Coordinación por Telegram. Vale igual para las recuperaciones. Los cambios que hacen Coordinación o Jefatura no necesitan aprobación |
| ¿Antelación mínima? | **Ninguna.** Se puede pedir hasta que termina la clase. **Riesgo:** un pedido urgente depende de que Coordinación lo vea a tiempo; por eso le llega por Telegram y encabeza la bandeja |
| ¿Incluye clases de recuperación (DO-07)? | **Sí, como clase de un solo día** de la misma sección: se pide un aula para una fecha y una hora, y queda como una clase más del curso ese día. **No se crea una sección temporal:** el motor intentaría asignarla cada semana, el importador la desactivaría al no venir en el CSV del SUM y aparecería en el Informe y en «Mis cursos» como otro curso. Lo único nuevo frente al cambio de aula son los choques de horario: el docente no puede tener otra clase a esa hora (se bloquea) y, para los alumnos, se informa sin bloquear: «3 de tus 28 alumnos tienen otra clase a esa hora» |

**Esfuerzo trabajando con IA: de 4 a 5 días**, con las recuperaciones incluidas.

| Parte | Días |
|---|---|
| Spec corta con las decisiones ya tomadas | 0,5 |
| Modelo, validaciones, reserva, aprobación y función central | 1 |
| Pasar todas las vistas de la tabla por la función central | 1 a 2 |
| Pantallas nuevas y avisos | 1 |
| Recuperaciones: hora propia y choques del docente y de los alumnos | 1 |
| Pruebas de QA en cada vista | En paralelo |

**Recomendación:** hacer primero DO-11, que da casi todo el beneficio por medio día. DO-12 es viable con IA, pero conviene escribir antes su spec.
