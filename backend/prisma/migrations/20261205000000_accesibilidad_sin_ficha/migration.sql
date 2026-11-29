-- ES-06 (auditoría): la ficha médica se elimina. Su único propósito era saber si el alumno
-- necesita aulas en el piso 1.
--
-- ATENCIÓN: borra sin vuelta atrás el tipo de sangre, las alergias, la condición especial y el
-- contacto de emergencia de todos los alumnos. La condición de accesibilidad aprobada se copia
-- antes a `alumnos` (como ya está en `docentes`).

ALTER TABLE "alumnos"
  ADD COLUMN "condicion_accesible" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "condicion_accesible_hasta" DATE;

UPDATE "alumnos" AS a
SET "condicion_accesible" = f."condicion_accesible",
    "condicion_accesible_hasta" = f."condicion_accesible_hasta"
FROM "fichas_medicas" AS f
WHERE f."alumno_id" = a."id";

DROP TABLE "fichas_medicas";

-- ES-07: comentario opcional de quien pide el piso 1 (sin pedir diagnóstico).
ALTER TABLE "solicitudes_accesibilidad" ADD COLUMN "comentario" TEXT;
