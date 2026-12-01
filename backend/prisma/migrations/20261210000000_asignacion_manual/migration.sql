-- B-02 (auditoría): asignaciones fijadas a mano por Coordinación, con su motivo.
CREATE TYPE "OrigenAsignacion" AS ENUM ('MOTOR', 'MANUAL');

ALTER TABLE "asignaciones"
  ADD COLUMN "origen" "OrigenAsignacion" NOT NULL DEFAULT 'MOTOR',
  ADD COLUMN "motivo_manual" TEXT;
