-- E-04: desactivar y reactivar el acceso de una cuenta sin borrar sus datos.
ALTER TABLE "cuentas" ADD COLUMN "activa" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "fecha_baja" TIMESTAMP(3),
ADD COLUMN "motivo_baja" TEXT,
ADD COLUMN "baja_por_id" TEXT;
