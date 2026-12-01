# Jefatura de Laboratorios

> Parte de la [auditoría de SAIE](README.md). **Entornos:** el deploy (`develop` en `62c42d3`) para la UI/UX y una copia local con datos para lo funcional. Las decisiones comunes (tipografía, formatos, controles, barra lateral) están en [transversal.md](transversal.md) y no se repiten aquí. Cada hallazgo sigue el [formato común](README.md#formato-de-cada-hallazgo).
>
> **Prototipo:** [jefatura.html](prototipos/jefatura.html) muestra estas soluciones; qué hallazgo ilustra cada vista está en [prototipos/README.md](prototipos/README.md).

---

## 0. El trabajo de Jefatura

Jefatura no asigna aulas: **mantiene los espacios** para que la asignación funcione, y es el soporte técnico de todos (decisión de F-02). Su trabajo tiene cuatro flujos:

| Flujo | Qué dispara | Qué tiene que lograr |
|---|---|---|
| **A · Desbloquear secciones** | Una sección de laboratorio quedó sin aula porque ningún laboratorio libre a su hora tiene el software | Instalar el software en un laboratorio adecuado y que la sección reciba aula |
| **B · Mantener el estado** | Se instala o desinstala software; una PC se malogra o se repara | Que SAIE refleje el software y el aforo real de cada laboratorio |
| **C · Atender incidencias** | Un docente reporta un problema en un aula o un laboratorio | Resolverlo y cerrar la incidencia con un comentario |
| **D · Revisar alertas** | Un cambio de Jefatura dejó a una sección asignada sin el software o sin lugar | Corregir el laboratorio o avisar a Coordinación |

La pregunta para cada pantalla fue: **¿ayuda a terminar uno de estos flujos sin salir a buscar datos a otra parte?**

---

## 1. Resumen ejecutivo

### 1.1 Problemas principales

| # | Problema | Solución | Sev. |
|---|---|---|---|
| 1 | Para desbloquear una sección, Jefatura tiene que recordar tres programas, adivinar qué laboratorio está libre el sábado de 10:00 a 12:00 y luego esperar a que Coordinación pulse «Reintentar» (J-01 a J-03). | Tarjeta con los laboratorios candidatos y botón «Instalar aquí», que abre el formulario con el laboratorio y el software ya marcados; al guardar, SAIE reintenta la asignación solo. | 🔴 |
| 2 | Resolver una incidencia de «Equipo que no funciona» o «Falta software» no cambia el laboratorio; hay que ir a otra pantalla y volver a cerrarla (J-08). | Acciones dentro de la incidencia que actualizan el laboratorio y la cierran en un solo paso. | 🟠 |
| 3 | Desmarcar un programa puede dejar sin software a secciones ya asignadas y el formulario no lo advierte (J-16). | Mostrar «Lo piden 3 secciones» junto a cada programa y una vista previa de las alertas antes de guardar. | 🔴 |
| 4 | Una alerta de software se puede cerrar aunque el programa siga faltando (AC-03) | Comprobar la causa antes de cerrar y reabrirla si persiste | 🔴 |
| 5 | Las tarjetas de Laboratorios no abren nada: no se ve qué software tiene, cuándo está libre ni sus incidencias (J-11). | Detalle del laboratorio con horario semanal, software, PCs, incidencias e historial. | 🟠 |
| 6 | Las solicitudes de software de los docentes llegan solo a Coordinación, aunque quien instala es Jefatura (J-19). | Las solicitudes aprobadas aparecen en Jefatura como «Por instalar». | 🟠 |
| 7 | Hay tres bandejas separadas (secciones que esperan software, alertas e incidencias) con estilos distintos, y «Alertas: 0» convive con una sección bloqueada por software (J-06). | Una bandeja «Pendientes» con tres tipos y el mismo formato. | 🟠 |

### 1.2 Decisiones que se proponen

1. **Jefatura trabaja desde el laboratorio.** El detalle de cada laboratorio concentra horario, software, PCs, incidencias e historial. «Cambio de laboratorio» deja de ser una pantalla aparte y pasa a ser la edición de ese detalle.
2. **Ningún traspaso manual entre roles.** Cuando Jefatura instala lo que falta, SAIE reintenta la asignación y avisa a Coordinación del resultado. Cuando Coordinación aprueba software, Jefatura recibe la tarea.
3. **Antes de guardar, se ve el efecto.** Todo cambio de software o de PCs muestra qué secciones gana o pierde.
4. **Un solo lugar para lo pendiente,** con el mismo formato de bandeja que Coordinación.

---

## 2. Flujo A · Desbloquear una sección que espera software

Hoy, en el Inicio (`pages/admin/InicioAdmin.tsx`, bloque «Secciones que esperan software»):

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

### J-01 · Para elegir dónde instalar falta saber qué laboratorios están libres 🔴

> ✅ **Resuelto en `88f2c03` y `427fac9`.**

- **Dónde:** Inicio de Jefatura, tarjeta de cada sección que espera software.
- **Qué pasa:** la tarjeta dice qué falta y a qué hora, pero no qué laboratorios están libres el sábado de 10:00 a 12:00, cuántos lugares tienen ni qué les falta a cada uno. Jefatura tiene que cruzar a mano la lista de Laboratorios (que solo muestra el estado «ahora») con el catálogo.
- **Por qué importa:** si instala en un laboratorio ocupado a esa hora o con pocos lugares, la sección sigue sin aula y el trabajo se pierde.
- **Solución:**
  - Backend: `GET /admin/secciones-escaladas/:id/candidatos` devuelve los laboratorios libres en todas las franjas de la sección, con su aforo real y los programas que les faltan, y aparte los que ya tienen el software pero están ocupados (con la sección que los ocupa).
  - La tarjeta muestra los candidatos ordenados por cuántos programas les faltan y luego por ajuste de aforo: «Lab 05 · Nuevo, piso 3 · 21 lugares · faltan 3».
- **Listo cuando:** la tarjeta lista los laboratorios libres a la hora de la sección, con aforo y faltantes, y ningún candidato está ocupado en alguna de sus franjas.
- **Relacionado:** J-02, J-03, B-01 (la misma tarjeta en Coordinación).

### J-02 · «Instalar en un laboratorio» abre el formulario vacío 🔴

> ✅ **Resuelto en `88f2c03` y `942c1b0`.**

- **Dónde:** botón de la tarjeta (`InicioAdmin.tsx:394`) y «Cambio de laboratorio» (`pages/admin/CambioLaboratorio.tsx`).
- **Qué pasa:** el botón lleva a `/admin/laboratorio` sin `?lab=` ni software marcado. Hay que elegir el laboratorio en un desplegable de 18 opciones y buscar los tres programas entre 47 casillas.
- **Por qué importa:** cada paso manual es una oportunidad de marcar el programa o el laboratorio equivocado.
- **Causa:** el enlace no pasa parámetros; `CambioLaboratorio.tsx:281` ya sabe leer `?lab=`, pero nadie lo usa desde aquí.
- **Solución:**
  - Un botón por candidato, **«Instalar aquí»**, que abre la edición de ese laboratorio con `?lab=<id>&marcar=<ids de software>`.
  - El formulario marca y resalta los programas que llegan en `marcar`, y los sube al principio de la lista.
  - Solo queda confirmar.
- **Listo cuando:** desde la tarjeta se llega al formulario con el laboratorio elegido y los programas marcados, y basta con «Guardar».
- **Relacionado:** J-01, J-03.

### J-03 · Después de instalar, la sección sigue sin aula hasta que Coordinación la reintente 🔴

> ✅ **Resuelto en `942c1b0`.**

- **Dónde:** el texto de la tarjeta y `PUT /admin/laboratorios/:id` (`laboratorio.service.ts`).
- **Qué pasa:** la tarjeta pide que, después de instalar, Coordinación pulse «Reintentar». Nadie le avisa a Coordinación.
- **Por qué importa:** la sección sigue sin aula hasta que alguien lo note; los alumnos ven «En revisión» aunque el problema ya se resolvió.
- **Solución:**
  - Al final de `PUT /admin/laboratorios/:id`, si el cambio cubre el software de secciones escaladas por `SOFTWARE_FALTANTE`, el backend reintenta su asignación con `ejecutarAsignacionADemanda`.
  - La respuesta incluye el resultado y la pantalla lo muestra: «Instalado en Lab 05. 202SW0707 · 2-LAB quedó asignada a Lab 05».
  - Si no se puede (el laboratorio se ocupó entretanto), la sección queda en espera con el motivo actualizado.
  - El resultado queda en el Historial y avisa a Coordinación y a los alumnos por Telegram.
- **Listo cuando:** guardar una instalación que cubre a una sección escalada la deja asignada sin intervención de Coordinación, y QA lo cubre con una prueba.
- **Relacionado:** J-01, J-02, B-03.

### J-04 · La sección se nombra en mayúsculas y distinto que en Coordinación 🟡

> ✅ **Resuelto en `5151b4c`.** El formato de sección se aplica en las pantallas de esta etapa; el resto, cuando se toquen.

- **Dónde:** tarjeta de la sección en el Inicio de Jefatura.
- **Qué pasa:** «REDES Y TRANSMISIÓN DE DATOS · Grupo 2 · Laboratorio», con el nombre tal como viene del SUM, y debajo «202SW0707 · 2-LAB». En Coordinación se lee de otra forma.
- **Por qué importa:** Jefatura y Coordinación hablan de la misma sección con palabras distintas, y el nombre en mayúsculas se lee como un error de carga.
- **Solución:** el formato único de sección (T-01): «Redes y Transmisión de Datos · Grupo 2 · Laboratorio», con el código del curso en gris solo si hace falta.
- **Listo cuando:** la sección se nombra igual en Jefatura y en Coordinación.
- **Relacionado:** T-01, T-05.

### J-05 · No se dice quién dicta ni desde cuándo espera la sección 🟡

> ✅ **Resuelto en `88f2c03` y `427fac9`.**

- **Dónde:** la misma tarjeta.
- **Qué pasa:** no aparecen el docente ni la fecha en que la sección pasó a revisión.
- **Por qué importa:** son los datos que deciden la urgencia: una sección que espera desde hace dos semanas va primero.
- **Solución:** agregar «Docente · espera desde el 25 nov.», y ordenar las tarjetas por antigüedad. La fecha sale del historial de la asignación.
- **Listo cuando:** cada tarjeta muestra el docente y la fecha de espera, y la más antigua va primero.

### Solución conjunta: tarjeta de decisión de Jefatura

La contraparte de la tarjeta de Coordinación ([Coordinación §3.2](coordinacion.md)):

```
┌──────────────────────────────────────────────────────────────────────┐
│ Redes y Transmisión de Datos · Grupo 2 · Laboratorio  Espera desde 25 nov.│
│ Docente F · 6 alumnos · Sábado 10:00–12:00                            │
│ Falta: Cisco Packet Tracer · GNS3 · Wireshark                         │
│ ──────────────────────────────────────────────────────────────────── │
│ Libres a esa hora                                                     │
│  Lab 05 · Nuevo · piso 3     21 lugares   Faltan 3   [Instalar aquí]  │
│  Lab 11 · Antiguo · piso 1   21 lugares   Faltan 3   [Instalar aquí]  │
│ Ya lo tienen, pero están ocupados: Lab 01, 02 y 03 · Nuevo            │
└──────────────────────────────────────────────────────────────────────┘
```

*(Los laboratorios candidatos son de ejemplo.)*

Después de guardar la instalación: aviso «Instalado en Lab 05. La sección quedó asignada a Lab 05» y la tarjeta desaparece.

---

## 3. Flujo B · Mantener el estado del laboratorio

### 3.1 «Laboratorios y equipos»

### J-10 · «Ocupado» se pinta como un problema 🟡

> ✅ **Resuelto en `5bb69d9`.**

- **Dónde:** tarjetas de Laboratorios (`pages/admin/LaboratoriosAdminPage.tsx:50`, `OCUPADO: 'peligro'`).
- **Qué pasa:** «Ocupado» se muestra en rojo con un triángulo de advertencia, el mismo tono que un problema.
- **Por qué importa:** que un laboratorio esté en uso es lo normal; con todo en rojo, los problemas reales no destacan.
- **Solución:** «Ocupado» en tono informativo; el rojo y el triángulo solo para «Con alerta» y PCs fuera de servicio.
- **Listo cuando:** un laboratorio ocupado sin problemas no se ve en rojo.

### J-11 · Las tarjetas de laboratorio no abren ningún detalle 🟠

> ✅ **Resuelto en `ac7a154`.**

- **Dónde:** Laboratorios (`LaboratoriosAdminPage.tsx`).
- **Qué pasa:** «34 programas» no dice cuáles; no hay horario de la semana, así que no se sabe cuándo está libre para instalar o dar mantenimiento; no se ven sus incidencias ni su historial.
- **Por qué importa:** para cualquier decisión, Jefatura tiene que buscar en tres pantallas.
- **Solución:** tarjeta pulsable que abre el **detalle del laboratorio** (§3.3), con un endpoint `GET /admin/laboratorios/:id` que reúne horario semanal, software, PCs, incidencias e historial de cambios.
- **Listo cuando:** desde la tarjeta se ve todo lo del laboratorio sin salir de la pantalla.

### J-12 · Laboratorios de dos pabellones mezclados por número 🟠

> ✅ **Resuelto en `ac7a154`.**

- **Dónde:** Laboratorios.
- **Qué pasa:** el orden mezcla pabellones por número de aula: «Aula 206 - Data center» (Nuevo) junto a «Aula 206 - Laboratorio 09» (Antiguo), y «Laboratorio 01» a «08» existen en los dos pabellones.
- **Por qué importa:** es fácil confundir el laboratorio y editar el que no es.
- **Solución:** agrupar por pabellón y piso, con encabezados, y usar el nombre corto único «Lab 07 · Nuevo (Aula 306)» (T-03).
- **Listo cuando:** los laboratorios se ven agrupados por pabellón y piso, y ningún nombre se repite.
- **Relacionado:** T-03, C-11.

### J-13 · La barra de aforo está llena y verde en todos los laboratorios 🟡

> ✅ **Resuelto en `ac7a154`.**

- **Dónde:** tarjetas de Laboratorios.
- **Qué pasa:** «Aforo real 40 de 40 nominal» con la barra completa en todos, porque no hay PCs fuera de servicio. El Data center muestra «0 de 0», «34 programas» y «Reportar cambio», aunque no es asignable.
- **Por qué importa:** si todas las barras se ven iguales, el laboratorio con aforo reducido no destaca; y los espacios no asignables ofrecen acciones que no tienen sentido.
- **Solución:**
  - Mostrar «40 PCs» y, solo si hay PCs malogradas, «3 fuera de servicio · aforo real 37» en ámbar.
  - Llevar los espacios no asignables a un grupo plegado al final (C-07).
- **Listo cuando:** la barra solo aparece cuando el aforo real es menor que el nominal.
- **Relacionado:** C-07, C-08.

### J-14 · «Ahora» no dice el curso ni el docente 🟡

> ✅ **Resuelto en `5bb69d9`.**

- **Dónde:** tarjetas de Laboratorios.
- **Qué pasa:** «Ahora: 202SW0607 · Sección 1-LAB, 10:00 – 12:00».
- **Por qué importa:** si hay que cortar la luz o revisar una PC, Jefatura necesita saber a quién avisar; con el código de la sección no lo sabe.
- **Solución:** «Ahora: Sistemas Operativos · Grupo 1 · Laboratorio · Docente E · hasta las 12:00».
- **Listo cuando:** la ocupación actual nombra el curso y el docente.
- **Relacionado:** T-01.

### 3.2 «Cambio de laboratorio»

### J-15 · «Cambio de laboratorio» parece mover una sección 🟠

> ✅ **Resuelto en `ac7a154`.**

- **Dónde:** menú de Jefatura y `pages/admin/CambioLaboratorio.tsx`.
- **Qué pasa:** el nombre se lee como «mover una sección a otro laboratorio». En realidad es actualizar el software y las PCs.
- **Por qué importa:** Jefatura y Coordinación buscan ahí cosas que no hace, y lo que sí hace (editar el software y las PCs) no se encuentra desde el laboratorio.
- **Solución:** quitarla del menú; pasa a ser **«Editar»** dentro del detalle del laboratorio (§3.3), con los bloques «Software» y «PCs». La ruta `/admin/laboratorio?lab=` sigue existiendo como acceso directo.
- **Listo cuando:** el menú de Jefatura ya no tiene «Cambio de laboratorio».
- **Relacionado:** C-12.

### J-16 · Desmarcar un programa no advierte que lo usan secciones asignadas 🔴

> ✅ **Resuelto en `942c1b0`.**

- **Dónde:** lista de software de `CambioLaboratorio.tsx`.
- **Qué pasa:** 47 casillas en orden alfabético, sin categorías. Desmarcar un programa no advierte que hay secciones asignadas a ese laboratorio que lo exigen; la alerta aparece después, en otra pantalla. Confirmado en la copia local el 28 nov.: no se advierte nada antes de guardar.
- **Por qué importa:** un clic equivocado deja secciones asignadas sin el software que necesitan, y Jefatura no se entera.
- **Solución:**
  - Agrupar por categoría, con filtro «Instalados · No instalados».
  - Junto a cada programa instalado, **«Lo piden 3 secciones»**.
  - Backend: `POST /admin/laboratorios/:id/simular` con el cambio propuesto, que devuelve las secciones que perderían o ganarían el software.
  - Antes de guardar, un resumen: «Se quita Wireshark: 2 secciones asignadas aquí quedarán sin software (Redes y Transmisión de Datos · Grupo 1 · Laboratorio, …)», con la opción de cancelar.
- **Listo cuando:** quitar un programa que una sección asignada exige muestra las secciones afectadas antes de guardar.
- **Relacionado:** J-34, F-05.

### J-17 · Las PCs se reportan con un número, sin ver su efecto 🟠

> ✅ **Resuelto en `942c1b0`.**

- **Dónde:** campo «Número total de PCs fuera de servicio» (`CambioLaboratorio.tsx:187`).
- **Qué pasa:** un solo número, sin decir cuáles ni por qué, y sin mostrar el efecto en el aforo.
- **Por qué importa:** Jefatura no sabe si su cambio deja a una sección sin lugar hasta que aparece la alerta.
- **Solución:**
  - Conservar el número (basta para la asignación) y ajustarlo con − y +.
  - El **efecto en vivo**: «Aforo real: 21 → 19 · 1 sección de 21 alumnos quedará sin lugar».
  - Una nota opcional y el vínculo con la incidencia que lo originó, si la hay.
- **Listo cuando:** al cambiar el número se ve el aforo resultante y las secciones afectadas antes de guardar.
- **Relacionado:** J-08, F-09.

### J-18 · El formulario está desactivado hasta elegir el laboratorio 🟡

> ✅ **Resuelto en `ac7a154`.**

- **Dónde:** `CambioLaboratorio.tsx`.
- **Qué pasa:** todo el formulario aparece desactivado bajo un desplegable de 18 opciones.
- **Por qué importa:** un paso que no aporta y un desplegable largo donde es fácil elegir el laboratorio de nombre parecido en el otro pabellón.
- **Solución:** al entrar desde el detalle, el laboratorio ya está elegido. El desplegable solo queda en el acceso directo, con búsqueda y agrupado por pabellón.
- **Listo cuando:** desde el detalle o desde «Instalar aquí» no hay que elegir el laboratorio.

### AC-05 · «Cambio de laboratorio» guarda la mitad y rechaza la otra 🟠

> ✅ **Resuelto en `942c1b0`.**

- **Dónde:** *Cambio de laboratorio*; `CambioLaboratorio.tsx:332`.
- **Qué pasa:** se desmarcó un programa y se escribieron 30 PCs malogradas en un laboratorio de 21. El campo no avisa; al guardar, el programa se quita (y genera una alerta) y las PCs se rechazan: «…excede el aforo nominal (21) de Aula 307 - Laboratorio 08 Los demás cambios sí se guardaron».
- **Por qué importa:** quien corrige un error de tecleo ya cambió el software sin haberlo confirmado.
- **Causa:** son dos peticiones separadas y el máximo no se valida en el campo.
- **Solución:** validar el máximo al escribir y no guardar nada si un dato es inválido. Al guardar, decir qué cambió y cuántas alertas generó.
- **Listo cuando:** un valor inválido no guarda ningún cambio.
- **Relacionado:** J-16, J-17, J-34.

### 3.3 Solución conjunta: detalle del laboratorio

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
  25 nov. · Cambio de software (Jefatura) → Redes · Grupo 2 · Lab. pasó a revisión
```

*(Horario, incidencia e historial de ejemplo.)*

El **historial** responde una pregunta que hoy la interfaz no contesta: por qué una sección perdió su laboratorio. En el deploy, una sección de Redes estaba asignada a Lab 07 y pasó a revisión el 25 nov.; hoy Lab 07 no tiene ninguno de los tres programas que pide. Ni Jefatura ni Coordinación pueden ver qué cambió ni quién lo hizo: cada cambio de software y de PCs se guarda en la tabla `HistorialEspacio`, pero ninguna pantalla la muestra (J-36).

Al guardar, el formulario actual solo dice «Cambios guardados: …»; no informa las alertas que el cambio generó (verificado en `CambioLaboratorio.tsx`). El detalle muestra ese efecto (J-16, J-17).

---

## 4. Flujo C · Atender incidencias

### J-08 · Cerrar una incidencia no actualiza el laboratorio 🟠

> ✅ **Resuelto en `85c57d7`.**

- **Dónde:** bandeja de Incidencias (`pages/admin/IncidenciasAdminPage.tsx`).
- **Qué pasa:** los tipos son «Equipo que no funciona», «Falta software» y «Otro problema». Si una PC se malogró, hay que ir a «Cambio de laboratorio», cambiar el número, volver y cerrar la incidencia con un comentario.
- **Por qué importa:** son dos pasos en dos pantallas; si se olvida uno, el aforo real queda mal o la incidencia queda abierta.
- **Solución:**
  - En el detalle de la incidencia, una acción según el tipo: **«Marcar 1 PC fuera de servicio y cerrar»** o **«Registrar instalación y cerrar»**. Actualiza el laboratorio y cierra la incidencia con un comentario automático que se puede editar.
  - Al revés: al guardar un cambio en un laboratorio con incidencias abiertas del mismo tipo, ofrecer cerrarlas.
  - Backend: `PATCH /admin/incidencias/:id/resolver` acepta un `cambioLaboratorio` opcional y aplica los dos cambios en una transacción.
- **Listo cuando:** una incidencia de equipo se cierra y descuenta la PC en un solo paso.
- **Relacionado:** J-17.

### J-09 · La bandeja de incidencias no sigue el formato de las demás 🟡

> ✅ **Resuelto en `5bb69d9`.** Título, subtítulo y filtros; la plantilla común de bandeja queda para D-02 (Etapa 6).

- **Dónde:** `IncidenciasAdminPage.tsx:290`.
- **Qué pasa:** se llama «Revisión de incidencias» y su subtítulo es «Jefatura de Laboratorios», que no explica nada; en Alertas el subtítulo sí describe la pantalla. El filtro de estado es un selector segmentado y el de prioridad, un desplegable.
- **Por qué importa:** cada bandeja se aprende de nuevo, y el subtítulo no le dice a quien llega qué tiene que hacer ahí.
- **Solución:** la plantilla única de bandeja (D-02): título igual al del menú («Incidencias»), subtítulo que diga qué se atiende («Problemas que reportan los docentes en aulas y laboratorios») y todos los filtros con el mismo control.
- **Listo cuando:** Incidencias, Alertas y Solicitudes comparten estructura.
- **Relacionado:** D-02, J-32.

### J-20 · La incidencia no dice cuándo es la próxima clase en ese espacio 🟡

> ✅ **Resuelto en `85c57d7`.**

- **Dónde:** detalle de la incidencia.
- **Qué pasa:** no dice qué secciones usan el espacio ni si la próxima clase empieza pronto.
- **Por qué importa:** es lo que define la urgencia real, más que la prioridad que eligió el docente.
- **Solución:**
  - Agregar «Próxima clase: Sistemas Operativos · Grupo 1 · Laboratorio, hoy 14:00».
  - Ordenar la bandeja por la próxima clase y marcar «urgente» si es en menos de dos horas.
- **Listo cuando:** cada incidencia muestra la próxima clase del espacio, y las urgentes van primero.

---

## 5. Flujo D · Alertas y la bandeja única

### J-06 · «Alertas: 0» mientras una sección espera software 🟠

> ✅ **Resuelto en `7749cf8`.**

- **Dónde:** Inicio y Alertas de Jefatura.
- **Qué pasa:** el Inicio dice «Alertas pendientes: 0» y el filtro «Software (0)», mientras hay una sección bloqueada por software. En el código son cosas distintas (las alertas solo nacen de un cambio de Jefatura que afecta a una asignación vigente), pero para Jefatura ambas son «falta software».
- **Por qué importa:** Jefatura mira la cifra, ve 0 y no atiende lo que está bloqueado.
- **Solución:** una sola entrada de menú, **«Pendientes»**, con tres pestañas del mismo formato: **Secciones sin software · Incidencias · Alertas por cambios**. Cada tarjeta dice qué pasó, a qué sección o espacio afecta y qué hacer, con la acción principal a la derecha.
- **Listo cuando:** una sección escalada por software cuenta como pendiente de Jefatura en el Inicio y en el menú.
- **Relacionado:** J-23, D-03.

### J-07 · Los textos de Alertas no coinciden con sus filtros ni con el menú 🟡

> ✅ **Resuelto en `5bb69d9`.**

- **Dónde:** `pages/admin/AlertasAdmin.tsx:61` y `:168`.
- **Qué pasa:** el estado vacío dice «No hay alertas de software ni de capacidad», pero el filtro incluye «Accesibilidad». El título es «Centro de alertas» y en el menú, «Alertas».
- **Por qué importa:** si el texto vacío deja fuera un tipo que el filtro sí muestra, el usuario no sabe si ese tipo se revisó.
- **Solución:** título «Alertas», igual al menú, y un estado vacío que no enumere tipos: «No hay alertas pendientes».
- **Listo cuando:** el título y el estado vacío coinciden con el menú y los filtros.

### AC-03 · Una alerta de software se cierra aunque el programa siga faltando 🔴

> ✅ **Resuelto en `3a510b1`.**

- **Dónde:** *Centro de alertas* → «Marcar como resuelta»; `alerta.service.ts:235-269`.
- **Qué pasa:** se quitó Docker Desktop de un laboratorio donde 202SW0806 lo exige, y se marcó la alerta como resuelta sin reinstalarlo. El Inicio de Jefatura dice «No hay alertas pendientes», la asignación sigue vigente y un cambio posterior en el mismo laboratorio no volvió a crearla. La comprobación sí lo cuenta («software completo (1)»).
- **Por qué importa:** la sección llega a clase sin el programa y nadie tiene ya un aviso.
- **Causa:** resolver solo cambia el estado; no comprueba la causa.
- **Solución:** en el mismo diálogo, si la causa persiste, decirlo («Docker Desktop sigue sin instalar para 1 sección») y exigir un motivo, o impedir el cierre. La comprobación debe reabrir la alerta.
- **Listo cuando:** ningún incumplimiento queda sin una alerta visible.
- **Relacionado:** F-05 (el caso contrario).

---

## 6. Inicio

**Métricas actuales:** Alertas pendientes 0 · Incidencias pendientes 0 · Laboratorios activos 17/18 · PCs operativas 376 · PCs inoperativas 0.

### J-21 · «PCs operativas» y «PCs inoperativas» dicen lo mismo 🟡

> ✅ **Resuelto en `821a093`.**

- **Dónde:** métricas del Inicio de Jefatura (`InicioAdmin.tsx:459`).
- **Qué pasa:** una es el total menos la otra, y «376» en verde no pide ninguna acción.
- **Por qué importa:** dos métricas para un solo dato ocupan el lugar de una que pida acción, y «376» en verde no le dice a Jefatura nada que hacer.
- **Solución:** una sola métrica, **«PCs fuera de servicio: 0 de 376»**, que al ser mayor que cero lista en qué laboratorios.
- **Listo cuando:** el Inicio muestra una sola métrica de PCs.

### J-22 · «Laboratorios activos 17/18» cuenta el Data center 🟡

> ✅ **Resuelto en `821a093`.** Se quitó la métrica.

- **Dónde:** `InicioAdmin.tsx:451`.
- **Qué pasa:** el «1» que falta es el Data center, que no es asignable; no es un problema.
- **Por qué importa:** una cifra incompleta parece un problema; Jefatura aprende a ignorarla, y dejará de verla cuando falte un laboratorio de verdad.
- **Solución:** quitar la métrica, o contar solo laboratorios asignables («17 laboratorios»).
- **Listo cuando:** la cifra no sugiere un problema que no existe.
- **Relacionado:** C-07.

### J-23 · Lo más urgente no es una métrica 🟠

> ✅ **Resuelto en `7749cf8`.**

- **Dónde:** Inicio de Jefatura.
- **Qué pasa:** las secciones que esperan software están en una tarjeta más abajo, no entre las métricas.
- **Por qué importa:** Jefatura mira las cifras primero; si lo urgente no está ahí, se atiende tarde.
- **Solución:** métricas propuestas, todas pulsables: **Secciones sin software** (a Pendientes), **Incidencias pendientes** (con cuántas son urgentes), **Alertas por cambios** y **PCs fuera de servicio**.
- **Listo cuando:** las cuatro métricas del Inicio son pendientes de Jefatura.
- **Relacionado:** J-06, J-21, J-22.

### J-24 · La lista de accesos repite el menú 🟡

> ✅ **Resuelto en `7749cf8`.**

- **Dónde:** Inicio de Jefatura.
- **Qué pasa:** «Ver todos mis laboratorios», «Alertas de mis laboratorios», «Reportar cambio de laboratorio», «Catálogo de software» y «Cambiar mi clave» repiten el menú. El catálogo y el cambio de clave solo se alcanzan desde ahí.
- **Por qué importa:** dos caminos al mismo lugar suman ruido, y dos destinos (el catálogo y el cambio de clave) quedan escondidos fuera del menú.
- **Solución:** quitar la lista. El catálogo pasa al menú como «Software» (J-26) y el cambio de clave, al menú de la cuenta.
- **Listo cuando:** todo destino de Jefatura está en el menú y el Inicio no tiene accesos.
- **Relacionado:** J-26, J-33, L-01.

### J-25 · El mapa del Inicio pinta todas las aulas y no dice la hora 🟡

> ✅ **Resuelto en `7749cf8`.**

- **Dónde:** «Tus laboratorios en el mapa de ocupación» (`InicioAdmin.tsx:556`).
- **Qué pasa:** pinta todas las aulas del edificio en verde «Disponible», aunque el foco de Jefatura son los laboratorios (2 en el piso 1). No dice a qué hora corresponde la ocupación.
- **Por qué importa:** Jefatura no sabe qué está mirando: si un laboratorio está libre ahora o lo estaba cuando cargó la página.
- **Solución:**
  - Resaltar los laboratorios y dejar las aulas en gris neutro.
  - Poner la hora («Ocupación ahora, 10:24»).
  - Al pulsar un laboratorio, abrir su detalle.
  - Otra opción: llevar el mapa a Laboratorios como vista alternativa (Lista · Mapa) y dejar el Inicio para lo pendiente.
- **Listo cuando:** el mapa dice la hora y distingue los laboratorios.

---

## 7. Software: catálogo y solicitudes

### J-19 · Jefatura no se entera del software que se aprueba 🟠

> ✅ **Resuelto en `f4054dc` y `427fac9`.**

- **Dónde:** solicitudes de software (`/admin/solicitudes-software`, `solicitudSoftware.service.ts`).
- **Qué pasa:** solo las ve Coordinación. Al aprobarlas, el backend agrega el programa al catálogo y como requisito de la sección, pero no lo instala ni avisa a Jefatura (lo dice el comentario de `aprobarSolicitud`). Jefatura se entera cuando la sección queda en revisión.
- **Por qué importa:** la sección pierde el aula por un trámite que se pudo prevenir.
- **Solución:**
  - Al aprobar, crear una tarea **«Por instalar»** en los Pendientes de Jefatura, con el programa, la sección y los laboratorios candidatos (la tarjeta de J-01).
  - La tarea se cierra sola cuando un laboratorio adecuado tiene el programa.
- **Listo cuando:** aprobar un software para una sección crea una tarea visible para Jefatura.
- **Relacionado:** F-08, J-01.

### J-26 · El catálogo de software no está en el menú de Jefatura 🟡

> ✅ **Resuelto en `1dc406b`.**

- **Dónde:** `pages/admin/SoftwareAdminPage.tsx`.
- **Qué pasa:** se llega desde un acceso del Inicio, y la pantalla ofrece «← Volver al inicio».
- **Por qué importa:** Jefatura consulta el catálogo cada vez que instala; llegar por el Inicio es un paso de más, y «Volver al inicio» deja la pantalla fuera de la navegación.
- **Solución:** entrada **«Software»** en el menú. En la columna «En uso», «18 laboratorios · 1 sección» se puede pulsar y muestra cuáles (C-03).
- **Listo cuando:** el catálogo está en el menú de Jefatura.
- **Relacionado:** J-24, J-27, C-03.

### J-27 · Jefatura no puede agregar programas al catálogo 🟡

> ✅ **Resuelto en `1dc406b`.**

- **Dónde:** Software.
- **Qué pasa:** Jefatura instala y sabe qué versión hay, pero no puede agregar un programa; para ella el catálogo es de solo consulta.
- **Por qué importa:** quien sabe qué versión se instaló no puede registrarla; Coordinación la registra de oídas, y el catálogo deja de coincidir con lo instalado.
- **Decisión de producto (27 nov.):** **el catálogo es de Jefatura.**
- **Solución:** Jefatura agrega y edita programas («+ Agregar programa», con nombre, versión y categoría) y la pantalla pasa a su menú. Coordinación lo consulta. Las rutas de escritura del catálogo cambian su permiso a Jefatura.
- **Listo cuando:** Jefatura crea y edita programas, y Coordinación solo los ve.

---

## 8. Layout y consistencia visual

Medido en el deploy con una pantalla de 2560 px de ancho.

### J-28 · El contenido ocupa menos de la mitad de la pantalla 🟠

> ✅ **Resuelto en `e6769d7`.**

- **Dónde:** todas las pantallas de Jefatura; en Laboratorios es más grave.
- **Qué pasa:** el contenido ocupa 1216 px de 2560 (47 %). En Laboratorios, eso deja 3 columnas de tarjetas de 397 × 278 px: los 18 laboratorios ocupan 6 filas y obligan a desplazarse unos 1 700 px, mientras sobran 670 px vacíos a cada lado.
- **Por qué importa:** Jefatura no puede ver todos sus laboratorios a la vez, que es justo lo que necesita para comparar.
- **Solución:** el ancho fluido y la barra lateral de L-01 y L-02. En Laboratorios, las tarjetas pasan a 5 o 6 columnas, y se ofrece una vista de tabla compacta que ordena por pabellón, piso, estado, PCs fuera de servicio o software.
- **Listo cuando:** en 2560 px los 18 laboratorios caben en 3 o 4 filas.
- **Relacionado:** L-01, L-02.

### J-29 · La barra superior tiene entradas sueltas y repite el rol 🟡

> ✅ **Resuelto en `e6769d7`.**

- **Dónde:** cabecera del panel para Jefatura.
- **Qué pasa:** 5 entradas sueltas, y el rol se repite: la píldora «Jefatura de Laboratorios» de la cabecera y, otra vez, el subtítulo del H1 en Inicio e Incidencias.
- **Por qué importa:** las entradas sin grupo no dicen qué se hace en cada una, y repetir el rol ocupa el lugar donde debería ir una explicación.
- **Solución:** barra lateral con grupos (§9) y subtítulos que describan la pantalla, no el rol.
- **Listo cuando:** el rol aparece una sola vez, al pie de la barra lateral.

### J-30 · Los títulos no se distinguen y el plano no usa la fuente del producto 🟡

> ✅ **Resuelto en `821a093`.** Aplicado al panel; los portales quedan para la Etapa 4.

- **Dónde:** H1 y H2 de las pantallas de Jefatura y el SVG del mapa.
- **Qué pasa:** el H1 va en Playfair de 30 px y los H2 en Inter de 16 px y peso 700, el mismo tamaño que los títulos de tarjeta. Los textos del plano caen en la `sans-serif` genérica del navegador, porque el SVG no hereda Inter.
- **Por qué importa:** si un H2 y un título de tarjeta se ven iguales, no se distingue dónde empieza una sección; y el plano parece de otra aplicación.
- **Solución:** la escala única de T-06 (solo Inter; H1 24/32, H2 18/26, H3 15/22) y `font-family: inherit` en el texto del SVG del mapa.
- **Listo cuando:** H1, H2 y títulos de tarjeta tienen tamaños distintos, y el plano usa Inter.
- **Relacionado:** T-06.

### J-31 · «Actualizar datos» es el botón más grande de la pantalla 🟡

> ✅ **Resuelto en `c3f2510`.**

- **Dónde:** Alertas, Incidencias y Laboratorios.
- **Qué pasa:** un botón de 166 × 48 px en el lugar de la acción principal, más grande que cualquier acción real.
- **Por qué importa:** el botón más grande es el que menos se necesita; desplaza la vista de lo que sí hay que hacer.
- **Solución:** la regla de T-07: botón de ícono ⟳ con «Actualizado hace 2 min».
- **Listo cuando:** las tres pantallas usan el botón de ícono.
- **Relacionado:** T-07.

### J-32 · Cada bandeja filtra distinto 🟡

> ✅ **Resuelto en `f1110e7`.**

- **Dónde:** Alertas, Incidencias y Laboratorios.
- **Qué pasa:** en Alertas, 4 pestañas de 145 px; en Incidencias, 3 pestañas de 117 px más un desplegable de prioridad de 320 × 48 px; en Laboratorios, 3 controles de 48 px en una grilla a todo el ancho.
- **Por qué importa:** cada bandeja se usa distinto y los controles más grandes no son los más usados.
- **Solución:** la plantilla única de bandeja (D-02): pestañas para el estado y una fila de filtros de 40 px de alto, alineada a la izquierda y del ancho de su contenido.
- **Listo cuando:** las tres pantallas filtran con los mismos controles.
- **Relacionado:** D-02, J-09, T-10, T-11.

### J-33 · Las métricas se abren con un enlace pequeño y los accesos repiten el menú 🟡

> ✅ **Resuelto en `f1110e7` y `6508ce1`.** Lo reemplaza el rediseño del panel.

- **Dónde:** Inicio de Jefatura.
- **Qué pasa:** las métricas se abren con un enlace de texto de 16 px («Ver alertas →»), no con toda la tarjeta; debajo, 5 accesos de 497 × 66 px repiten el menú (J-24).
- **Por qué importa:** el objetivo de clic es pequeño en una tarjeta grande, y los accesos repetidos empujan hacia abajo lo pendiente.
- **Solución:** toda la tarjeta de la métrica es el enlace; se quitan los accesos.
- **Listo cuando:** pulsar en cualquier parte de una métrica abre su pantalla.
- **Relacionado:** J-24.

### J-34 · «Guardar cambios» queda fuera de la pantalla 🟠

> ✅ **Resuelto en `c6fc59e`.** La barra cuenta los cambios; las secciones afectadas dependen de J-16. El aviso de salida no cubre los botones «atrás» y «adelante» del navegador.

- **Dónde:** `CambioLaboratorio.tsx:119` (lista con `max-h-80 overflow-auto`).
- **Qué pasa:** la lista de software es un recuadro de 320 px con su propio desplazamiento que muestra 11 de 47 programas. «Guardar cambios» empieza en y = 1018 con una ventana de 945 px de alto, así que, después de marcar, hay que bajar a buscarlo.
- **Por qué importa:** dos desplazamientos anidados, y el botón que confirma no está a la vista; es fácil salir sin guardar.
- **Solución:**
  - Sin recuadro con desplazamiento propio: la lista crece con la página, agrupada por categoría.
  - Una barra inferior fija con el estado («2 cambios sin guardar · 1 sección afectada») y los botones Cancelar y Guardar.
  - Aviso si se sale con cambios sin guardar.
- **Listo cuando:** el botón de guardar siempre está a la vista mientras hay cambios.
- **Relacionado:** J-16.

### J-35 · Un `?lab=` inválido en la URL se ignora sin avisar 🟡

> ✅ **Resuelto en `c6fc59e`.**

- **Dónde:** `CambioLaboratorio.tsx:281`.
- **Qué pasa:** si el laboratorio de la URL no existe, el formulario abre vacío sin decir por qué.
- **Por qué importa:** un enlace roto o viejo abre un formulario vacío y el usuario cree que el laboratorio desapareció.
- **Solución:** si el `?lab=` no existe, mostrar «No encontramos ese laboratorio; elige uno de la lista».
- **Listo cuando:** un enlace con un laboratorio inexistente lo dice.
- **Nota:** la barra de aforo ya tiene `role="meter"` con `aria-valuenow` y `aria-valuemax` en `develop` (`LaboratoriosAdminPage.tsx:90`); lo que se vio en el deploy era una versión anterior.

### J-36 · Jefatura no tiene el Historial en su menú 🟡

> ✅ **Resuelto en `b5308ec`.** El historial en el detalle del laboratorio depende de J-11.

- **Dónde:** menú de Jefatura (`pestanasDeRol` en `utils/admin.ts`) y la pantalla Historial (`/admin/auditoria`, `pages/admin/AuditoriaAdmin.tsx`).
- **Qué pasa:** el backend le permite leer el historial de asignaciones y el registro de actividad (`GET /admin/asignaciones/historial` y `GET /admin/auditoria`, «lectura para los dos roles del panel», `admin.routes.ts:144`), y la ruta del frontend acepta los dos roles. Pero el menú de Jefatura no tiene la entrada: solo llega quien escribe la URL.
- **Por qué importa:** cuando una sección pierde su laboratorio por un cambio de software, Jefatura no puede ver qué cambió ni cuándo. Es la pregunta que el detalle del laboratorio (§3.3) quiere responder.
- **Solución:**
  - Corto plazo: agregar «Historial» al menú de Jefatura, en el grupo de Laboratorios.
  - Con el detalle del laboratorio (J-11): un bloque «Historial» con los cambios de software y PCs y las secciones que ganaron o perdieron el laboratorio. Los cambios ya se guardan: la tabla `HistorialEspacio` (campo, valor anterior, valor nuevo, quién y cuándo) la escribe `laboratorio.service.ts`, pero ninguna pantalla la muestra. Falta `GET /admin/espacios/:id/historial`, que la combine con el historial de asignaciones de ese espacio.
- **Listo cuando:** Jefatura llega al Historial desde su menú, y el detalle de cada laboratorio muestra su propio historial.
- **Relacionado:** J-11, C-14, L-05.

La flecha de los desplegables pegada al borde también aparece en los filtros de Laboratorios e Incidencias; la corrección es global (T-12).

---

## 9. Navegación propuesta para Jefatura

Con la misma barra lateral guinda que Coordinación (L-01):

```
HOY
  Inicio
  Pendientes            3      ← secciones sin software, incidencias y alertas
LABORATORIOS
  Laboratorios                 ← lista o mapa; el detalle incluye editar software y PCs
  Software                     ← catálogo
  Historial                    ← asignaciones y cambios de los laboratorios (J-36)
─────────
  Cambiar mi clave
  Cerrar sesión
```

Pasan de cinco entradas sueltas a cinco agrupadas por tarea. Desaparece «Cambio de laboratorio» como pantalla independiente y aparece el Historial.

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

## 10. Hallazgos funcionales

Probados en la copia local, con alertas e incidencias reales creadas para la prueba.

### F-05 · Las alertas no se cierran solas cuando su causa desaparece 🟠

> ✅ **Resuelto en `de88c05`.** La nota de cierre automático va al Historial; no se cambió el esquema.

- **Dónde:** Alertas y el Inicio de Jefatura y de Coordinación; `deteccionAlertas.service.ts`.
- **Qué pasa (tres casos):**
  1. **Software:** Coordinación exige MATLAB en una sección de laboratorio asignada a Lab 01, lo que crea una alerta de software. Jefatura instala MATLAB en Lab 01. La alerta sigue **Pendiente** y sigue diciendo que falta MATLAB.
  2. **Capacidad:** Jefatura marca 10 PCs malogradas en Lab 01 y se crea una alerta de capacidad. Luego las deja en 0. La alerta sigue abierta.
  3. **Aforo:** Coordinación baja el aforo de Aula 201 a 5 y se crea una alerta. Lo sube a 40. La alerta sigue abierta. Si después se deshabilita y se vuelve a habilitar el aula, la alerta acumula «el espacio fue deshabilitado» aunque ya no lo esté.
- **Por qué importa:** las bandejas se llenan de alertas que ya no son ciertas, y el Inicio de Jefatura muestra como «Alerta más reciente» un problema que ya resolvió.
- **Lo que sí funciona:** la misma causa no crea alertas duplicadas, y «Reubicar» sobre una alerta vencida no movió secciones sin motivo.
- **Causa:** `deteccionAlertas` crea o actualiza alertas cuando un cambio afecta a una asignación, pero no vuelve a evaluar las abiertas cuando la causa desaparece.
- **Solución:**
  - **Reevaluar en cada cambio:** después de cada cambio de software, PCs, aforo o habilitación, `deteccionAlertas` vuelve a evaluar las alertas abiertas de ese espacio.
  - **Cierre automático:** si ya no hay asignaciones afectadas, la alerta se cierra con la nota «Resuelta automáticamente: se instaló MATLAB 2024a (Jefatura, 27/11 10:40)».
  - **Motivo al día:** el motivo se rehace con el estado actual; no se acumula.
- **Listo cuando:** en los tres casos, la alerta se cierra sola al deshacer la causa, y QA cubre cada uno.
- **Relacionado:** F-16.

### F-15 · La tarjeta de alerta de software arma mal la frase 🟡

> ✅ **Resuelto en `7080e02`.**

- **Dónde:** Alertas y el Inicio de Jefatura; `frontend/src/utils/textoMotor.ts:245`.
- **Qué pasa:** se lee «Falta instalar en Software incompatible en Aula 207 - Laboratorio 01: 202SW0104 sec. 1-LAB (Aula 207 - Laboratorio 01: MATLAB 2024a).». Se repitió el 28 nov.: «Falta instalar en Software incompatible en Aula 307…».
- **Por qué importa:** la tarjeta dice el espacio dos veces y el programa al final, entre paréntesis; no se entiende qué falta ni dónde instalarlo.
- **Causa:** el frontend recorta con una expresión regular el texto libre del motivo, y el formato del motivo cambió.
- **Solución:** el backend envía la alerta con datos estructurados (`{ seccion, espacio, faltantes: [{ nombre, version }] }`) y el frontend escribe «Falta MATLAB 2024a en Lab 01 · Nuevo para Cálculo I · Grupo 1 · Laboratorio».
- **Listo cuando:** ninguna tarjeta de alerta se arma recortando texto del motor.
- **Relacionado:** B-08.

### F-16 · Deshabilitar un espacio crea una alerta de «Capacidad insuficiente» 🟡

> ✅ **Resuelto en `7080e02`.** Las alertas anteriores conservan su tipo; la migración se aplica en el despliegue.

- **Dónde:** `espacioAdmin.service.ts:368`.
- **Qué pasa:** al deshabilitar Aula 201 aparece «Capacidad insuficiente en Aula 201: … (el espacio fue deshabilitado)», bajo el filtro *Capacidad*.
- **Por qué importa:** quien filtra por capacidad busca PCs o aforo, no un espacio cerrado; el problema real (12 secciones sin aula) queda escondido.
- **Solución:** un tipo de alerta propio, `ESPACIO_DESHABILITADO`, con su etiqueta y su texto: «Espacio deshabilitado: 12 secciones sin aula», y la acción «Reubicar».
- **Listo cuando:** deshabilitar un espacio crea una alerta de su propio tipo.
- **Relacionado:** F-05.
