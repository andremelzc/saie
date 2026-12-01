import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { entrarComoCoordinacion, simularPanel } from "./helpers-panel";

/**
 * Accesibilidad del panel en un navegador real (Issue 3.23 / spec 03).
 *
 * En `frontend/src/test/axe.ts` (vitest + jsdom) no se puede comprobar el contraste de color ni
 * el texto visible: jsdom no aplica CSS ni calcula layout. Aquí sí: el navegador renderiza la
 * pantalla con sus estilos, así que axe puede medir el contraste real.
 *
 * Se falla con violaciones `serious` o `critical`, que es lo que pide la spec 03.
 */

const PANTALLAS = [
  { nombre: "Espacios", ruta: "/admin/espacios" },
  { nombre: "Alertas", ruta: "/admin/alertas" },
  { nombre: "Inicio", ruta: "/admin" },
  { nombre: "Carga de datos", ruta: "/admin/carga" },
  { nombre: "Cambio de laboratorio", ruta: "/admin/laboratorio" },
];

const IMPACTOS_GRAVES = ["serious", "critical"];

test.describe("Accesibilidad del panel con axe en navegador real (Issue 3.23)", () => {
  test.beforeEach(async ({ page }) => {
    await simularPanel(page);
    await entrarComoCoordinacion(page);
  });

  for (const pantalla of PANTALLAS) {
    test(`${pantalla.nombre} no tiene violaciones de accesibilidad grave`, async ({
      page,
    }) => {
      await page.goto(pantalla.ruta);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      // Las pantallas del panel tienen transiciones y llamadas mock de inicio que deben
      // estabilizarse antes de auditar contraste en el navegador (mismo criterio del drawer).
      await page.waitForTimeout(400);

      const resultados = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();

      const graves = resultados.violations.filter((v) =>
        IMPACTOS_GRAVES.includes(v.impact ?? "minor"),
      );

      expect(
        graves.map(
          (v) =>
            `[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} nodo/s) -> ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        ),
        `Violaciones de accesibilidad grave en ${pantalla.nombre}`,
      ).toEqual([]);
    });
  }

  test("el formulario de espacio en su ventana no tiene violaciones graves", async ({
    page,
  }) => {
    await page.goto("/admin/espacios");
    await page.getByRole("button", { name: "Editar AULA-101" }).click();

    const ventana = page.getByRole("dialog", { name: /Editar AULA-101/ });
    await expect(ventana).toBeVisible();
    // La ventana entra con una animación: se espera a que se estabilice antes de auditar.
    await page.waitForTimeout(400);
    const handle = await ventana.elementHandle();
    expect(handle).not.toBeNull();

    const resultados = await new AxeBuilder({ page })
      .include(handle!)
      .analyze();
    const graves = resultados.violations.filter((v) =>
      IMPACTOS_GRAVES.includes(v.impact ?? "minor"),
    );

    expect(
      graves.map(
        (v) => `[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} nodo/s)`,
      ),
      "Violaciones de accesibilidad grave en el formulario de espacio",
    ).toEqual([]);
  });
});
