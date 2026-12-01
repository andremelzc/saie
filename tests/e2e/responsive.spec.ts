import { test, expect } from "@playwright/test";
import {
  desbordesHorizontales,
  entrarComoCoordinacion,
  simularPanel,
} from "./helpers-panel";

/**
 * El panel administrativo tiene que poder usarse en un teléfono (checklist de densidad de la
 * auditoría: «no hay scroll horizontal dentro de cards a 320 px»).
 *
 * Se comprueba que ninguna pantalla del panel obliga a desplazar la página en horizontal y que
 * el listado de espacios cambia a tarjetas en pantallas estrechas.
 */

const PANTALLAS = [
  { nombre: "Espacios", ruta: "/admin/espacios" },
  { nombre: "Alertas", ruta: "/admin/alertas" },
  { nombre: "Inicio", ruta: "/admin" },
  { nombre: "Carga de datos", ruta: "/admin/carga" },
  { nombre: "Cambio de laboratorio", ruta: "/admin/laboratorio" },
];

const ANCHOS = [320, 375, 390];

test.describe("El panel se usa en móvil (sin scroll horizontal)", () => {
  test.beforeEach(async ({ page }) => {
    await simularPanel(page);
    await entrarComoCoordinacion(page);
  });

  for (const ancho of ANCHOS) {
    test(`ninguna pantalla desborda a ${ancho} px`, async ({ page }) => {
      await page.setViewportSize({ width: ancho, height: 800 });

      for (const pantalla of PANTALLAS) {
        await page.goto(pantalla.ruta);
        await page.waitForTimeout(300);

        const desbordan = await desbordesHorizontales(page, ancho);
        expect(
          desbordan,
          `Elementos que se salen del ancho en ${pantalla.nombre} a ${ancho} px`,
        ).toEqual([]);
      }
    });
  }

  test("el listado de espacios es la misma lista en el móvil y en el escritorio", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/admin/espacios");

    // Cada espacio es una fila desplegable de la lista, sin tabla aparte para el móvil.
    const lista = page.getByRole("list", { name: "Espacios" });
    const fila = lista.getByRole("listitem").filter({ hasText: "AULA-101" });
    await expect(fila).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);

    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(fila).toBeVisible();
  });

  test("el detalle y la ventana de edición caben en la pantalla del móvil", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto("/admin/espacios");

    const fila = page
      .getByRole("list", { name: "Espacios" })
      .getByRole("listitem")
      .filter({ hasText: "AULA-101" });
    await fila
      .getByRole("button", { name: "Ver la ficha de AULA-101" })
      .click();
    const ficha = page.getByRole("dialog", { name: /AULA-101/ });
    await expect(ficha).toBeVisible();
    const anchoFicha = await ficha.evaluate(
      (el) => el.getBoundingClientRect().width,
    );
    expect(anchoFicha).toBeLessThanOrEqual(320);

    // Desde la ficha se pasa a la edición.
    await ficha.getByRole("button", { name: "Editar espacio" }).click();
    const ventana = page.getByRole("dialog", { name: /Editar AULA-101/ });
    await expect(ventana).toBeVisible();
    const anchoVentana = await ventana.evaluate(
      (el) => el.getBoundingClientRect().width,
    );
    expect(anchoVentana).toBeLessThanOrEqual(320);
  });
});
