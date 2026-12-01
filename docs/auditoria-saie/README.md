# Auditoría de SAIE — UI/UX y funcional, por rol

> **Fecha:** 2026-11-27 · **Código auditado:** rama `develop` en `62c42d3`, la misma del deploy. **Cada hallazgo trae su solución.** Una [segunda pasada](segunda-pasada.md) del 28 nov. sumó hallazgos, ya integrados en estos archivos.

La auditoría revisa los cuatro roles de SAIE con dos preguntas:
- **UI/UX:** ¿la pantalla sirve para terminar el trabajo?
- **Funcional:** ¿el sistema hace lo correcto cuando se usa de verdad?

Cada rol tiene un archivo con sus dos partes. Lo que vale para todos está en uno aparte.

| Archivo | Qué cubre | Hallazgos |
|---|---|---|
| [coordinacion.md](coordinacion.md) | Preparar el periodo, asignar aulas, resolver secciones en revisión, espacios y software, bandejas, cuentas, Inicio, datos académicos y PDF | A-01 a A-10, B-01 a B-08, C-01 a C-14, D-01 a D-06, E-01 a E-05, M-01, DA-01 a DA-05, P-01 · F-01, F-04, F-06 a F-10, F-21 · IM-01 a IM-07, IM-09, IM-10, UI-01, UI-03, AC-01, AC-02, AC-04, AC-08, AC-15, AC-16 |
| [jefatura.md](jefatura.md) | Desbloquear secciones que esperan software, mantener los laboratorios, incidencias, alertas, Inicio y navegación | J-01 a J-36 · F-05, F-15, F-16 · AC-03, AC-05 |
| [docente.md](docente.md) | Inicio, horario, espacios, incidencias, los tres tipos de solicitud y las propuestas nuevas | DO-01 a DO-12 · F-03, F-11 · UI-05, AC-11, AC-12, AC-14 |
| [estudiante.md](estudiante.md) | Inicio, horario, ruta, perfil y accesibilidad, Telegram y la consulta pública | ES-01 a ES-07 · F-20 · UI-02, UI-08, AC-07, AC-17 |
| [transversal.md](transversal.md) | Formatos, controles, navegación y tipografía comunes; fallos de la API y de los datos de prueba | T-01 a T-14, L-01 a L-05 · F-02, F-12 a F-14, F-17 a F-19 · UI-04, UI-06 |

Los IDs no cambian de un archivo a otro, así que un hallazgo se puede citar desde cualquier parte (por ejemplo, «F-02» o «J-16»).

## Formato de cada hallazgo

Todos los hallazgos, de UI/UX o funcionales, usan los mismos campos, para que cada uno se pueda convertir en un issue sin volver a investigarlo:

```
### ID · Qué está mal, en una frase 🟠

- **Dónde:** pantalla o endpoint, y el archivo del código.
- **Qué pasa:** lo que se ve o cómo reproducirlo, con datos concretos.
- **Por qué importa:** a quién afecta y qué error provoca.
- **Causa:** por qué pasa en el código (si se sabe).
- **Decisión de producto:** si la hubo, con su fecha.
- **Solución:** los cambios en el frontend, el backend y el modelo.
- **Listo cuando:** cómo se comprueba que quedó resuelto (criterios de aceptación; QA los usa para sus pruebas).
- **Relacionado:** otros hallazgos que se resuelven juntos o dependen de este.
```

Los campos que no aplican se omiten. Cuando una solución es grande (la tarjeta de decisión, el detalle del laboratorio, Datos académicos, DO-11 o DO-12), el hallazgo da lo esencial y remite a la sección donde está el diseño completo.

