# Modelo de Reglas y Definición de Alcance - SAIE

> **Sistema de Asignación Inteligente de Espacios (SAIE)**  
> Universidad Nacional Mayor de San Marcos — Facultad de Ingeniería de Sistemas e Informática  
> Escuela Académica Profesional de Ingeniería de Software — Grupo 6 (2026)  
> **Issue de referencia:** #190 (6.2) · **Versión:** 1.0.0 · **Fecha:** 2026-09-23  
> **Línea base:** Funcional (ver [Plan de Línea Base](04_plan_linea_base.md))

---

## 1. Propósito

Este documento deja por escrito dos cosas que no deben depender de la memoria de nadie:

1. **El modelo de reglas** que aplica el motor de asignación: qué reglas existen, cuáles son obligatorias y cuáles son preferencias, y en qué orden se evalúan.
2. **El alcance del MVP**: qué entra, qué queda fuera y por qué.

Una vez congelado en la línea base funcional, cualquier cambio sigue el procedimiento de [`04_plan_linea_base.md`](04_plan_linea_base.md#5-procedimiento-de-control-de-cambios).

---

## 2. Modelo de Reglas del Motor

### 2.1. Tipos de regla

* **Regla dura (D):** restricción obligatoria. Un candidato que la incumple se descarta. Si ningún candidato cumple todas las reglas duras, la sección se escala.
* **Regla blanda (B):** preferencia. Solo ordena candidatos que ya cumplen todas las reglas duras. Nunca justifica violar una regla dura.

### 2.2. Catálogo de reglas

| ID | Tipo | Regla | Definición operativa | RF |
| :--- | :---: | :--- | :--- | :--- |
| **R-01** | D | Tipo homogéneo | Todos los espacios de una asignación tienen `Espacio.tipo == Sección.tipo_espacio_requerido`. | RF-05 |
| **R-02** | D | Disponibilidad horaria | Ningún espacio candidato tiene otra asignación `VIGENTE` cuyo horario se solape con **alguno** de los bloques de `Horario` de la sección (mismo día y rangos `[hora_inicio, hora_fin)` que se intersectan). Bloques consecutivos (uno termina 12:00 y otro empieza 12:00) no se solapan. | RF-12 |
| **R-03** | D | Capacidad real | `capacidad_real(aula) = aforo_nominal`; `capacidad_real(lab) = aforo_nominal − pcs_malogradas`. La suma de capacidades reales del bloque debe ser ≥ número de matriculados. | RF-07 |
| **R-04** | D | Fraccionamiento mínimo | Si ningún espacio individual cubre la demanda, se busca el bloque de **menor cantidad de espacios** que la cubra. Para laboratorios de 20 PCs sin fallas esto equivale a ⌈N/20⌉ salas; con PCs malogradas puede requerir más. | RF-09 |
| **R-05** | D | Contigüidad estricta | Todo bloque de 2 o más espacios forma un camino conexo en el grafo `EspacioContiguo` ("puerta con puerta"). Solo hay contigüidad entre espacios del mismo tipo. | RF-09 |
| **R-06** | D | Compatibilidad de software | Solo para laboratorios: `stack_software_requerido ⊆ software_instalado` en **cada** sala del bloque. | RF-08 |
| **R-07** | B | Accesibilidad | Solo aplica si al menos una matrícula de la sección tiene `movilidad_reducida = true`. Es la preferencia de **mayor peso**: se elige primero un bloque en `piso = 1`; si no existe ninguno válido, se elige el bloque con **menor distancia al ascensor** (`Espacio.distancia_ascensor`). Nunca provoca escalamiento por sí sola. | RF-10 |
| **R-08** | B | Cercanía entre paralelas | Entre candidatos válidos, se prefiere el que está más cerca de secciones paralelas (mismo `curso_id` y `periodo`) ya asignadas: mismo piso > piso adyacente > otro piso. Sin paralelas asignadas, la regla es neutra. | RF-11 |
| **R-09** | B | Menor desperdicio | Ante empate en R-08, se prefiere el candidato con menor sobrante `Σ capacidad_real − matriculados`, para no ocupar un aula grande con un grupo pequeño. | RF-05 |
| **R-10** | D | Escalamiento explicable | Si ningún candidato cumple las reglas duras, la asignación queda `ESCALADA` y `motivo_escalamiento` indica la regla que eliminó a los últimos candidatos (ej. "R-06: ninguna sala con MATLAB"). | RF-13 |
| **R-11** | D | Una asignación activa | Una sección tiene como máximo una asignación `VIGENTE` o `ESCALADA`; la anterior pasa a `HISTORICA` al reasignar. | RF-05 |

### 2.3. Orden de evaluación (asignación individual)

Así se ubica una sección sola entre los espacios que están libres (por ejemplo, al reintentar o al darla de alta). Si de esta forma no entra, el sistema usa el motor global (2.4) para buscar un reparto del periodo en el que sí entre.

```
Sección
  │
  ├─ 1. Filtro de pool .............. R-01 tipo homogéneo
  ├─ 2. Filtro de disponibilidad .... R-02 sin solapamiento
  ├─ 3. Filtro de software .......... R-06 (solo laboratorios)
  │
  ├─ 4. ¿Algún espacio individual cumple R-03?
  │       ├─ Sí → candidatos individuales
  │       └─ No → búsqueda de bloque con R-04 + R-05 + R-03
  │
  ├─ 5. ¿Hay candidatos?
  │       ├─ No → R-10: ESCALADA con motivo
  │       └─ Sí → ordenar por R-07 (si hay movilidad reducida: Piso 1 primero,
  │               luego menor distancia al ascensor), luego R-08, luego R-09,
  │               luego identificador (desempate determinista)
  │
  └─ 6. Persistir primer candidato como VIGENTE (R-11) + registro de auditoría
        (si R-07 no logró Piso 1, el registro lo indica: "accesible vía ascensor")
```

Los filtros baratos (1–3) van primero para reducir el espacio de búsqueda antes de la búsqueda de bloques, que es la operación más costosa. El desempate final por identificador hace que el motor sea **determinista**: la misma entrada produce siempre la misma salida, lo que permite probarlo y cumplir RNF-06.

### 2.4. Asignación del periodo (motor global)

La corrida del periodo no ubica las secciones una por una: busca el **mejor reparto de todo el periodo a la vez** (D-07). Asignar en orden dejaba que el orden decidiera el resultado: una sección sin software podía quedarse con el único laboratorio que tenía el programa que otra necesitaba, y esa otra quedaba escalada aunque existiera un reparto en el que entraban las dos.

1. **Candidatos.** Para cada sección se calculan sus bloques posibles con las reglas duras R-01 a R-06, sin chocar con las asignaciones fijadas a mano. Cada sección conserva sus 15 mejores opciones, más la que ya tenía.
2. **Modelo.** Un solver de programación entera (HiGHS) elige un bloque por sección de modo que ningún espacio tenga dos secciones a la misma hora (R-02). Aulas y laboratorios se resuelven por separado porque no comparten espacios.
3. **Prioridades**, de mayor a menor (costo con pesos escalonados):
   1. Que quede asignada la mayor cantidad de secciones.
   2. R-07: movilidad reducida en Piso 1; fuera de él, lo más cerca del ascensor.
   3. R-04: menos espacios por sección.
   4. Mover lo menos posible a las secciones que ya tienen aula. En “Reorganizar con prioridad” mover cuesta poco, para que el periodo entero se ordene mejor.
   5. R-08: secciones del mismo curso en el mismo pabellón y piso.
   6. R-09: menos asientos sobrantes.
4. **Garantías.** El solver arranca desde el reparto del motor voraz (2.3 aplicado en orden) y solo lo mejora, con un límite de tiempo, en un hilo aparte para no bloquear el servidor. Si el solver falla, se usa el motor voraz. Se mantiene la verificación de doble reserva (Issue 2.20).
5. **Escalamiento (R-10).** Una sección queda escalada solo si no existe ningún reparto en el que entre. El motivo dice la causa real, por ejemplo: “Ni reacomodando el periodo hay lugar: el lunes de 08:00 a 10:00 los 2 laboratorios con [MATLAB] los usan otras secciones que tampoco tienen otro lugar”.

Una sección cuyos datos no cambiaron se mueve solo si lo pide una prioridad mayor (por ejemplo, para que otra sección con software escaso o con movilidad reducida tenga lugar). En el Historial queda como “Reacomodada”, y sus alumnos reciben el aviso de cambio de aula. Una sección cuyos datos cambiaron (por ejemplo, al juntar sus horas de teoría y de laboratorio) se queda en sus espacios de antes si siguen libres en todas sus horas.

### 2.5. Asignación manual (secciones escaladas)

Coordinación Académica puede elegir espacios a mano para una sección escalada. El sistema valida **todas las reglas duras** antes de confirmar; si alguna falla, rechaza la asignación e indica cuál. Las reglas blandas no se validan en la asignación manual, pero si la sección tiene alumnos con movilidad reducida y el espacio elegido no está en Piso 1, el sistema muestra una advertencia antes de confirmar.

---

## 3. Alcance del MVP

### 3.1. Dentro del MVP

| Funcionalidad | RF | Justificación |
| :--- | :--- | :--- |
| Importación CSV de datos maestros y creación de cuentas | RF-01, RF-02 | Sin datos reales el motor no tiene sobre qué decidir. |
| Autenticación por rol | RF-03, RF-24 | Los datos de matrícula y salud exigen control de acceso. |
| Gestión de espacios y contigüidad | RF-04 | La contigüidad es la base del fraccionamiento de laboratorios. |
| Asignación de aulas teóricas | RF-05, RF-12 | Alcance comprometido en la propuesta. |
| Asignación modular de laboratorios contiguos con validación de software | RF-07, RF-08, RF-09 | Resuelve los dolores 01 y 02 de la propuesta. |
| Regla de accesibilidad por piso y cercanía al ascensor | RF-10 | Resuelve el dolor 03; métrica de éxito "0 incidentes". |
| Cercanía entre secciones paralelas | RF-11 | Resuelve parte del dolor 04; es una preferencia de bajo costo sobre el mismo motor. |
| Asignación batch y escalamiento | RF-06, RF-13, RF-14 | Sin batch el sistema no reemplaza el proceso manual; sin escalamiento, el motor fallaría en silencio. |
| Consulta web/móvil para estudiantes y portal docente | RF-15, RF-16, RF-17 | Resuelve la desinformación (dolor 04). |
| Actualización de PCs y software con historial y alertas | RF-19, RF-20, RF-21 | Sin esto la matriz de software y la capacidad real quedan obsoletas a la segunda semana. |
| Incidencias docentes | RF-18 | Canal formal para los problemas que hoy llegan por mensajes informales. |
| Mapa de ocupación y auditoría | RF-22, RF-23 | Panel de control administrativo comprometido en la propuesta. |
| Avisos de cambio de aula y resumen diario por Telegram, con vinculación voluntaria | RF-25, RF-26, RF-27 | La asignación puede cambiar tras una nueva corrida; avisar evita que el estudiante llegue a un aula equivocada (dolor 04). |

### 3.2. Fuera del MVP

| Exclusión | Justificación |
| :--- | :--- |
| **Inventario de componentes de hardware interno de cada PC** (RAM, CPU, discos) | Al motor solo le importa si la PC funciona (`pcs_malogradas`). Un inventario detallado es otro sistema, con otro dueño (soporte técnico). |
| **Reservas externas para eventos de terceros** | Introduce solicitantes externos, aprobaciones y cobros que no forman parte del proceso académico que queremos resolver. |
| **Generación de horarios** | El SAIE asigna *espacios* a horarios ya definidos. Construir el horario es un problema de optimización distinto y lo hace hoy la facultad. |
| **Integración en tiempo real con el sistema de matrícula** | Principio de diseño *"automatización de decisión, no de infraestructura"*: los datos entran por importación CSV disparada por Coordinación. Una integración en vivo depende de accesos institucionales que el equipo no controla. |
| **Reserva o cambio de aula por parte de estudiantes o docentes** | Los estudiantes y docentes consultan y reportan; solo Coordinación asigna. Permitir autoservicio rompería la validación centralizada de reglas. |
| **Navegación paso a paso (indoor)** | Se muestra el espacio en el plano SVG del piso. Un navegador guiado exige posicionamiento en interiores, fuera del alcance del curso. |
| **Aplicación móvil nativa** | Una web responsive cubre la consulta desde el móvil sin publicar en tiendas de aplicaciones. |
| **Notificaciones por correo, SMS o push móvil** | Cada canal agrega infraestructura (servidor de correo, proveedor de SMS, certificados push). Se incorpora únicamente Telegram (D-06), cuya API es gratuita. |
| **Varias facultades o sedes** | El MVP modela un solo edificio de 3 pisos con ascensor. El modelo de datos (`pabellón`) permite crecer después sin rediseño. |

---

## 4. Decisiones de Alcance Registradas

| ID | Decisión | Alternativa descartada | Motivo |
| :--- | :--- | :--- | :--- |
| **D-01** | La accesibilidad (R-07) es la preferencia de mayor peso: Piso 1 primero; si no hay, el siguiente mejor espacio más cercano al ascensor. La sección no se escala por accesibilidad. | Tratarla como regla dura y escalar la sección si no hay Piso 1. | El edificio tiene ascensor, así que un piso alto cercano a él sigue siendo accesible. Escalar dejaría al alumno sin aula publicada hasta una revisión manual, lo que genera más fricción que asignarle un espacio cercano al ascensor. |
| **D-02** | Una sección recibe el **mismo bloque** para todas sus sesiones semanales. | Asignar un espacio distinto por cada bloque de horario. | Simplifica la consulta del estudiante ("tu aula es la 201") y el modelo (`Asignación` por sección). |
| **D-03** | La contigüidad se modela como pares explícitos (`EspacioContiguo`), no por numeración. | Deducir contigüidad de números consecutivos (201–202). | La numeración no garantiza que haya puerta entre salas; los pares los define Coordinación con el plano. |
| **D-04** | La consulta por código de alumno o curso es pública, pero solo devuelve datos de ubicación y horario. | Exigir inicio de sesión para toda consulta. | Reduce fricción el primer día de clases (RNF-01) sin exponer datos personales ni de salud (RNF-09). |
| **D-05** | El motor es determinista (desempate por identificador). | Desempate aleatorio. | Permite pruebas parametrizadas reproducibles e idempotencia (RNF-06). |
| **D-07** | La corrida del periodo resuelve todas las secciones a la vez con programación entera (HiGHS), con el motor voraz como punto de partida y respaldo (2.4). Revierte la exclusión anterior de la optimización global. | Heurística voraz con orden de prioridad. | Con la heurística, el orden decidía el resultado: el software escaso, el Piso 1 y la cercanía entre paralelas quedaban a merced de quién se asignaba primero, y secciones con lugar posible quedaban escaladas. El periodo (unas 230 secciones y 50 espacios) se resuelve en segundos. El resultado sigue siendo determinista (D-05): la misma entrada arma el mismo modelo. |
| **D-06** | Los avisos al estudiante se envían solo por Telegram, con vinculación voluntaria mediante código y clave de SAIE. El sistema incorpora un bus de eventos interno y una tarea programada externa; no incorpora colas ni servicios de mensajería. | Correo electrónico (ya existe `correo` por alumno); SMS y WhatsApp (de pago). | La Bot API de Telegram es gratuita y el alumno participa una sola vez. El bus es del mismo proceso, proporcional al tamaño del sistema. |

---

## Control de Cambios

| Versión | Fecha | Autor | Descripción |
| :--- | :--- | :--- | :--- |
| 1.0.0 | 2026-09-23 | Grupo 6 | Versión inicial para la línea base funcional. R-07 definida como preferencia de mayor peso (Piso 1, luego cercanía al ascensor). |
| 1.1.0 | 2026-10-21 | Grupo 6 | Cambio de alcance aprobado por el CCC (Solicitud #247): el canal de avisos al estudiante se incorpora con Telegram (D-06) y se reformula la exclusión de notificaciones externas (RF-25 a RF-27, RNF-11). |
