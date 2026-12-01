# Segunda pasada — copia local, 28 nov. 2026

> **Código:** `develop` en `62c42d3`. **Entorno:** PostgreSQL en Docker, seed con la copia corregida de la plantilla, catálogo de software cargado, y Claude in Chrome sobre `localhost`. Sin Supabase ni Telegram.

Registro de la pasada. Los hallazgos están en los archivos por rol, con el [formato común](README.md#formato-de-cada-hallazgo); sus soluciones reutilizan la estética actual de SAIE (guinda y crema, tarjetas, etiquetas de estado, diálogos de confirmación y paneles laterales).

## Dónde quedó cada hallazgo

| Archivo | Hallazgos nuevos |
|---|---|
| [coordinacion.md](coordinacion.md) | IM-01 a IM-07, IM-09, IM-10, UI-01, UI-03, AC-01, AC-02, AC-04, AC-08, AC-15, AC-16 |
| [jefatura.md](jefatura.md) | AC-03, AC-05 |
| [docente.md](docente.md) | UI-05, AC-11, AC-12, AC-14 |
| [estudiante.md](estudiante.md) | UI-02, UI-08, AC-07, AC-17 |
| [transversal.md](transversal.md) | UI-04, UI-06 |

## Hallazgos integrados en uno anterior

| ID | Quedó en | Qué aportó |
|---|---|---|
| IM-08 | DA-05 | Los errores de una carga se pierden al recargar |
| UI-07 | L-05 | La comprobación correcta también se ve como error en «Registro de actividad»; las importaciones no se registran |
| UI-09 | M-01 | Enlaces del Inicio de 20 a 24 px de alto en móvil |
| AC-06 | F-01 y F-17 | Las alertas del periodo cerrado siguen a la vista; la lista no filtra por periodo |
| AC-09 | DO-09 | Agregar una versión evita la comprobación de repetidos y duplica el catálogo |
| AC-10 | E-01 | La confirmación para restablecer una clave no dice de quién es |
| AC-13 | L-05 | 16 filas por una aprobación, nombres internos y decisiones sin evento |

Además se actualizaron C-01, F-04, F-09, F-15, J-16 y DA-01 con lo que se observó. En F-04 y DA-01 cambió lo que decían: el backend sí devuelve las claves de las dos importaciones, y la importación sí tiene vista previa.

## Cómo se probó

Se ejecutó cada acción en pantalla con los cuatro roles y se revisó su efecto en la base y en los otros portales.

La ventana era de 2560 px y no se pudo redimensionar, así que la vista móvil se cargó en marcos de **390 × 880** y 360 px; Secciones, Historial y Espacios, también a 1366 px. No equivale a un teléfono real. Para entrar como docente y estudiante se fijó en la base local una clave conocida a una cuenta de cada rol. La activación del periodo se probó con una copia previa de la base, restaurada después.

## Lo que falta probar

- Guardar la creación, edición y baja de un espacio; editar una sección; «Reintentar» una sección en revisión y «Asignar aulas del periodo» desde el botón.
- Alta de alumnos en pantalla, rechazo de un pedido de software y edición del catálogo.
- Importaciones grandes y su avance en segundo plano.
- Recorrido completo con teclado y lector de pantalla, y un teléfono real.
- Sesión vencida y dos usuarios a la vez.
- Avisos por Telegram.
