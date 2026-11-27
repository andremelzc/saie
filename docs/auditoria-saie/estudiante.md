# Portal del estudiante

> Parte de la [auditoría de SAIE](README.md). **Entorno:** copia local de `develop` (`62c42d3`) con datos sembrados y un alumno de prueba con 14 clases a la semana (7 cursos, teoría y laboratorio). Se probaron todas las pantallas en Claude in Chrome y todas las acciones por la API, incluida la consulta pública sin sesión. Las decisiones comunes están en [transversal.md](transversal.md). **Cada hallazgo trae su solución.**

El estudiante necesita saber **a dónde ir y cuándo**. Todo lo demás (perfil, Telegram, ayuda) es secundario.

---

## 1. Resumen

| # | Problema | Solución | Sev. |
|---|---|---|---|
| 1 | El Inicio y la Ruta dicen «Aula 201» sin pabellón, y hay un Aula 201 en cada pabellón (ES-01) | El formato único de espacio, que siempre incluye el pabellón | 🔴 |
| 2 | Si la sección ocupa un bloque de 2 o 3 laboratorios, el alumno no sabe a cuál entrar, y la ruta lo lleva por todos (ES-02) | Decidir cómo se reparte a los alumnos y decírselo | 🟠 |
| 3 | Para vincular Telegram, el alumno manda su clave en un mensaje del chat (ES-05) | Vincular con un código de un solo uso generado en la web | 🟠 |
| 4 | Sin iniciar sesión, cualquiera ve dónde está un alumno a cada hora con solo su código (F-20) | Decisión de producto: pedir un segundo dato o mostrar solo la clase de hoy | 🟠 |
| 5 | La ficha médica es «para una emergencia», pero «solo tú la ves» (ES-06) | Decidir quién la puede ver o quitar el propósito de emergencia | 🟠 |

---

## 2. Inicio, horario y ruta

| ID | Hallazgo | Solución | Sev. |
|---|---|---|---|
| ES-01 | **El Inicio no dice el pabellón:** «Teoría Aula 201», «Lab. Aula 304 - Laboratorio 01». Hay dos Aula 201 (una por pabellón) y dos «Laboratorio 01». El selector de la Ruta tampoco lo dice («· Aula 102»). El Horario sí lo dice («Aula 201 · Nuevo Pabellón, piso 2»), así que el dato existe. Un alumno que solo mira el Inicio puede ir al pabellón equivocado. | Usar en todo el portal el `formatearEspacio` de [Transversal §1.1](transversal.md): «Aula 201 · Nuevo, piso 2» en tarjetas y selectores. | 🔴 |
| ES-02 | **Bloques de varios laboratorios:** de las 14 clases del alumno, 4 están en bloques de 2 o 3 laboratorios contiguos («Aula 307 - Laboratorio 08, Aula 303 - Laboratorio 04, Aula 305 - Laboratorio 06»). Nada dice en cuál le toca. La Ruta lo lleva por los tres como pasos 4, 5 y 6 («Acceder a la sala contigua del bloque»). | **Decisión de producto.** Opción A: repartir a los alumnos al asignar (por orden de código o de apellido) y mostrar «Tu laboratorio: Lab 04 (Aula 303)». Opción B: si el docente reparte en la clase, decirlo: «Tu sección usa 3 laboratorios contiguos en el piso 3; tu docente te indica en cuál sentarte», y la ruta termina en el primero. | 🟠 |
| ES-03 | La pantalla se llama «Área del estudiante» y la del docente, «Portal del docente». El menú tiene 8 entradas (Inicio, Horario, Perfil, Mapa, Ruta, Telegram, Ayuda, Configuración) frente a 5 del docente. Configuración solo tiene dos interruptores. | Mismo nombre en los dos portales. Menú de 5 entradas (Inicio, Horario, Ruta, Mapa, Perfil), con Telegram, Configuración, Ayuda, «Cambiar mi clave» y «Cerrar sesión» en el menú de la cuenta, como se propone para el panel (L-01). | 🟡 |
| ES-04 | Los textos de la ruta que manda el backend no coinciden con los que muestra la pantalla. El backend dice «Ingresar por la puerta principal del Nuevo Pabellón»; la pantalla dice que la única entrada desde la calle está en el pabellón antiguo y agrega el paso «Pasa al pabellón nuevo por el pasadizo». La pantalla es la correcta. | Corregir los tramos en el backend, que es la fuente que usaría cualquier otro cliente (por ejemplo, el bot de Telegram). | ⚪ |

