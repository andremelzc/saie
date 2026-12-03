# Archivos de prueba para importar

Todos son del periodo 2026-2 y cuadran entre sí: mismas secciones, mismos alumnos.

| Archivo | Qué es | Dónde se importa |
|---|---|---|
| `reporte_programacion_2026-2.pdf` | El «Reporte de Programación de Asignaturas» **real**, tal como lo descarga el SUM | Importar › Reporte del SUM (PDF) |
| `reporte_matriculados_2026-2.pdf` | «Reporte de alumnos matriculados por asignatura» de **ejemplo**: los alumnos que ya están en la base (5 con cuenta y los demás anónimos) | Importar › Alumnos matriculados (PDF), o al terminar el reporte de programación |
| `libro_carga_2026-2.xlsx` | Libro de carga de **ejemplo** (con los alumnos ficticios anteriores, sin actualizar): lo mismo que los dos PDF, en un Excel con una hoja por tabla | Importar › Libro de carga (Excel) |

## Orden y modos para importar en una base ya cargada

1. **Reporte del SUM (PDF):** docentes y cursos y secciones en **Agregar**; horarios en **Sincronizar**. Así `202SW0302` (que en el seed trae los horarios de `202SW0303`) queda con los del reporte y no se toca ninguna otra franja. **No uses Sincronizar en cursos y secciones**: dejaría inactivos los laboratorios de `202SW0702` grupos 1 y 2, que el reporte trae con una sola franja.
2. **Alumnos matriculados (PDF):** en **Agregar**.
3. La importación lanza la asignación al terminar. Revisa que el inicio de Coordinación diga «Conforme».

## Reporte de programación (real)

Tiene en su encabezado el código y el nombre de quien lo descargó. SAIE no los lee: solo usa las filas que están debajo del encabezado de la tabla.

## Reporte de matriculados (ejemplo)

- **Sale de la base, no de nombres inventados.** Lista, en las 116 secciones del reporte de programación, a los alumnos que ya están matriculados: los 5 con cuenta, con su nombre, código y correo reales, y los demás como «Alumno Anónimo NNNN». Cada sección lleva, como mucho, los matriculados que dice la columna «Matri.» del reporte de programación (2 264 en total).
- **Importarlo es un «agregar»:** los alumnos y matrículas que ya existen quedan como están y solo se suma lo que falta. La sección `202SW0303-1` (Física Electrónica) no está en la base: se crea con la programación y sus 9 alumnos anónimos se crean con el reporte de matriculados.
- **Códigos de alumno de 8 dígitos que empiezan con 2.** Los anónimos usan `2d205NNN` (20205001 …); los reales conservan los suyos (23200086, 23200107, 23200263, 23200268, 23200278). Antes de importar en una base ya cargada, hay que pasar los anónimos del seed (`X-…`) a ese formato: `npx tsx scripts/normalizarAnonimos.ts` (solo muestra) y `--aplicar` (escribe).
- **No es un documento del SUM.** El pie lo dice y no lleva el código QR de verificación. El formato lo propone SAIE, copiando el del reporte de programación.
- **Al importarlo, SAIE crea una cuenta de acceso para cada alumno que aún no la tiene**, anónimos incluidos (con clave inicial aleatoria).

Columnas que lee SAIE, por su encabezado: Asignatura, Sec., N°, Código, Apellidos y Nombres y Correo Institucional. Cada sección empieza donde el N° vuelve a 1. Cada alumno se matricula en la teoría y en el laboratorio de su grupo.

## Libro de carga (ejemplo)

Lleva las hojas **Docentes**, **Cursos y secciones**, **Horarios** y **Matrículas**, con las columnas de la plantilla. La plantilla vacía se descarga en «Importar › Plantillas y guía».

- Las hojas se importan juntas, en ese orden y con la revisión de siempre.
- Se puede traer solo algunas hojas.
- Las aulas se asignan una sola vez, al final.

## Cómo se regeneran

Desde `backend/`:

```bash
# El reporte de matriculados, a partir del de programación
DATABASE_URL=postgresql://x@localhost:1/x npx tsx scripts/generarReporteMatriculados.ts \
  ../demo/2026-2/reporte_programacion_2026-2.pdf ../demo/2026-2/reporte_matriculados_2026-2.pdf

# El libro de carga, a partir de los dos PDF. Lee la base local (solo lectura) para el correo de
# los docentes y el software de los laboratorios.
DATABASE_URL=<base local> npx tsx scripts/generarLibroCarga.ts \
  ../demo/2026-2/reporte_programacion_2026-2.pdf ../demo/2026-2/reporte_matriculados_2026-2.pdf \
  ../demo/2026-2/libro_carga_2026-2.xlsx
```
