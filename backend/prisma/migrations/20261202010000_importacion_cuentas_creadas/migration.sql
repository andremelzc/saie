-- F-04 (auditoría): cuántas cuentas creó cada importación. Sus credenciales iniciales se
-- entregan una sola vez al terminar; aquí queda solo la cifra. Columna nueva con valor por defecto.
ALTER TABLE "importaciones" ADD COLUMN "cuentas_creadas" INTEGER NOT NULL DEFAULT 0;