## 3. Perfil, accesibilidad y ficha médica

| ID | Hallazgo | Solución | Sev. |
|---|---|---|---|
| ES-05 | **Vincular Telegram pide la clave por chat:** «Envía en un solo mensaje tu código de alumno y tu clave». Aunque el bot borra el mensaje, la clave pasa por los servidores de Telegram y queda en las notificaciones del teléfono. Además enseña al alumno a mandar su clave por chat, que es justo lo que piden los intentos de suplantación. | Vincular con un **código de un solo uso**: la pantalla genera un enlace `t.me/<bot>?start=<código>` (o un código de 6 dígitos) que vence en 10 minutos. El bot nunca pide la clave. | 🟠 |
| ES-06 | **La ficha médica no puede cumplir su propósito:** dice «Información que ayuda a atenderte en una emergencia» y, a la vez, «Solo tú la ves, dentro de tu sesión» (la Ayuda lo confirma). En una emergencia nadie del personal puede consultarla. | **Decisión de producto.** O se define quién la ve (por ejemplo, Coordinación o el tópico, con el consentimiento del alumno y registro de cada consulta), o se quita el texto de emergencia y queda como nota personal. | 🟠 |
| ES-07 | **El pedido de piso 1 está escondido dentro de la ficha médica,** bajo el aviso «Solo tú la ves», aunque ese dato sí va a Coordinación (el formulario lo aclara más abajo). Después de aprobado, el alumno no sabe qué cambió. En la prueba quedaron «9 de 14 clases en el piso 1», y los laboratorios siguieron en el piso 3 porque solo hay dos laboratorios en el piso 1. | Un bloque propio **«Accesibilidad»** en el perfil, fuera de la ficha médica, igual al del docente: estado del pedido y resultado («9 de tus 14 clases quedaron en el piso 1; los laboratorios siguen en el piso 3, con ruta por ascensor»). | 🟡 |

---

## 4. Hallazgos funcionales

### F-20 · La consulta pública muestra dónde está un alumno sin iniciar sesión 🟠

**Reproducir:** sin sesión, `GET /api/v1/consulta/alumno/<código>` (o la pantalla *Consultar mi aula sin iniciar sesión*) devuelve:
- el nombre del alumno;
- sus 14 clases: curso, docente, día, hora, aula, pabellón y piso.

Un código que no existe responde 404, lo que confirma cuáles sí existen. El límite es de 120 consultas por minuto por IP, unas 170 000 al día. Los códigos son de 8 dígitos y siguen el año de ingreso, así que se pueden recorrer.

**Por qué importa:** cualquiera puede saber dónde estará un alumno a cada hora de la semana sabiendo solo su código, que suele aparecer en listas y documentos.

**La función está especificada** (Issue 3.2), así que es una decisión de producto, no un error de código.

**Opciones:**
- **A · Segundo dato:** pedir el código y los últimos 3 dígitos del DNI o la fecha de nacimiento.
- **B · Mostrar menos:** solo la clase de hoy o la siguiente, sin nombre ni docente.
- **C · Solo por curso:** la consulta por curso ya da el aula de cada sección sin exponer a nadie; quitar la consulta por alumno.

Con cualquiera de las tres: responder igual para un código existente y uno inexistente, y bajar el límite por IP.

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
