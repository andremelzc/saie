# Auditoría de SAIE — UI/UX y funcional, por rol

> **Fecha:** 2026-11-27 · **Código auditado:** rama `develop` en `62c42d3`, la misma del deploy. **Cada hallazgo trae su solución.**

La auditoría revisa los cuatro roles de SAIE con dos preguntas:
- **UI/UX:** ¿la pantalla sirve para terminar el trabajo?
- **Funcional:** ¿el sistema hace lo correcto cuando se usa de verdad?

Cada rol tiene un archivo con sus dos partes. Lo que vale para todos está en uno aparte.

| Archivo | Qué cubre | Hallazgos |
|---|---|---|
| [coordinacion.md](coordinacion.md) | Preparar el periodo, asignar aulas, resolver secciones en revisión, espacios y software, bandejas, cuentas, Inicio, datos académicos y PDF | A, B, C, D, E (UI/UX) · F-01, F-04, F-06 a F-10 (funcionales) |
| [jefatura.md](jefatura.md) | Desbloquear secciones que esperan software, mantener los laboratorios, incidencias, alertas, Inicio y navegación | J-01 a J-35 · F-05, F-15, F-16 |
| [docente.md](docente.md) | Inicio, horario, espacios, incidencias y los tres tipos de solicitud | DO-01 a DO-10 · F-03, F-11 |
| [estudiante.md](estudiante.md) | Inicio, horario, ruta, perfil y accesibilidad, Telegram y la consulta pública | ES-01 a ES-07 · F-20 |
| [transversal.md](transversal.md) | Formatos, controles, navegación y tipografía comunes; fallos de la API y de los datos de prueba | §1, §2, L-01 a L-05 · F-02, F-12 a F-14, F-17 a F-19 |

Los IDs no cambian de un archivo a otro, así que un hallazgo se puede citar desde cualquier parte (por ejemplo, «F-02» o «J-16»).

---

## Cómo se revisó

**Dos entornos:**
- **UI/UX de Coordinación y Jefatura:** en el deploy, con Claude in Chrome (capturas, texto y DOM en vivo) y leyendo el código.
- **Lo funcional y los portales de docente y estudiante:** en una **copia local aislada**, con PostgreSQL en Docker y los datos de `seed-plantilla.xlsx` (228 secciones, 54 espacios, 68 docentes). Ahí se ejecutó cada acción, por la API y en pantalla, y se revisó su efecto en la base, sin tocar Supabase.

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
| F-01 | Coordinación | Activar un periodo vacío cierra el vigente para siempre | Comprobar que esté listo, y cerrar como acción aparte |
| F-04 | Coordinación | Los docentes y alumnos importados no pueden entrar: su clave es aleatoria y nadie la ve | Una regla de clave inicial y descarga de claves al importar |
| C-01 | Coordinación | El panel muestra solo 50 espacios: 4 laboratorios no se pueden ver ni editar | Pedir todos y paginar en pantalla |
| A-01 / F-10 | Coordinación | El Inicio olvida la última asignación, incluida la automática de cada noche | Leer la última corrida del historial |
| J-01 a J-03 | Jefatura | Desbloquear una sección obliga a adivinar el laboratorio y a esperar que Coordinación pulse «Reintentar» | Laboratorios candidatos, «Instalar aquí» y reasignación automática |
| J-16 | Jefatura | Quitar software no advierte que deja secciones sin él | «Lo piden N secciones» y vista previa del efecto |
| F-02 | Todos | Las incidencias de aulas teóricas no le llegan a nadie | Coordinación las atiende |
| F-03 | Docente | Un docente puede pedir software para la sección de otro | Validar que la sección sea suya |
| ES-01 | Estudiante | El Inicio dice «Aula 201» sin pabellón, y hay dos | El formato único de espacio |

### Lo que más se repite

- **Lo que se ve deja de ser cierto:**
  - alertas que no se cierran solas (F-05);
  - motivos de escalamiento equivocados (F-07);
  - cambios que no reasignan (F-06);
  - un Inicio que olvida (F-10).
- **Traspasos manuales entre roles:** Jefatura instala y Coordinación debe reintentar (J-03); Coordinación aprueba software y Jefatura no se entera (J-19, F-08).
- **Un mismo dato, varias formas:** aulas sin pabellón, secciones escritas de 4 formas, nombres en mayúsculas (§1.1 de [Transversal](transversal.md)).
- **Solicitudes repartidas:** cada rol tiene sus pedidos en varias pantallas con estilos distintos (D-02, J-06, DO-06).

### Decisiones que se proponen para todo SAIE

1. **Una sola tipografía:** Inter en todo el producto ([Transversal §2](transversal.md)).
2. **Un formato por concepto:** sección, espacio (siempre con pabellón), día y nombre, con formateadores únicos ([Transversal §1.1](transversal.md)).
3. **Barra lateral** en el panel y un menú de cuenta igual en todos los roles, con «Cambiar mi clave» (L-01, F-19).
4. **Ningún traspaso manual:** cuando un rol resuelve algo que destraba a otro, SAIE actúa y avisa.
5. **Lo que se muestra se recalcula:** alertas, motivos y métricas se rehacen con el estado actual.
6. **Ningún cambio grave sin vista previa ni vuelta atrás:** importar, quitar software, reubicar y cambiar de periodo muestran el efecto antes de confirmar.
7. **Una bandeja de solicitudes por rol,** con el mismo formato.