**Prefijos:** A a E, M, DA y P (Coordinación, por flujo), J (Jefatura), DO (Docente), ES (Estudiante), T y L (transversales de formato y de navegación) y F (funcionales, probados ejecutando la acción). La segunda pasada usa IM (importaciones), UI (revisión de pantallas) y AC (acciones por rol); sus repetidos se integraron en un hallazgo anterior ([equivalencias](segunda-pasada.md#hallazgos-integrados-en-uno-anterior)).

**Revisión contra el código (27 nov.):** al pasar los hallazgos a este formato se verificó cada uno contra `develop` (`62c42d3`). Tres afirmaciones tomadas del deploy ya no se cumplen en `develop` y se corrigieron en su hallazgo: los campos de los formularios del docente ya tienen nombre accesible (DO-04, DO-09), el explorador del docente ya muestra el aforo real (DO-07) y la barra de aforo de Laboratorios ya tiene `role="meter"` (J-35).

---

## Cómo se revisó

**Dos entornos:**
- **UI/UX de Coordinación y Jefatura:** en el deploy, con Claude in Chrome (capturas, texto y DOM en vivo) y leyendo el código.
- **Lo funcional y los portales de docente y estudiante:** en una **copia local aislada**, con PostgreSQL en Docker y los datos de `seed-plantilla.xlsx` (228 secciones, 54 espacios, 68 docentes). Ahí se ejecutó cada acción, por la API y en pantalla, y se revisó su efecto en la base, sin tocar Supabase.
- **Segunda pasada (28 nov.):** importaciones completas, pantallas en ancho de móvil y acciones de los cuatro roles, en la copia local ([registro](segunda-pasada.md)).

**Preguntas que se hicieron en cada flujo:**

| Pregunta | Ejemplo de lo encontrado |
|---|---|
| ¿El flujo se puede terminar o hay callejones sin salida? | «Pide a Jefatura que instale…», pero no hay cómo pedírselo desde el sistema (B-01) |
| ¿La pantalla da el dato que hace falta para decidir? | La tarjeta de una sección en revisión no dice qué laboratorios tienen el software (§3 de Coordinación) |
| ¿Las cifras cuadran entre pantallas? | Laboratorios muestra 14; Software, 18 (C-02) |
| ¿Lo que dice un enlace es lo que abre? | «Ver incidencias» abre «Acceso no autorizado» (F-02) |
| ¿Un mismo concepto se ve igual en todas partes? | Una sección se escribe de 4 formas; un aula, sin pabellón en unas pantallas y con él en otras (ES-01) |
| ¿Lo que se ve sigue siendo cierto después de un cambio? | Una alerta dice que falta MATLAB después de instalarlo (F-05) |
| ¿Cada acción respeta los permisos y los datos ajenos? | Un docente puede pedir software para la sección de otro (F-03) |
| ¿Se puede deshacer un error? | Activar un periodo vacío cierra el vigente para siempre (F-01) |

**Gravedad:**
- 🔴 **Crítica:** dato falso o engañoso que lleva a error, información que no llega a nadie, pérdida de datos o hueco de permisos o privacidad.
- 🟠 **Alta:** obliga a adivinar, a salir del sistema o a hacer trabajo de más.
- 🟡 **Media:** ruido, inconsistencia o un paso de más.
- ⚪ **Baja:** pulido.

---

## Resumen ejecutivo

### Lo crítico

| ID | Rol | Problema | Solución |
|---|---|---|---|
| AC-01 | Coordinación | Aprobar «Dictar en laboratorio» puede dejar al grupo sin ningún aula | Simular antes de confirmar y no aprobar si no hay lugar |
| AC-02 | Coordinación | Las aulas con el mismo nombre abren y editan la del otro pabellón | Identificar el espacio por su `id` |
| UI-01 | Coordinación | El Inicio dice que todas las secciones tienen aula sin haber asignado | Distinguir «sin asignar» de «todo asignado» |
| AC-03 | Jefatura | Una alerta de software se cierra aunque el programa siga faltando | Comprobar la causa antes de cerrar y reabrirla si persiste |
| UI-02 | Estudiante | La consulta pública rechaza los códigos de curso reales | Aceptar el formato real del código |
| F-01 | Coordinación | Activar un periodo vacío cierra el vigente para siempre | Comprobar que esté listo, y cerrar como acción aparte |
| F-04 | Coordinación | Los docentes y alumnos importados no pueden entrar: su clave es aleatoria y nadie la ve | Una regla de clave inicial y descarga de claves al importar |
| C-01 | Coordinación | El panel muestra solo 50 espacios: 4 laboratorios no se pueden ver ni editar | Pedir todos y paginar en pantalla |
| A-01 / F-10 | Coordinación | El Inicio olvida la última asignación, incluida la automática de cada noche | Leer la última corrida del historial |
| J-01 a J-03 | Jefatura | Desbloquear una sección obliga a adivinar el laboratorio y a esperar que Coordinación pulse «Reintentar» | Laboratorios candidatos, «Instalar aquí» y reasignación automática |
| J-16 | Jefatura | Quitar software no advierte que deja secciones sin él | «Lo piden N secciones» y vista previa del efecto |
| F-02 | Todos | Las incidencias de aulas teóricas no le llegan a nadie | Jefatura (soporte técnico) atiende todas las incidencias |
| F-21 | Coordinación | Volver a asignar no mejora una sección repartida en dos aulas, aunque ya quepa en una, y ningún botón lo fuerza a mitad del ciclo | Mejora automática cuando hay menos espacios, más «Buscar una mejor aula» con vista previa |
| F-03 | Docente | Un docente puede pedir software para la sección de otro | Validar que la sección sea suya |
| ES-01 | Estudiante | El Inicio dice «Aula 201» sin pabellón, y hay dos | El formato único de espacio |

### Lo que más se repite

- **Lo que se ve deja de ser cierto:**
  - alertas que no se cierran solas (F-05);
  - motivos de escalamiento equivocados (F-07);
  - cambios que no reasignan (F-06);
  - un Inicio que olvida (F-10).
- **Traspasos manuales entre roles:** Jefatura instala y Coordinación debe reintentar (J-03); Coordinación aprueba software y Jefatura no se entera (J-19, F-08).
- **Un mismo dato, varias formas:** aulas sin pabellón, secciones escritas de 4 formas, nombres en mayúsculas (T-01 a T-05 en [Transversal](transversal.md)).
- **Solicitudes repartidas:** cada rol tiene sus pedidos en varias pantallas con estilos distintos (D-02, J-06, DO-06).

### Decisiones que se proponen para todo SAIE

0. **Cada pantalla muestra todo lo necesario para actuar, bien mapeado.** Si un texto pide hacer algo, dice dónde y sobre qué: «Instala Wireshark en Lab 04 (Aula 303 · Nuevo, piso 3)», no «Pide a Jefatura que lo instale». Cada dato se muestra con lo que lo identifica (el aula con su pabellón, la sección con su curso y su grupo, el software con su versión), y cada referencia a otra cosa enlaza a ella. Nunca un código interno, un ID o un enum sin traducir. **Ejemplo:** una sección en revisión por software no puede decir solo «202SW0104 · 1-LAB · Software faltante». Tiene que decir qué laboratorios podrían recibirla, qué le falta a cada uno y cuál está libre a esa hora («Lab 04 (Aula 303 · Nuevo, piso 3): libre el sábado 10:00–12:00, le falta GNS3»), y una alerta tiene que decir en qué laboratorio ocurre. Es lo que piden §3 de Coordinación, J-01 y J-02. Esta regla se aplica a todos los hallazgos de textos, formatos y decisiones.
1. **Una sola tipografía:** Inter en todo el producto ([Transversal §2](transversal.md)).
2. **Un formato por concepto:** sección, espacio (siempre con pabellón), día y nombre, con formateadores únicos ([Transversal §1.1](transversal.md)).
3. **Barra lateral** en el panel y un menú de cuenta igual en todos los roles, con «Cambiar mi clave» (L-01, F-19).
4. **Ningún traspaso manual:** cuando un rol resuelve algo que destraba a otro, SAIE actúa y avisa.
5. **Lo que se muestra se recalcula:** alertas, motivos y métricas se rehacen con el estado actual.
6. **Ningún cambio grave sin vista previa ni vuelta atrás:** importar, quitar software, reubicar y cambiar de periodo muestran el efecto antes de confirmar.
7. **Una bandeja de solicitudes por rol,** con el mismo formato.

---

## Prototipos

Cada rol tiene un prototipo HTML que muestra sus hallazgos resueltos con la estética de SAIE: [Coordinación](prototipos/coordinacion.html), [Jefatura](prototipos/jefatura.html), [docente](prototipos/docente.html) y [estudiante](prototipos/estudiante.html). Se abren en el navegador sin servidor. En [prototipos/README.md](prototipos/README.md) están las reglas visuales que siguen y qué hallazgos muestra cada vista.

## Plan por etapas

Un solo plan para los cuatro roles. Cada etapa se puede entregar sola; dentro de cada una, los hallazgos van en el orden de la tabla.

| Etapa | Contenido | Hallazgos | Esfuerzo |
|---|---|---|---|
| **0 · Seguridad y datos** | Validar el periodo antes de activarlo; claves de los importados; volver a asignar sin conservar, con vista previa; sección propia en el pedido de software; Jefatura ve todas las incidencias; vincular Telegram sin enviar la clave; consulta pública con los 3 últimos dígitos del DNI; JSON inválido como 400; no aprobar cambios que dejen sin aula; abrir el espacio correcto; no cerrar alertas con la causa presente; validar códigos y correos | F-01, F-04, F-03, F-02, F-21, ES-05, F-20, F-13, AC-01, AC-02, AC-03, AC-08, IM-07 | Bajo a medio |
| **1 · Correcciones rápidas** | Pedir todos los espacios; aulas siempre con pabellón; flecha de los desplegables; días con formato; botones del mismo tamaño; textos de bandejas y de errores; métricas de PCs; barra fija de Guardar en Jefatura; Historial en el menú de Jefatura y enlazado desde la sección; estado «sin asignar» en el Inicio; consulta pública por curso; textos y cifras de la importación; formularios y vista móvil | C-01, C-02, ES-01, DO-02, T-03, A-08, T-02, B-07, J-04, J-07, J-09, J-10, J-14, J-21, J-22, J-30, J-34, J-35, J-36, C-14, F-14 a F-18, DO-01, DO-03, DO-10, T-12, UI-01 a UI-06, UI-08, IM-01 a IM-03, IM-05, IM-09, IM-10, AC-04, AC-11, AC-14, AC-16, AC-17 | Bajo |
| **2 · Que lo que se ve sea cierto** | Alertas que se cierran solas; reasignar al cambiar el tipo; mismo diagnóstico al reubicar y al reintentar; reubicar sin dejar secciones sin aula; última corrida en el Inicio; duplicados; plantilla del seed con software; registro fiel de las importaciones | F-05, F-06, F-07, F-09, F-10/A-01, F-11, F-12, IM-06 | Medio |
| **3 · Decidir sin salir de la pantalla** | Tarjeta de decisión de Coordinación; candidatos e «Instalar aquí» en Jefatura con reasignación automática; vista previa al cambiar software y PCs; aprobar software con su efecto y tarea para Jefatura; anunciar la asignación al importar; validar el cambio de laboratorio antes de guardar | §3 de Coordinación, M-01, B-03 a B-06, B-08, J-01 a J-03, J-05, J-16, J-17, J-19, F-08, IM-04, AC-05 | Medio |
| **4 · Sistema visual y navegación** | Inter y escala tipográfica; formateadores; reglas de controles; barra lateral y ancho fluido en el panel; menú de cuenta en todos los roles; portales con el mismo nombre y menú corto; disposición de Alta y Claves | T-01, T-04 a T-11, T-13, T-14, L-01 a L-05, J-28, J-29, J-31 a J-33, ES-03, F-19, AC-15 | Medio |
| **5 · Datos académicos** | Listas de secciones, docentes y alumnos; alta y edición individual; matricular y retirar; estado del periodo; importación que no borra, con vista previa y deshacer; matrículas desde Excel y «Pegar lista» | §8 de Coordinación, DA-01 a DA-03, DA-05, A-02 a A-05, E-01 a E-04 | Alto |
| **6 · Laboratorios y bandejas** | Detalle del laboratorio, con su historial; bandeja única de Pendientes en Jefatura y de Solicitudes en Coordinación; incidencias que actualizan el laboratorio; «Mis solicitudes» del docente; pedir instalación y asignar a mano; detalle de las incidencias del docente | J-06, J-08, J-11 a J-15, J-18, J-20, J-23 a J-27, D-02 a D-06, B-01, B-02, C-03 a C-13, DO-04, DO-06, DO-09, AC-12 | Alto |
| **7 · Portales** | Aviso de bloque de laboratorios; la ficha médica pasa a ser solo «Accesibilidad»; explorador de espacios con horario; detalles del horario; dictar en aula teórica; clases de un solo día; aviso de cambio de aula al alumno | ES-02, ES-04, ES-06, ES-07, DO-05, DO-07, DO-08, DO-11, DO-12, AC-07 | Medio a alto |
| **8 · Reporte del SUM y documento oficial** | Lector del PDF del SUM; `ciclo` y `creditos` en `Curso`; reporte de matriculados del SUM si existe; PDF institucional desde el backend | DA-04, P-01, §8.5 a §8.7 y §9 de Coordinación | Alto |

Las decisiones de producto ya están tomadas (ver la sección siguiente), salvo la fuente de las matrículas, que solo afecta a la etapa 8.

---

## Decisiones de producto

Tomadas por el Maintainer el 27 nov. 2026. Cada archivo de rol remite aquí.

| Hallazgo | Decisión | Qué cambia |
|---|---|---|
| F-20 · Consulta pública por alumno | **A · Segundo dato:** código + los 3 últimos dígitos del DNI, **si la importación del SUM trae el DNI**. Si no lo trae, **C · quitar la consulta por alumno** y dejar la consulta por curso | SAIE no necesita el DNI para nada más, así que no se agrega solo para esto. Se responde igual si el código no existe o el DNI no coincide, y un código se bloquea 15 minutos tras 5 intentos fallidos |
| ES-05 · Vincular Telegram | **Código de un solo uso** generado en la web | El bot nunca pide la clave |
| ES-06 · Ficha médica | Su único propósito era saber si el alumno necesita aulas en el piso 1 | Se reemplaza por el bloque **«Accesibilidad»** del perfil (ES-07): «¿Necesitas que tus clases sean en el piso 1?», permanente o hasta una fecha, con un comentario opcional y sin pedir diagnóstico. Va a la bandeja de Coordinación, que la aprueba y reasigna. Docentes igual. Se dejan de pedir y se borran tipo de sangre, alergias, condición especial y contacto de emergencia |
| F-04 · Clave inicial | **Clave aleatoria siempre**, sin correo, repartida con un archivo de credenciales | **Producción:** al importar, Coordinación descarga una vez las credenciales (CSV y hoja por sección para imprimir) y el primer ingreso obliga a cambiar la clave. **Demo:** el seed usa el mismo mecanismo y escribe las credenciales en `backend/credenciales-demo.csv`, ignorado por git; el mensaje del seed dice dónde están. Así la demo prueba el mismo flujo que producción y no hay claves en el repositorio |
| F-02 · Incidencias de aulas teóricas | **Jefatura atiende todas**: en SAIE, Jefatura es soporte técnico, hay una sola y tiene alcance sobre todos los espacios | Jefatura ve y cierra incidencias de laboratorios y de aulas teóricas. Coordinación no las atiende; su Inicio deja de contarlas. El formulario del docente dice «Lo atenderá Soporte técnico (Jefatura)» |
| ES-02 · Bloques de laboratorios | **El alumno elige** dónde sentarse | La pantalla nombra todos los laboratorios del bloque con su aula y piso: «Tu sección usa 3 laboratorios contiguos: Lab 08 (Aula 307), Lab 04 (Aula 303) y Lab 06 (Aula 305), piso 3 del Nuevo Pabellón. Siéntate en cualquiera». La ruta llega al bloque, no recorre los tres |
| §8.6 · Fuente de las matrículas | **Pendiente:** no hay un ejemplo del documento del SUM | Se hacen B (Excel tal como llega) y C (pegar códigos), que no dependen de la fuente |
| B-02 · Asignar a mano | **A · Se permite**, con motivo | Queda marcada «manual» en el Historial y el motor la respeta |
| J-27 · Dueño del catálogo | **A · Jefatura** | Jefatura agrega y edita programas del catálogo |
| DO-07 · Pedir aula para recuperar clase | **Sí, dentro de DO-12**, como clase de un solo día de la misma sección | El explorador queda como consulta. El docente pide el aula en «Mis solicitudes»; no se crea una sección temporal ([Docente §8](docente.md)) |
| T-01 · Sección «202SW0104 · 1-LAB» | El código y «1-LAB» no dicen nada a quien lee | La sección se muestra por su curso y su grupo; el código queda como dato secundario |

---

## Lo que funciona bien

Se probó y se comportó como debe. Conviene que QA lo cubra para que no se rompa:

- **Asignación completa:** las 228 secciones en ~6 s, con el verificador conforme en sus 7 reglas (doble reserva, capacidad, tipo, contigüidad, software, motivo y una vigente por sección).
- **Validaciones:**
  - PCs malogradas (decimales, negativos, texto, más que el aforo);
  - formato del periodo y aforo 0 en un espacio habilitado;
  - fotos de incidencias (tipo real, 2 MB);
  - perfil del alumno (DNI, teléfono, fecha);
  - fechas pasadas en los pedidos de piso 1.
- **Permisos:**
  - Jefatura no reubica ni edita espacios ajenos;
  - el docente solo reporta en sus clases y pide «Dictar en laboratorio» solo para sus secciones de teoría;
  - el alumno solo ve la ruta de sus clases.
- **Sin duplicados donde ya se pensó:** alertas por la misma causa, «Dictar en laboratorio» pendiente y doble clic en «Enviar reporte».
- **Reasignaciones que funcionan:** editar el horario y aprobar el piso 1 (9 de 14 clases al piso 1 en ~2 s, con ruta por ascensor). Aprobar «Dictar en laboratorio» funciona cuando hay un laboratorio libre; si no lo hay, ver AC-01.
- **Reubicar con sensatez:** sobre una alerta vencida, conserva las aulas que siguen sirviendo, y pide confirmación.
- **Restablecer clave:** muestra la clave una sola vez, obliga a cambiarla en el primer ingreso y bloquea todo lo demás hasta entonces.
- **Importaciones:** un archivo con errores se rechaza completo y los errores se pueden descargar; la vista previa nombra las matrículas que se van a quitar; un CSV de Excel en Windows-1252 conserva tildes y eñes.
- **Confirmaciones:** aprobar, rechazar, reubicar, activar un periodo y restablecer una clave piden confirmación y explican el efecto general.
- **Avisos entre roles:** el motivo de un rechazo y la respuesta a una incidencia llegan al docente, que además recibe «Cambio de aula» con el antes y el ahora.
- **Otros:** el detalle de una sección se cierra con Esc y devuelve el foco; salir de «Cambio de laboratorio» sin guardar pide confirmación; la alerta de capacidad calcula bien un bloque; *Periodos* rechaza una fecha de fin anterior a la de inicio; a 390 px, con texto normal, no hubo desplazamiento horizontal en las pantallas medidas.

## Lo que falta probar

- **Acciones:** guardar la creación, edición y baja de un espacio; editar una sección; «Reintentar» y «Asignar aulas del periodo» desde la pantalla; alta de alumnos; rechazo de un pedido de software y edición del catálogo.
- **Importaciones grandes** y su avance en segundo plano.
- **Avisos por Telegram:** desactivados en el entorno local.
- **Teclado**, **lector de pantalla** y un **teléfono real** (la vista móvil se revisó en marcos de 390 y 360 px).
- **Sesión vencida**, dos usuarios a la vez y **carga** (esto último lo cubre la suite k6 de QA).
