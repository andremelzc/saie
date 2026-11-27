# Transversal: lo que vale para todos los roles

> Parte de la [auditoría de SAIE](README.md). Aquí va lo que no es de un solo rol: formatos, controles, navegación, tipografía y los fallos técnicos de la API o de los datos de prueba. Cada archivo de rol remite aquí en lugar de repetirlo.

---

## 1. Formatos, controles y navegación

### 1.1 Un formato por concepto

| Concepto | Formas encontradas | Solución: formato único |
|---|---|---|
| Sección | «202SW0707 · 2-LAB» · «Grupo 2 · Laboratorio» · «2-LAB» · «202SW0702 · Grupo 2» | `formatearSeccion()`: **«202SW0707 · 2-LAB»** en tablas; «Redes y Transmisión de Datos · Grupo 2 (laboratorio)» en títulos |
| Día y hora | «Sábado 10:00 – 12:00» · «SABADO 10:00-12:00» · «sábado 10:00–12:00» | `formatearBloqueHorario()` en todo, incluido el Informe: **«Sábado 10:00–12:00»** |
| Espacio | «Aula 203» · «Aula 203 / Antiguo Pabellón · piso 2» · «… — Antiguo Pabellón, piso 2» · «NUE-206» | `formatearEspacio(corto/largo)`: **«Aula 203 · Antiguo»** / «Aula 203 · Antiguo Pabellón, piso 2» |
| Estado del espacio | «En servicio» · «Disponible» · «No asignable» | Operativo + ocupación (C-06) |
| Estado de asignación | «Aula confirmada» · «En revisión» · «Anterior» | «Vigente» · «En revisión» · «Reemplazada» |
| Personas y cursos | Todo en mayúsculas («UGAZ CACHAY , WINSTON IGNACIO») | `formatearNombre()`: formato título y sin espacio antes de la coma: «Ugaz Cachay, Winston Ignacio». Al importar se guardan como vienen; se formatean al mostrar |
| Motivo del motor | «…stack de software requerido: [Cisco Packet Tracer, …]» | Motivo estructurado del backend redactado en el frontend (B-08) |

Los formateadores viven en `utils/etiquetas.ts` y se prohíbe, por revisión de código, mostrar un enum o texto del motor sin pasar por ellos.

### 1.2 Una regla por tipo de control

| Control | Hoy | Regla propuesta |
|---|---|---|
| Acción de la página | 48 px, junto al H1 ✅ | Se mantiene. Máximo una primaria por pantalla |
| «Actualizar datos» | Botón grande en el lugar de la acción principal en 10 pantallas | Botón de ícono ⟳ junto al título, con «Actualizado hace 2 min» |
| Acción de fila | «Ver detalle» texto · «Editar» con borde · fila clicable | Toda la fila es clicable y abre el detalle; acciones extra en un menú «⋯» (`MenuMas`) |
| Grupo de acciones en una tarjeta | Anchos distintos (278 / 103 px) | `GrupoAcciones`: misma altura, ancho por contenido, alineado a la derecha |
| Pestañas | Píldoras de radio 8 · pestañas de ancho completo | Un solo componente (`SelectorSegmentado`) con radio 12 |
| Campos | `input` 48 px y `select` 44 px en la misma fila | 40 px en filtros, 44 px en formularios, definidos en `campos.ts` |
| Flecha de los desplegables | La flecha nativa del navegador queda pegada al borde derecho (unos 8 px), mientras el texto empieza a 16 px del borde izquierdo y la esquina tiene radio 12. Pasa en todos los `select` (37 en 19 archivos, entre ellos los filtros de Software, Laboratorios e Incidencias), porque comparten `CLASE_CAMPO` con los `input` y el `px-4` no mueve la flecha nativa | Una regla global en `index.css` para `select:not([multiple])`: `appearance: none`, una flecha propia (chevron SVG de 16 px en `saie-muted`) con `background-position: right 1rem center` y `padding-right: 2.75rem` para que el texto largo no la tape. Así el margen derecho iguala al izquierdo y se ve igual en Chrome, Firefox y Safari. Se corrige en un solo lugar, sin tocar cada pantalla |
| Botón de enviar un formulario | Ancho completo · pequeño a la izquierda | Al pie, a la derecha, junto a «Cancelar» |
| Acción destructiva | Igual que las demás | Variante de peligro, dentro de un menú «⋯» y con confirmación |

### 1.3 Navegación y layout

