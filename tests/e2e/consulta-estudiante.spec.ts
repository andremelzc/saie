import { test, expect, type Page } from "@playwright/test";

/** Respuestas de la consulta por alumno, por código (el resto responde 404). */
const RESPUESTAS_ALUMNO: Record<string, unknown> = {
  "20200001": {
    alumno: { codigo: "20200001", nombre: "Juan" },
    asignaciones: [
      {
        asignacionId: "asig-001",
        codigoCurso: "CC-101",
        nombreCurso: "Introducción a la Computación",
        codigoSeccion: "1",
        periodo: "2026-1",
        docenteNombre: "Dr. Roberto Torres",
        horarios: [
          { diaSemana: "LUNES", horaInicio: "08:00", horaFin: "10:00" },
        ],
        espacios: [
          {
            id: "esp-101",
            identificador: "Aula 101",
            tipo: "AULA_TEORICA",
            pabellon: "A",
            piso: 1,
          },
        ],
        estadoAsignacion: "VIGENTE",
        motivoEscalamiento: null,
      },
    ],
  },
  "20200002": {
    alumno: { codigo: "20200002", nombre: "Carlos" },
    asignaciones: [],
  },
};

/** F-20: con un código de alumno se pide también su DNI (8 dígitos). */
async function consultarAlumno(page: Page, codigo: string) {
  await page.locator("#codigo-consulta").fill(codigo);
  await page.locator("#dni-consulta").fill("45678912");
  await page.getByRole("button", { name: "Buscar" }).click();
}

