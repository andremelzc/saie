# Prototipos de la auditoría

> Parte de la [auditoría de SAIE](../README.md). Son la referencia visual de las soluciones: muestran cómo se vería cada rol con los hallazgos resueltos, sin agregar funciones que la auditoría no propone.

## Cómo abrirlos

Cada prototipo es un solo archivo HTML, sin servidor ni dependencias, salvo la fuente Inter de Google Fonts. Se abre con doble clic o arrastrándolo al navegador. Los datos son de ejemplo («Docente F», «Alumno de ejemplo») y nada se guarda: los botones simulan el resultado.

| Prototipo | Rol | Hallazgos |
|---|---|---|
| [coordinacion.html](coordinacion.html) | Coordinación Académica | [coordinacion.md](../coordinacion.md) |
| [jefatura.html](jefatura.html) | Jefatura de Laboratorios | [jefatura.md](../jefatura.md) |
| [docente.html](docente.html) | Portal del docente | [docente.md](../docente.md) |
| [estudiante.html](estudiante.html) | Portal del estudiante | [estudiante.md](../estudiante.md) |

## Reglas visuales que siguen los cuatro

Usan la paleta y la tipografía de SAIE (guinda `#7b1113`, crema `#faf6ed`, Inter) en modo día. Al implementar una pantalla, estas reglas valen tanto como el prototipo:

- **Marcos neutros.** Toda tarjeta lleva el borde gris claro. El estado (aforo, falta software, urgente) lo dice solo la etiqueta de la esquina, nunca un borde ni una franja de color.
- **Un botón lleno por tarjeta, como mucho.** Si lo hay, los demás botones de esa barra van con borde neutro. Las acciones menores («Marcar como revisada») van como texto, a la izquierda.
- **Botones deshabilitados legibles.** Con borde y texto gris, nunca transparentes. La tarjeta dice por qué están deshabilitados (por ejemplo, «Reintentar», [B-03](../coordinacion.md)).
- **Títulos en frase normal.** Sin mayúsculas pequeñas, salvo los grupos del menú lateral.
- **Iconos dibujados, no caracteres.** Nada de ✓, ✕, › ni emojis como iconos.
- **Nombres completos.** La sección siempre como «Curso · Grupo N · Tipo» ([T-01](../transversal.md)) y el espacio siempre con su pabellón ([T-03](../transversal.md), [ES-01](../estudiante.md)).

## Qué hallazgos muestra cada vista

### Coordinación

| Vista | Hallazgos |
|---|---|
| Inicio | A-01, UI-01, M-01 y la tarjeta de decisión de la §3 (B-01, B-02, B-05, B-07, B-08) |
| Alertas y Solicitudes | D-02 a D-06, C-12 |
| Datos académicos | DA-01 a DA-05, IM-01 a IM-10, A-02 a A-05, B-04 |
| Asignación e historial | A-01, B-03, C-14 y la asignación nocturna que conserva las aulas |
| Informe de salones | A-08 a A-10, P-01 |
| Espacios | C-01, C-05, C-06, C-09 a C-11, UI-03, AC-02 |
| Laboratorios y Software | C-02 a C-04, C-07, C-08 |
| Mapa | C-13 |
| Periodos | A-06, A-07, F-01 |

### Jefatura

| Vista | Hallazgos |
|---|---|
| Inicio | J-21 a J-25 |
| Pendientes | J-01 a J-09 y la tarjeta de decisión, J-20, J-32, AC-03 |
| Laboratorios | J-10 a J-18, AC-05 |
| Software | J-19, J-26, J-27 |
| Historial y menú | J-28, J-29, J-36 y la navegación de la §9 |

### Docente

| Vista | Hallazgos |
|---|---|
| Inicio | DO-02 a DO-04 |
| Horario | DO-05 |
| Espacios | DO-07, DO-08, AC-14 |
| Incidencias | DO-10, UI-05, AC-11, AC-12 |
| Solicitudes | DO-06, DO-09, DO-11, DO-12 |

### Estudiante

| Vista | Hallazgos |
|---|---|
| Inicio | ES-01, ES-02, UI-08, AC-07 |
| Horario y Ruta | ES-01, ES-04 |
| Perfil | ES-05 a ES-07 |
| Menú | ES-03 |

## Cómo actualizarlos

Son archivos generados: el HTML final reúne el CSS y el JavaScript de cada rol. Si se cambian, se edita el HTML directamente y se revisa en ancho de escritorio (1366 px) y de móvil (390 px). Cuando una pantalla real ya implementa la solución, el prototipo deja de ser la referencia y manda la pantalla.