| ID | Problema | Solución | Gravedad |
|---|---|---|---|
| L-01 | Coordinación tiene 18 destinos: 8 se ven, 3 van a «Más» incluso en 2560 px, 6 solo desde «Accesos» y 1 sin entrada. | **Barra lateral** de 240 px (contraíble a 64) con grupos: **Hoy** (Inicio, Alertas, Solicitudes), **Periodo** (Datos académicos, Asignación e historial, Informe), **Infraestructura** (Espacios, Laboratorios, Software, Mapa), **Administración** (Periodos). Logo, rol, «Cambiar mi clave» y «Cerrar sesión» al pie. En móvil, la barra inferior actual con 4 destinos y «Más». | 🟠 |
| L-02 | Contenido fijo en 1216 px (63 % de una pantalla de 1920 y 48 % de una de 2560). | Ancho por tipo de pantalla: **fluido** para tablas, tableros y mapa; `max-w-4xl` para formularios. Prop `ancho` en `LayoutAdmin`. | 🟠 |
| L-03 | Nada queda fijo al hacer scroll (Espacios 3 900 px, Historial 4 800, Informe 20 000). | Barra lateral fija, cabecera de página (título, acciones y filtros) `sticky` y `thead` `sticky` en `TablaDatos`. | 🟠 |
| L-04 | El detalle se abre en un cajón modal que tapa la tabla. | En pantallas ≥ 1440 px, panel lateral fijo (maestro-detalle), que permite recorrer filas con ↑/↓; en pantallas angostas, el cajón actual. | 🟡 |
| L-05 | Historial: eventos «Comprobación correcta» con badge rosado tras cada corrida; fecha partida en 4 líneas; la misma sección dos veces. | Badge verde o neutro; la comprobación se agrupa dentro del evento de asignación; fecha en una línea («26 nov., 12:28»); la asignación reemplazada se pliega bajo la vigente. | 🟡 |


## 2. Tipografía

### 2.1 Diagnóstico

La guía (`07_guia_de_estilos_ui_ux.md` [Coordinación §3](coordinacion.md)) combina **Playfair Display** para títulos con **Inter** para el resto. **No son compatibles** en este producto:

| Rasgo | Playfair Display | Inter | Efecto al combinarlas |
|---|---|---|---|
| Familia y origen | Serif de transición/didona, de alto contraste, pensada para titulares editoriales | Sans neogrotesca diseñada para pantallas e interfaces | Dos épocas y dos propósitos distintos en la misma línea de lectura |
| Contraste de trazo | Muy alto: trazos finos casi invisibles a menos de 24 px | Bajo y uniforme | El título parece de una revista y el resto de un software |
| Altura de x | Baja | Muy alta | Con el mismo tamaño, Playfair se ve más pequeña y «apretada» |
| Uso en el panel | Solo el H1 de cada pantalla | Todo lo demás, a 14–16 px | Un elemento aislado con otra personalidad se lee como error, no como recurso |

Además: los H2 del panel están en Inter de 16 px (la guía pide serif de 24), así que de un H1 de 30 px se salta al tamaño del cuerpo sin escalón intermedio. El portal del alumno sí usa serif en sus H2, de modo que cada portal se ve distinto. Y una **tercera familia, monoespaciada**, aparece en 19 lugares para códigos.

### 2.2 Decisión recomendada: Inter como única familia

Inter tiene un rango de pesos (100–900) y rasgos (`tabular-nums`, `ss01`, `cv11`) que bastan para toda la jerarquía. Es la elección habitual en herramientas de datos y ya está autoalojada en el proyecto (`@fontsource-variable/inter`).

| Token | Tamaño / interlineado | Peso | Tracking | Uso |
|---|---|---|---|---|
| `--texto-display` | 32 / 40 | 700 | −0.02 em | Home pública y login |
| `--texto-h1` | 24 / 32 | 700 | −0.015 em | Título de pantalla |
| `--texto-h2` | 18 / 26 | 600 | −0.01 em | Secciones de una pantalla |
| `--texto-h3` | 15 / 22 | 600 | 0 | Título de tarjeta o bloque |
| `--texto-kpi` | 30 / 36 | 700 | −0.02 em, `tabular-nums` | Cifras destacadas |
| `--texto-cuerpo` | 14 / 20 | 400 | 0 | Texto, tablas y formularios del panel |
| `--texto-pequeno` | 13 / 18 | 400–500 | 0 | Ayudas y metadatos |
| `--texto-etiqueta` | 12 / 16 | 500 | +0.02 em | Badges y cabeceras de tabla |

Reglas:
- Los **códigos** (cursos, secciones, alumnos) van en Inter 500 con `tabular-nums`; se elimina `font-mono` de la UI.
- La **jerarquía** se hace con tamaño y peso, no con otra familia.
- La **marca** queda en el logo SVG; Playfair se retira de los títulos (se puede conservar solo en el wordmark si el logo la usa).
- El cuerpo del **panel** baja a 14 px; los **portales** de alumno y docente mantienen 16 px, que es mejor en móvil.
- Se actualiza la guía [Coordinación §3](coordinacion.md) y se reemplazan las clases sueltas (`font-serif text-xl font-bold`, `text-base font-bold`) por clases de la escala.

*Alternativa, si se quiere conservar un serif institucional:* usar una superfamilia diseñada para convivir, como **Source Serif 4 + Source Sans 3** o **IBM Plex Serif + Plex Sans**, con el serif solo en H1 y H2. No se recomienda para el panel por la densidad de datos.


---

## 3. Hallazgos funcionales comunes

### F-02 · Las incidencias de aulas teóricas no le llegan a nadie 🔴

