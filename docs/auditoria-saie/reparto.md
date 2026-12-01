# Reparto de la auditoría entre 5

Los 174 hallazgos del [plan](README.md#plan-por-etapas), repartidos para que cada persona tenga una carga parecida. Cada fila agrupa lo que se resuelve junto y puede ser un issue. El detalle de cada ID está en su archivo por rol. El esfuerzo es una estimación relativa (gravedad más tamaño), no días.

| Persona | Issues | Hallazgos | 🔴 | Esfuerzo |
|---|---|---|---|---|
| 1 | 8 | 34 | 4 | 75 |
| 2 | 8 | 35 | 4 | 76 |
| 3 | 9 | 35 | 4 | 74 |
| 4 | 8 | 35 | 4 | 74 |
| 5 | 9 | 35 | 4 | 74 |

## Para trabajar en paralelo

Las tareas que obligan a un orden están en la misma persona. Quedan hallazgos relacionados entre personas, que no deben bloquear a nadie:

1. **Base común antes de empezar** (un PR corto, entre todos o de quien se elija): las funciones `formatearEspacio`, `formatearSeccion` y `formatearBloqueHorario` en `utils/etiquetas.ts`, y las propiedades acordadas de los componentes comunes (botones, pestañas, campos y `GrupoAcciones`). Su dueño las completa después; los demás ya pueden usarlas.
2. **Nadie espera:** si un hallazgo toca algo de otra persona, se hace contra el código actual, y quien fusiona último lo adapta.
3. **Archivos compartidos** (`InicioAdmin.tsx`, `schema.prisma`, `fusionLaboratorio.service.ts`): PR pequeños, actualizar la rama con `develop` antes de abrirlos y avisar antes de una migración.

## Persona 1

| Issue | Hallazgos | 🔴 |
|---|---|---|
| Desbloquear secciones desde Jefatura | J-01, J-02, J-03, J-04, J-05 | 3 |
| Pedidos y catálogo de software | F-03, F-08, J-19, DO-09, F-11 | 1 |
| Tarjeta de decisión de una sección en revisión | B-01, B-03, B-04, B-05, B-06, B-07, B-08, C-14 |  |
| Asignar un aula a mano | B-02 |  |
| Pendientes de Jefatura y su Inicio | J-06, J-23, J-24, J-21, J-22, J-25, J-33 |  |
| Tipografía | T-06, J-30 |  |
| Historial legible | L-05, AC-04 |  |
| Accesibilidad en lugar de ficha médica | ES-06, ES-07, AC-07, DO-04 |  |

## Persona 2

| Issue | Hallazgos | 🔴 |
|---|---|---|
| Todos los espacios y el correcto | C-01, C-02, AC-02, UI-03, C-09, C-10 | 3 |
| Activar y cerrar periodos | F-01, F-17, A-06, A-07, T-14 | 1 |
| Mensajes y cifras de la importación | IM-01, IM-02, IM-03, IM-05, IM-09, IM-10, A-04 |  |
| Importar sin borrar, con historial | DA-01, DA-05, IM-06 |  |
| Datos académicos: listas, alta y edición | DA-02, DA-03, E-01, E-03 |  |
| Estado del periodo y recorrido de carga | A-02, A-03, A-05, IM-04 |  |
| Importar el PDF del SUM | DA-04 |  |
| Tarjetas de laboratorio | J-10, J-13, J-14, C-08, C-07 |  |

## Persona 3

| Issue | Hallazgos | 🔴 |
|---|---|---|
| Nombre único de espacio | T-03, ES-01, DO-02, C-05, C-11, J-12 | 2 |
| Reasignar al cambiar el tipo y fusión segura | F-06, AC-01 | 1 |
| Alertas ciertas y bien escritas | F-05, AC-03, F-15, F-16, J-07 | 1 |
| Catálogo de software: uso, categorías y dueño | C-03, C-04, J-26, J-27 |  |
| Nombre de sección, personas y estados | T-01, T-04, T-05, C-06 |  |
| Botones, pestañas y campos | T-07, T-08, T-09, T-10, T-11, T-12, T-13, J-31, E-05 |  |
| Telegram con código de un solo uso | ES-05 |  |
| Bloques de laboratorios y rutas | ES-02, ES-04, UI-08 |  |
| Clases de un solo día | DO-12 |  |

## Persona 4

| Issue | Hallazgos | 🔴 |
|---|---|---|
| Incidencias de punta a punta | F-02, D-01, DO-10, J-08, J-20, F-18 | 2 |
| Mejorar asignaciones ya hechas | F-21 | 1 |
| Claves, cuentas y altas | F-04, AC-08, IM-07, E-02, E-04, AC-15 | 1 |
| Reubicar sin perder aulas y con el motivo correcto | F-07, F-09 |  |
| Bandeja de solicitudes de Coordinación | D-02, D-03, D-04, D-05, D-06, J-09, J-32, AC-16 |  |
| Barra lateral y ancho de pantalla | L-01, L-02, J-28, J-29, L-03, L-04 |  |
| Mapa | C-13 |  |
| Menú, cuenta y vista móvil | ES-03, F-19, UI-04, UI-06, AC-17 |  |

## Persona 5

| Issue | Hallazgos | 🔴 |
|---|---|---|
| Última asignación y métricas del Inicio | A-01, F-10, M-01, UI-01 | 2 |
| Cambios de software y PCs con vista previa | J-16, J-17, J-34, J-35, AC-05, J-18 | 1 |
| Consulta pública | F-20, UI-02 | 1 |
| Informe y PDF institucional | A-08, A-09, A-10, P-01, T-02 |  |
| Detalle del laboratorio | J-11, J-15, J-36, C-12 |  |
| Portal del docente: Inicio, horario y espacios | DO-01, DO-03, DO-05, DO-07, DO-08, AC-14 |  |
| Mis solicitudes e incidencias del docente | DO-06, UI-05, AC-11, AC-12 |  |
| Dictar todo en aula teórica | DO-11 |  |
| Seed y errores de la API | F-12, F-13, F-14 |  |
