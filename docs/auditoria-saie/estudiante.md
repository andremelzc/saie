# Portal del estudiante

> Parte de la [auditoría de SAIE](README.md). **Entorno:** copia local de `develop` (`62c42d3`) con datos sembrados y un alumno de prueba con 14 clases a la semana (7 cursos, teoría y laboratorio). Se probaron todas las pantallas en Claude in Chrome y todas las acciones por la API, incluida la consulta pública sin sesión. Las decisiones comunes están en [transversal.md](transversal.md). Cada hallazgo sigue el [formato común](README.md#formato-de-cada-hallazgo).
>
> **Prototipo:** [estudiante.html](prototipos/estudiante.html) muestra estas soluciones; qué hallazgo ilustra cada vista está en [prototipos/README.md](prototipos/README.md).

El estudiante necesita saber **a dónde ir y cuándo**. Todo lo demás (perfil, Telegram, ayuda) es secundario.

---

## 1. Resumen

| # | Problema | Solución | Sev. |
|---|---|---|---|
| 1 | El Inicio y la Ruta dicen «Aula 201» sin pabellón, y hay un Aula 201 en cada pabellón (ES-01) | El formato único de espacio, que siempre incluye el pabellón | 🔴 |
| 2 | La consulta pública rechaza los códigos de curso reales (UI-02) | Aceptar el formato real del código | 🔴 |
| 3 | Si la sección ocupa un bloque de 2 o 3 laboratorios, el alumno no sabe a cuál entrar, y la ruta lo lleva por todos (ES-02) | El alumno elige; la pantalla nombra los laboratorios del bloque | 🟠 |
| 4 | Para vincular Telegram, el alumno manda su clave en un mensaje del chat (ES-05) | Vincular con un código de un solo uso generado en la web | 🟠 |
| 5 | Sin iniciar sesión, cualquiera ve dónde está un alumno a cada hora con solo su código (F-20) | Pedir también los 3 últimos dígitos del DNI | 🟠 |
| 6 | La ficha médica pide datos de salud que SAIE no usa (ES-06) | Reemplazarla por el bloque «Accesibilidad» y borrar esos datos | 🟠 |

---

## 2. Inicio, horario y ruta

### ES-01 · El Inicio y la Ruta no dicen en qué pabellón es la clase 🔴

> ✅ **Resuelto en `83df815`.**

- **Dónde:** Inicio del alumno (`pages/InicioEstudiante.tsx`) y selector de clase de la Ruta (`pages/RutaAlumnoPage.tsx`, `components/ruta/clases.ts`).
- **Qué pasa:** las tarjetas dicen «Teoría Aula 201» o «Lab. Aula 304 - Laboratorio 01», y el selector de la Ruta, «· Aula 102». Hay un Aula 201 en cada pabellón y un «Laboratorio 01» en cada uno. El Horario sí lo dice («Aula 201 · Nuevo Pabellón, piso 2»), así que el dato llega al frontend.
- **Por qué importa:** el Inicio es la pantalla que el alumno abre camino a clase. Si solo mira ahí, puede ir al pabellón equivocado y llegar tarde.
- **Causa:** cada pantalla arma el nombre del espacio por su cuenta. `utils/horario.ts:162` antepone «Lab.» o «Teoría» al identificador y no agrega el pabellón; no existe un formateador común de espacio.
- **Solución:**
  - Crear `formatearEspacio(espacio, 'corto' | 'largo')` en `utils/etiquetas.ts` ([Transversal §1.1](transversal.md)): corto «Aula 201 · Nuevo», largo «Aula 201 · Nuevo Pabellón, piso 2».
  - Usar la forma larga en las tarjetas del Inicio y la corta en el selector de la Ruta y en las celdas angostas.
  - Quitar el prefijo «Teoría» o «Lab.» del nombre; el tipo de clase ya se muestra en su propia etiqueta.
- **Listo cuando:**
  - ninguna pantalla del portal muestra un espacio sin su pabellón;
  - una prueba de `formatearEspacio` cubre aulas y laboratorios de los dos pabellones.
- **Relacionado:** C-05, DO-02, [Transversal §1.1](transversal.md).

### ES-02 · En un bloque de varios laboratorios, el alumno no sabe a cuál entrar 🟠

> ✅ **Resuelto en `e7eb399`.**

- **Dónde:** Inicio, Horario y Ruta del alumno.
- **Qué pasa:** 4 de las 14 clases del alumno de prueba están en bloques de 2 o 3 laboratorios contiguos («Aula 307 - Laboratorio 08, Aula 303 - Laboratorio 04, Aula 305 - Laboratorio 06»). Ninguna pantalla dice en cuál le toca. La Ruta lo lleva por los tres como pasos 4, 5 y 6 («Acceder a la sala contigua del bloque»).
- **Por qué importa:** el alumno ve tres aulas para una sola clase y no sabe si está mal asignado. La ruta le hace recorrer salones que no necesita.
- **Causa:** la asignación guarda el bloque completo (`AsignacionEspacio`), sin repartir alumnos, y `rutaReferencia.service.ts:219` agrega un tramo por cada espacio del bloque.
- **Decisión de producto (27 nov.):** **el alumno elige dónde sentarse**, para no separar grupos de trabajo. Se descartó repartir a los alumnos al asignar (por código o apellido).
- **Solución:**
  - Cuando la clase usa un bloque, la tarjeta lo dice con todos sus espacios: «Tu sección usa 3 laboratorios contiguos: Lab 08 (Aula 307), Lab 04 (Aula 303) y Lab 06 (Aula 305), piso 3 del Nuevo Pabellón. Siéntate en cualquiera».
  - La ruta termina en el laboratorio del bloque más cercano a la escalera o al ascensor (con movilidad reducida, al ascensor) y no recorre los demás.
  - El Horario muestra el bloque como una sola clase con los espacios listados, no como tres clases.
- **Listo cuando:**
  - una clase en bloque se ve como una sola tarjeta con todos sus espacios;
  - la ruta hacia un bloque tiene un solo destino.

### ES-03 · El portal del alumno se llama distinto y tiene un menú más largo que el del docente 🟡

> ✅ **Resuelto en `e6769d7`.**

- **Dónde:** cabecera y menú del portal (`pages/InicioEstudiante.tsx:388`, `components/estudiante/NavegacionEstudiante.tsx`).
- **Qué pasa:** la pantalla se llama «Área del estudiante» y la del docente, «Portal del docente». El menú del alumno tiene 8 entradas (Inicio, Horario, Perfil, Mapa, Ruta, Telegram, Ayuda, Configuración) y el del docente, 5. Configuración solo tiene dos interruptores.
- **Por qué importa:** en móvil, 8 entradas no caben en la barra inferior y las de uso diario compiten con las de una sola vez.
- **Solución:**
  - Mismo nombre en los dos portales («Portal del estudiante» y «Portal del docente»).
  - Menú de 5 entradas: Inicio, Horario, Ruta, Mapa y Perfil.
  - Telegram, Configuración, Ayuda, «Cambiar mi clave» y «Cerrar sesión» pasan al menú de la cuenta, como en el panel (L-01).
- **Listo cuando:** la barra inferior del móvil muestra las 5 entradas sin «Más», y el menú de la cuenta tiene las otras.
- **Relacionado:** L-01, F-19.

### ES-04 · La ruta del backend y la de la pantalla dicen cosas distintas ⚪

> ✅ **Resuelto en `e7eb399`.** Los pasos intermedios del recorrido se siguen calculando en la pantalla, porque dependen del plano y del punto de partida.

- **Dónde:** `backend/src/services/rutaReferencia.service.ts:169` y `frontend/src/components/ruta/rutaEjemplo.ts:84`.
- **Qué pasa:** el backend dice «Ingresar por la puerta principal del Nuevo Pabellón». La pantalla dice que la única entrada desde la calle está en el pabellón antiguo y agrega «Pasa al pabellón nuevo por el pasadizo». La pantalla es la correcta.
- **Por qué importa:** cualquier otro cliente que use la API (por ejemplo, el bot de Telegram) daría una indicación falsa.
- **Causa:** el frontend corrigió los tramos en su copia (`rutaEjemplo.ts`) y el backend no se actualizó.
- **Solución:** corregir los tramos en `rutaReferencia.service.ts` para que coincidan con la pantalla, y que el frontend use los del backend en lugar de su copia.
- **Listo cuando:** `GET` de la ruta devuelve la entrada por el pabellón antiguo y el pasadizo, y `rutaEjemplo.ts` ya no define sus propios textos.

### UI-08 · El resto del día del alumno se lee en una columna angosta 🟡

> ✅ **Resuelto en `093db83`.** Sin comprobar en pantalla.

- **Dónde:** Inicio del estudiante a 390 px, «El resto de tu día».
- **Qué pasa:** la hora, el curso y la etiqueta comparten fila; «Lab. Aula 306 - Laboratorio 07, Lab. Aula 304 - Laboratorio 05» ocupa cinco líneas.
- **Solución:** la hora arriba, el contenido a todo el ancho y cada laboratorio en una línea.
- **Listo cuando:** cada aula se lee en una línea.
- **Relacionado:** ES-01, ES-02.

### AC-17 · Con «Texto grande», el Inicio del estudiante se desplaza de lado ⚪

> ✅ **Resuelto en `093db83`.** Sin comprobar en pantalla.

- **Dónde:** Inicio del estudiante con el ajuste activo, en un marco de 360 px.
- **Qué pasa:** la página mide 368 px sobre 348 disponibles, y el rol se corta en «Estu».
- **Solución:** permitir que la cabecera se parta o se abrevie.
- **Listo cuando:** no hay desplazamiento horizontal a 360 px con texto grande.
- **Relacionado:** UI-06.

---

## 3. Perfil, accesibilidad y ficha médica

### ES-05 · Vincular Telegram pide la clave por chat 🟠

> ✅ **Resuelto en `7978bed`.**

- **Dónde:** pantalla Telegram del alumno (`pages/TelegramAlumnoPage.tsx:254`) y el bot.
- **Qué pasa:** la pantalla indica «Envía en un solo mensaje tu código de alumno y tu clave». El bot borra el mensaje después de leerlo.
- **Por qué importa:**
  - la clave pasa por los servidores de Telegram y queda en las notificaciones del teléfono;
  - enseña al alumno a mandar su clave por chat, que es justo lo que piden los intentos de suplantación.
- **Decisión de producto (27 nov.):** se aprueba el código de un solo uso.
- **Solución:**
  - Backend: `POST /estudiante/telegram/codigo` genera un código aleatorio que vence en 10 minutos y se guarda con su hash. El bot lo acepta con `/start <código>` y vincula el `chat_id` a la cuenta.
  - Frontend: la pantalla muestra el enlace `t.me/<bot>?start=<código>` (un toque en el móvil) y el código de 6 dígitos para escribirlo a mano, con la cuenta regresiva.
  - El bot deja de aceptar código y clave; si alguien los manda, responde cómo vincular con el código y borra el mensaje.
  - Lo mismo para el docente.
- **Listo cuando:**
  - un código vencido o ya usado se rechaza;
  - ningún texto del portal ni del bot pide la clave.

### ES-06 · La ficha médica no cumple su propósito y guarda datos de salud sin uso 🟠

> ✅ **Resuelto en `13eac90`.** La migración `20261205000000_accesibilidad_sin_ficha` elimina la tabla `fichas_medicas`.

- **Dónde:** Perfil del alumno, bloque «Ficha médica» (`pages/PerfilAlumno.tsx:267`); modelo `FichaMedica` en `schema.prisma`.
- **Qué pasa:** la ficha dice «Información que ayuda a atenderte en una emergencia» y, a la vez, «Solo tú la ves, dentro de tu sesión» (la Ayuda lo confirma). En una emergencia nadie del personal puede consultarla. Pide tipo de sangre, alergias, condición especial y contacto de emergencia.
- **Por qué importa:** son datos sensibles que SAIE guarda sin usarlos. Guardarlos es un riesgo sin ningún beneficio.
- **Decisión de producto (27 nov.):** el único propósito de la ficha era saber si el alumno necesita aulas en el piso 1. Se reemplaza por el bloque «Accesibilidad» (ES-07).
- **Solución:**
  - Quitar del perfil el bloque «Ficha médica».
  - Migración que borra `tipoSangre`, `alergias`, `condicionEspecial` y `contactoEmergencia`. `condicionAccesible` pasa a la solicitud de accesibilidad.
  - Actualizar la Ayuda y la sección de privacidad.
- **Listo cuando:** la base ya no tiene esas columnas y el perfil no pide datos de salud.

### ES-07 · El pedido de piso 1 está escondido en la ficha médica y no muestra el resultado 🟡

> ✅ **Resuelto en `13eac90`.** El resultado clase por clase es solo del alumno.

- **Dónde:** Perfil del alumno (`pages/PerfilAlumno.tsx`, campos `condicionAccesible` y `condicionAccesibleHasta`).
- **Qué pasa:** el pedido está dentro de la ficha médica, bajo el aviso «Solo tú la ves», aunque ese dato sí va a Coordinación (el formulario lo aclara más abajo). Después de aprobado, el alumno no sabe qué cambió. En la prueba quedaron 9 de 14 clases en el piso 1, y los laboratorios siguieron en el piso 3 porque solo hay dos laboratorios en el piso 1.
- **Por qué importa:** el alumno no sabe si su pedido sirvió ni por qué algunas clases siguen arriba.
- **Solución:**
  - Un bloque propio **«Accesibilidad»** en el perfil, igual al del docente (`components/docente/AccesibilidadDocente.tsx`): «¿Necesitas que tus clases sean en el piso 1?», permanente o hasta una fecha, con un comentario opcional y sin pedir diagnóstico.
  - Estado del pedido (pendiente, aprobado o rechazado con motivo).
  - Después de aprobado, el resultado: «9 de tus 14 clases quedaron en el piso 1. Los laboratorios siguen en el piso 3; la ruta te lleva por el ascensor».
- **Listo cuando:** el alumno ve su pedido y el resultado sin abrir la ficha médica.
- **Relacionado:** ES-06.

### AC-07 · El alumno no se entera de que cambiaron sus aulas 🟠

> ✅ **Resuelto en `13eac90`.**

- **Dónde:** Inicio, Horario y Perfil del estudiante.
- **Qué pasa:** al aprobar su pedido de piso 1, dos de sus teorías pasaron del Aula 210 al 101 y otra del Aula Magna a las aulas 106 y 107. Solo 9 de 16 clases quedaron en el piso 1. El portal no muestra ningún aviso; el perfil dice «el sistema prioriza el piso 1 para tus clases», sin decir cuáles siguen arriba. El docente sí tiene el bloque «Cambio de aula». Telegram no se pudo probar.
- **Por qué importa:** el alumno puede ir al aula anterior, o creer que ya no tiene clases en pisos altos.
- **Solución:** reutilizar en el portal del estudiante el aviso «Cambio de aula» del docente y marcar en el perfil las clases que no están en el piso 1.
- **Listo cuando:** todo cambio de aula se ve en el portal, y el resultado del pedido se lee clase por clase.
- **Relacionado:** ES-07.

---

## 4. Hallazgos funcionales

### F-20 · La consulta pública muestra dónde está un alumno sin iniciar sesión 🟠

> ✅ **Resuelto en `f12f5a1`.** El segundo dato es la fecha de nacimiento del perfil (no el DNI), con la misma respuesta ante cualquier fallo y bloqueo de 15 minutos tras 5 intentos.

- **Dónde:** «Consultar mi aula sin iniciar sesión» (`pages/Consulta.tsx`, `components/consulta/FormularioBusqueda.tsx`) y `GET /api/v1/consulta/alumno/:codigo` (`consulta.routes.ts`, `consulta.service.ts`).
- **Qué pasa:**
  - sin sesión, el endpoint devuelve el nombre del alumno y sus 14 clases, con curso, docente, día, hora, aula, pabellón y piso;
  - un código que no existe responde 404, lo que confirma cuáles sí existen;
  - el límite es de 120 consultas por minuto por IP (`limitador.middleware.ts`), unas 170 000 al día;
  - los códigos son de 8 dígitos y siguen el año de ingreso, así que se pueden recorrer.
- **Por qué importa:** cualquiera puede saber dónde estará un alumno a cada hora de la semana con solo su código, que suele aparecer en listas y documentos. Es un riesgo para su seguridad.
- **Causa:** la función está especificada así (Issue 3.2). Es una decisión de producto, no un error de código.
- **Opciones evaluadas:**
  - **A · Segundo dato:** pedir el código y los 3 últimos dígitos del DNI o la fecha de nacimiento.
  - **B · Mostrar menos:** solo la clase de hoy o la siguiente, sin nombre ni docente.
  - **C · Solo por curso:** quitar la consulta por alumno y dejar la consulta por curso, que no expone a nadie.
- **Decisión de producto (27 nov.):** opción A con los 3 últimos dígitos del DNI. Si el SUM no trae el DNI, opción C.
- **Solución:**
  - **El DNI tiene que estar en la base.** Hoy `Alumno.dni` es opcional y solo lo llena el alumno en su perfil. La importación de matrículas debe traerlo. Mientras falte para un alumno, la consulta pública no está disponible para él y se le indica que inicie sesión.
  - **Si el reporte del SUM no trae el DNI, se aplica la opción C.** SAIE no usa el DNI para nada más, así que no conviene pedirlo solo para esto. La fecha de nacimiento tiene el mismo problema, y un PIN elegido por el alumno exige que primero inicie sesión, con lo que ya podría ver su horario.
  - **Misma respuesta para todo fallo:** «No encontramos un alumno con esos datos», con el mismo código HTTP, tanto si el código no existe como si el DNI no coincide.
  - **Límite por código, además de por IP:** 3 dígitos son 1000 combinaciones; tras 5 intentos fallidos para un mismo código, se bloquea la consulta de ese código por 15 minutos.
  - El endpoint pasa a `POST /consulta/alumno` con `{ codigo, dniFinal }` en el cuerpo, para que el dato no quede en los registros de URL.
- **Listo cuando:**
  - sin el DNI correcto, la respuesta es idéntica para un código existente y uno inexistente;
  - el sexto intento fallido sobre un código responde «Intenta de nuevo en 15 minutos»;
  - QA cubre los tres casos.

### UI-02 · La consulta pública rechaza los códigos de curso reales 🔴

> ✅ **Resuelto en `6d232a0`.** Se aceptan los códigos reales; la búsqueda por nombre de curso no se agregó.

- **Dónde:** `/consulta`; `frontend/src/utils/consulta.ts:29-31`.
- **Qué pasa:** `202SW0104` y `202sw0806` dan «Ingresa 8 dígitos (alumno) o un código de curso como CC-101». `GET /api/v1/consulta/curso/202SW0104` responde 200 con sus secciones.
- **Por qué importa:** desde la pantalla no se puede consultar ningún curso de la Facultad.
- **Causa:** el patrón exige un guion (`^[A-Za-z0-9]+-[A-Za-z0-9]+$`); los códigos reales no lo tienen.
- **Solución:** aceptar el formato real (alfanumérico, con o sin guion) distinguiéndolo de los 8 dígitos del alumno, y usar un código real en el ejemplo. Evaluar la búsqueda por nombre del curso.
- **Listo cuando:** `202SW0104` muestra sus secciones.
- **Relacionado:** F-20. Su alternativa C deja solo la consulta por curso, que hoy no funciona.

---

## 5. Lo que funciona bien

- **Horario:**
  - la vista de día y la de semana muestran pabellón y piso;
  - «Mis cursos» lista cada sección con su docente y su aula;
  - una clase muestra «Próxima» y el tiempo que falta.
- **Ruta:**
  - funciona para aulas y bloques de laboratorios;
  - con movilidad reducida aprobada, sube por el «Ascensor accesible» y marca cada tramo como accesible;
  - no deja ver la ruta de una sección en la que el alumno no está matriculado.
- **Pedido de piso 1:** se aprueba y reasigna en ~2 s; en la prueba, 9 de 14 clases pasaron al piso 1.
- **Perfil:** valida DNI, teléfono y fecha de nacimiento. No deja editar el nombre, el código ni el correo, ni marcar la movilidad reducida por fuera del pedido.
- **Ayuda:** explica «En revisión», los cambios de aula, la privacidad y qué hacer si se olvida la clave.