**Reproducir:**
1. Como docente, reportar «El proyector no enciende» en su clase de Aula 201 (aula teórica). Se registra: `INC-E6AFFC10`.
2. Como Jefatura, abrir *Incidencias*: «0 incidencias por atender». El backend solo le devuelve incidencias de sus laboratorios.
3. Como Coordinación, el Inicio dice «Incidencias pendientes: 1». Al pulsar «Ver incidencias» sale «Acceso no autorizado».

**Qué falla:** el backend sí deja a Coordinación listar y cerrar incidencias (`GET /admin/incidencias`), pero el frontend le niega la página. El docente recibe un número de seguimiento de un reporte que nadie puede abrir.

**Solución:**
- **Las incidencias de aulas teóricas y de espacios sin responsable son de Coordinación.** Coordinación ve la página *Incidencias*, filtrada a esos espacios; Jefatura sigue viendo solo sus laboratorios.
- **Contadores honestos:** cada contador del Inicio cuenta solo lo que ese rol puede abrir.
- **Prueba automática** (QA): toda incidencia creada debe aparecer en la bandeja de al menos un rol.

### F-12 · La plantilla del seed no pasa el validador y el seed no carga el software 🟠

**Reproducir:**
1. `npx tsx prisma/seed.ts` con `seed-plantilla.xlsx` termina con «El Excel tiene 4 error(es). No se cargó nada»:
   - en `Cursos_Secciones`, filas 106 y 107, el nombre de `202SW0302` trae pegado otro curso: «ESTADÍSTICA Y PROBABILIDADES 4.0 1 -- 30 7 -- VIERNES…»;
   - eso arrastra 2 errores en `Horarios`.
2. Con esas dos filas corregidas en una copia, el seed carga, pero el catálogo de software queda vacío y ningún laboratorio tiene software.
3. Por eso `demo/cursos-secciones.csv`, que el README presenta como «carga normal: se guarda», se rechaza con **107 errores** `SOFTWARE_NO_REGISTRADO`.

**Por qué importa:**
- Nadie puede levantar una base de prueba desde el repositorio sin corregir el Excel a mano.
- Una base sembrada no permite probar ninguna regla de software.

**Solución:**
- **Corregir las filas 106 y 107** de la plantilla.
- **Sembrar el software:** agregar a la plantilla las hojas `Software` (catálogo) y `Software_Laboratorios` (instalado), para que el seed deje la base como la del deploy.
- **Validar en cada cambio:** correr `SEED_SOLO_VALIDAR=1` cada vez que cambie la plantilla (por ejemplo, en un script `npm run seed:validar`).

### F-13 · JSON mal formado responde «Error interno» (500) 🟡
**Reproducir:** enviar a `POST /docente/incidencias` un cuerpo con un carácter de control dentro de una cadena. Responde 500 «Error interno del servidor» y el log muestra `SyntaxError` de `body-parser`.
**Solución:** registrar en `app.ts`, para toda la API, el manejador `errorDeCuerpo` que ya usa `/import`, de modo que responda 400 «El cuerpo no es un JSON válido».

### F-14 · Mensajes de validación en inglés 🟡
**Reproducir:**
- cerrar una incidencia sin comentario;
- dar de alta un docente sin `codigoDocente`;
- cambiar la clave sin `claveActual`.

Las tres responden «Invalid input: expected string, received undefined».
**Solución:** mensaje propio en cada campo obligatorio (`z.string({ error: 'El comentario es requerido' })`) o configurar Zod en español.

### F-17 · Sin periodo vigente, Inicio no lo dice 🟡
**Ver:** tras F-01, sin ningún periodo vigente, el Inicio de Jefatura se ve normal y sigue mostrando la alerta del periodo cerrado.
**Solución:** aviso fijo en todas las pantallas del panel: «No hay periodo vigente. Activa uno en Periodos». Las alertas y bandejas muestran solo lo del periodo vigente.

### F-18 · «Acceso no autorizado» le dice a Coordinación que hable con Coordinación 🟡
**Ver:** Coordinación en `/admin/incidencias` lee «Si crees que es un error, comunícate con Coordinación Académica».
**Solución:** el texto depende del rol. A Coordinación no se le muestra esa línea. Además, ningún enlace debe llevar a una página que el rol no puede abrir (F-02).

### F-19 · Docentes y alumnos no pueden cambiar su clave por iniciativa propia 🟠

**Reproducir:** la ruta `/cambiar-clave` existe para los cuatro roles, pero solo se llega a ella cuando el sistema obliga a cambiar la clave inicial. Ningún enlace del portal del docente ni del alumno lleva ahí. El panel sí tiene «Claves» y Jefatura tiene «Cambiar mi clave».

**Por qué importa:** quien sospecha que alguien conoce su clave no puede cambiarla; tiene que pedir a Coordinación que la restablezca.

**Solución:** «Cambiar mi clave» en el menú de la cuenta de todos los roles (el mismo menú que reúne Configuración, Ayuda y Cerrar sesión; ver ES-03 en [Estudiante](estudiante.md)).