---

## Plan por etapas

Un solo plan para los cuatro roles. Cada etapa se puede entregar sola; dentro de cada una, los hallazgos van en el orden de la tabla.

| Etapa | Contenido | Hallazgos | Esfuerzo |
|---|---|---|---|
| **0 · Seguridad y datos** | Validar el periodo antes de activarlo; claves de los importados; sección propia en el pedido de software; dueño de las incidencias de aulas; vincular Telegram sin enviar la clave; decidir la consulta pública por alumno; JSON inválido como 400 | F-01, F-04, F-03, F-02, ES-05, F-20, F-13 | Bajo a medio |
| **1 · Correcciones rápidas** | Pedir todos los espacios; aulas siempre con pabellón; flecha de los desplegables; días con formato; botones del mismo tamaño; textos de bandejas y de errores; métricas de PCs; barra fija de Guardar en Jefatura | C-01, C-02, ES-01, DO-02, A-08, B-07, J-04, J-07, J-09, J-10, J-14, J-21, J-22, J-30, J-34, J-35, F-14 a F-18, DO-01, DO-03, DO-10, flecha (§1.2 de Transversal) | Bajo |
| **2 · Que lo que se ve sea cierto** | Alertas que se cierran solas; reasignar al cambiar el tipo; mismo diagnóstico al reubicar y al reintentar; reubicar sin dejar secciones sin aula; última corrida en el Inicio; duplicados; plantilla del seed con software | F-05, F-06, F-07, F-09, F-10/A-01, F-11, F-12 | Medio |
| **3 · Decidir sin salir de la pantalla** | Tarjeta de decisión de Coordinación; candidatos e «Instalar aquí» en Jefatura con reasignación automática; vista previa al cambiar software y PCs; aprobar software con su efecto y tarea para Jefatura | §3 y §7 de Coordinación, B-03 a B-06, B-08, J-01 a J-03, J-05, J-16, J-17, J-19, F-08 | Medio |
| **4 · Sistema visual y navegación** | Inter y escala tipográfica; formateadores; reglas de controles; barra lateral y ancho fluido en el panel; menú de cuenta en todos los roles; portales con el mismo nombre y menú corto | Transversal §1 y §2, L-01 a L-05, J-28, J-29, J-31 a J-33, ES-03, F-19 | Medio |
| **5 · Datos académicos** | Listas de secciones, docentes y alumnos; alta y edición individual; matricular y retirar; estado del periodo; importación que no borra, con vista previa y deshacer; matrículas desde Excel y «Pegar lista» | §8 de Coordinación, A-02 a A-05, E-01 a E-04 | Alto |
| **6 · Laboratorios y bandejas** | Detalle del laboratorio; bandeja única de Pendientes en Jefatura y de Solicitudes en Coordinación; incidencias que actualizan el laboratorio; «Mis solicitudes» del docente; pedir instalación y asignar a mano | J-06, J-08, J-11 a J-15, J-18, J-20, J-23 a J-27, D-02 a D-06, B-01, B-02, C-03 a C-13, DO-04, DO-06, DO-09 | Alto |
| **7 · Portales** | Reparto de alumnos en bloques de laboratorios; ficha médica con dueño definido; bloque de accesibilidad del alumno; explorador de espacios con horario; detalles del horario | ES-02, ES-04, ES-06, ES-07, DO-05, DO-07, DO-08 | Medio |
| **8 · Reporte del SUM y documento oficial** | Lector del PDF del SUM; `ciclo` y `creditos` en `Curso`; reporte de matriculados del SUM si existe; PDF institucional desde el backend | §8.5 a §8.7 y §9 de Coordinación | Alto |

Las etapas 0 y 1 no dependen de ninguna decisión de producto, salvo F-20 y ES-06. Las demás conviene revisarlas con el equipo antes de empezar.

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
- **Reasignaciones que funcionan:** editar el horario, aprobar «Dictar en laboratorio» y aprobar el piso 1 (9 de 14 clases al piso 1 en ~2 s, con ruta por ascensor).
- **Reubicar con sensatez:** sobre una alerta vencida, conserva las aulas que siguen sirviendo, y pide confirmación.
- **Restablecer clave:** obliga a cambiarla en el primer ingreso y bloquea todo lo demás hasta entonces.

## Lo que falta probar

- **Importaciones completas:** solo se revisó la vista previa. Falta guardar, el trabajo en segundo plano y la asignación encadenada.
- **Avisos por Telegram:** desactivados en el entorno local.
- **Vista móvil** de los cuatro roles, **teclado** y **lector de pantalla** (aquí solo se anotaron los casos vistos de pasada).
- **Carga:** varios usuarios a la vez (lo cubre la suite k6 de QA).