test.describe("Flujo de Consulta Pública del Estudiante (Issue #181 / 5.9)", () => {
  test.beforeEach(async ({ page }) => {
    // Intercepción de API para pruebas E2E deterministas y reproducibles. F-20: la consulta por
    // alumno es un POST con el código y el DNI; responde según el código.
    await page.route("**/api/v1/consulta/alumno", async (route) => {
      const { codigo } = route.request().postDataJSON() as { codigo: string };
      const respuesta = RESPUESTAS_ALUMNO[codigo];
      if (!respuesta) {
        await route.fulfill({
          status: 404,
          contentType: "application/json",
          body: JSON.stringify({
            success: false,
            message: "No encontramos un alumno con esos datos.",
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: respuesta }),
      });
    });

    await page.route("**/api/v1/consulta/curso/CC-101", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            curso: {
              codigo: "CC-101",
              nombre: "Introducción a la Computación",
            },
            secciones: [
              {
                seccionId: "sec-101",
                codigoSeccion: "1",
                periodo: "2026-1",
                docenteNombre: "Dr. Roberto Torres",
                horarios: [
                  {
                    diaSemana: "LUNES",
                    horaInicio: "08:00",
                    horaFin: "10:00",
                  },
                ],
                espacios: [
                  {
                    id: "esp-101",
                    identificador: "Aula 101",
                    tipo: "AULA_TEORICA",
                    pabellon: "A",
                    piso: 1,
                  },
                ],
                estadoAsignacion: "VIGENTE",
                motivoEscalamiento: null,
              },
            ],
          },
        }),
      });
    });
  });

  test("Navegación desde Home hacia la vista de Consulta pública (Issue 3.7)", async ({
    page,
  }) => {
    await page.goto("/");

    const enlaceConsulta = page.getByTestId("enlace-consulta");
    await expect(enlaceConsulta).toBeVisible();
    await enlaceConsulta.click();

    await expect(page).toHaveURL(/\/consulta$/);
    await expect(
      page.getByRole("heading", { name: "Consulta de espacios" }),
    ).toBeVisible();
    await expect(
      page.getByPlaceholder("Ej. 20200001, Minería de datos o 202SW0104"),
    ).toBeVisible();
  });

  test("Caso Feliz: consulta de estudiante con asignación vigente muestra tarjeta con aula, pabellón y horario", async ({
    page,
  }) => {
    await page.goto("/consulta");

    const inputCodigo = page.locator("#codigo-consulta");
    const botonBuscar = page.getByRole("button", { name: "Buscar" });

    // El botón ya no se deshabilita con el campo vacío: la validación se muestra al enviar,
    // para que el mensaje de error sea visible y no dependa de un atributo `disabled`.
    await expect(botonBuscar).toBeEnabled();

    // Escribir código válido de 8 dígitos: se detecta como estudiante y pide el DNI.
    await inputCodigo.fill("20200001");
    await expect(page.getByText("Estudiante detectado")).toBeVisible();
    await expect(page.locator("#dni-consulta")).toBeVisible();

    await consultarAlumno(page, "20200001");

    // Verificar visualización de resultados
    await expect(
      page.getByRole("heading", { name: "Clases de Juan" }),
    ).toBeVisible();
    await expect(
      page.getByText("Código 20200001 · 1 curso · periodo 2026-1"),
    ).toBeVisible();
    await expect(page.getByText("Introducción a la Computación")).toBeVisible();
    await expect(page.getByText("Aula 101").first()).toBeVisible();
    await expect(page.getByText("Teoría").first()).toBeVisible();
    await expect(page.getByText(/piso 1/i).first()).toBeVisible();
    await expect(page.getByText("Dr. Roberto Torres").first()).toBeVisible();
  });

  test("Caso Estudiante sin clases: muestra mensaje informativo sin romper la vista", async ({
    page,
  }) => {
    await page.goto("/consulta");

    await consultarAlumno(page, "20200002");

    await expect(
      page.getByText("El código 20200002 no tiene clases asignadas por ahora."),
    ).toBeVisible();
  });

  test("Caso Código Inexistente (404): muestra mensaje de error controlado al usuario", async ({
    page,
  }) => {
    await page.goto("/consulta");

    await consultarAlumno(page, "99999999");

    // F-20: la misma respuesta si el código no existe o el DNI no coincide.
    await expect(
      page.getByText("No encontramos un alumno con esos datos."),
    ).toBeVisible();
  });

  test("Caso Error de Formato: bloquea el envío y muestra mensaje de validación accesible", async ({
    page,
  }) => {
    await page.goto("/consulta");

    const inputCodigo = page.locator("#codigo-consulta");
    const botonBuscar = page.getByRole("button", { name: "Buscar" });

    // Código inválido (no son 8 dígitos ni formato CURSO-123)
    await inputCodigo.fill("1234");
    await inputCodigo.blur();

    await expect(
      page.getByText(
        "Escribe 8 dígitos (alumno), un código de curso como 202SW0104 o al menos 3 letras del nombre del curso.",
      ),
    ).toBeVisible();
    // El botón sigue disponible: al enviar de nuevo se muestra el error sin consultar al backend.
    await expect(botonBuscar).toBeEnabled();
  });

  test("Caso Código vacío: avisa al enviar sin consultar al backend", async ({
    page,
  }) => {
    await page.goto("/consulta");

    await page.getByRole("button", { name: "Buscar" }).click();

    await expect(
      page.getByText(
        "Escribe tu código de alumno, o el nombre o código de un curso.",
      ),
    ).toBeVisible();
  });

  test("Caso Consulta por Código de Curso (Issue 3.4)", async ({ page }) => {
    await page.goto("/consulta");

    const inputCodigo = page.locator("#codigo-consulta");
    await inputCodigo.fill("CC-101");

    await expect(page.getByText("Curso detectado")).toBeVisible();
    await page.getByRole("button", { name: "Buscar" }).click();

    await expect(
      page
        .getByRole("heading", { name: "Introducción a la Computación" })
        .first(),
    ).toBeVisible();
    await expect(
      page.getByText("CC-101 · 1 sección · periodo 2026-1"),
    ).toBeVisible();
  });

  test("Permite retornar a la página de inicio mediante el botón de retorno", async ({
    page,
  }) => {
    await page.goto("/consulta");

    const enlaceVolver = page.getByRole("link", { name: /Volver al inicio/i });
    await expect(enlaceVolver).toBeVisible();
    await enlaceVolver.click();

    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole("heading", { name: "Bienvenido a SAIE" }),
    ).toBeVisible();
  });
});
