-- IM-07: el correo identifica al alumno. Se normaliza a minúsculas (como lo guardan ahora el alta
-- y la importación) y no puede repetirse.
UPDATE "alumnos" SET "correo" = lower(trim("correo")) WHERE "correo" <> lower(trim("correo"));

CREATE UNIQUE INDEX "alumnos_correo_key" ON "alumnos"("correo");
