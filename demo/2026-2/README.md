# Archivos de prueba para importar

Todos son del periodo 2026-2 y cuadran entre sí: mismas secciones, mismos alumnos.

| Archivo | Qué es | Dónde se importa |
|---|---|---|
| `reporte_programacion_2026-2.pdf` | El «Reporte de Programación de Asignaturas» **real**, tal como lo descarga el SUM | Importar › Reporte del SUM (PDF) |
| `reporte_matriculados_2026-2.pdf` | «Reporte de alumnos matriculados por asignatura» de **ejemplo**, con alumnos ficticios | Importar › Alumnos matriculados (PDF), o al terminar el reporte de programación |
| `libro_carga_2026-2.xlsx` | Libro de carga de **ejemplo**: lo mismo que los dos PDF, en un Excel con una hoja por tabla | Importar › Libro de carga (Excel) |

## Reporte de programación (real)

Tiene en su encabezado el código y el nombre de quien lo descargó. SAIE no los lee: solo usa las filas que están debajo del encabezado de la tabla.

## Reporte de matriculados (ejemplo)

- **El formato lo propone SAIE.** Copia al de programación: el mismo encabezado, la tabla por ciclo con encabezado gris y la asignatura en una celda combinada. Aún no hay un ejemplo real del SUM. Cuando llegue uno, se ajusta el lector (`backend/src/services/pdfMatriculas.service.ts`).
- **No es un documento del SUM.** El pie lo dice y no lleva el código QR de verificación.
- **Todos los alumnos son ficticios.** Los nombres se arman al azar con nombres y apellidos comunes. Los códigos usan el tramo `AA205NNN`, que no tiene ningún alumno real.
- **Cada sección tiene tantos alumnos como dice la columna «Matri.» del reporte de programación.** En total son 1400 matrículas de 407 alumnos. Cada ciclo es una promoción.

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
