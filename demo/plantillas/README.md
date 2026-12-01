# Plantillas de importación (CSV)

Encabezados oficiales para las cargas masivas en `POST /api/v1/import/:tipo`.
Cada archivo trae el encabezado y **una fila de ejemplo**: reemplázala por los datos reales.

## Dos formas

- **`libro-de-carga.xlsx`**: las cuatro tablas en un solo Excel, una hoja por tabla. Se importa todo de una vez desde *Importar › Libro de carga (Excel)*. Hay un ejemplo lleno en [`../2026-2/libro_carga_2026-2.xlsx`](../2026-2/libro_carga_2026-2.xlsx).
- **Un CSV por tabla**: se importa cada uno desde su opción de *Importar*.

Son las mismas plantillas que se descargan en *Importar › Plantillas y guía*.

## Orden de carga

1. `docentes.csv`: cada sección busca a su docente.
2. `cursos-secciones.csv`: horarios y matrículas buscan la sección por `(curso, codigoSeccion, periodo)`.
3. `horarios.csv`
4. `matriculas.csv`

## Reglas de formato

- Separador `,` o `;` (Excel en español usa `;`), con BOM opcional.
- `tipoEspacioRequerido`: `AULA_TEORICA` o `LABORATORIO`.
- `diaSemana`: `LUNES` … `DOMINGO` (acepta minúsculas y tilde).
- Correos: institucionales (`@unmsm.edu.pe`).
- Teoría y laboratorio de un grupo van en filas aparte: `1` y `1-LAB`.
- `horaInicio` / `horaFin`: `HH:mm` en 24 h.
- `stackSoftwareRequerido`: nombres del catálogo separados con `|` (o `;`).
- Booleanos: `true/false`, `1/0`, `si/no`.
- Máximo **20 000 filas** y **10 MB** por envío.

## Ejemplo de laboratorio con software

```csv
202SW0104,CÁLCULO I,1-LAB,2026-2,LABORATORIO,Python 3.12|VS Code,1,4,0A1234
```

Cada nombre debe existir en el catálogo de software. Si no, la fila se rechaza con
`SOFTWARE_NO_REGISTRADO` y no se guarda la sección.

## Ojo

- El Excel `backend/prisma/data/seed-plantilla.xlsx` **no** es una plantilla de importación:
  es el formato interno del seed.
- Reimportar el mismo periodo actualiza; un periodo nuevo inserta secciones nuevas.
