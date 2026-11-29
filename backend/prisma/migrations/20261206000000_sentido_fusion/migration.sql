-- DO-11 (auditoría): el cambio de tipo de aula también en sentido inverso («dictar todo en aula
-- teórica»). Las solicitudes que ya existen quedan como A_LABORATORIO sin tocar datos.
CREATE TYPE "SentidoFusion" AS ENUM ('A_LABORATORIO', 'A_TEORIA');

ALTER TABLE "solicitudes_fusion_laboratorio"
  ADD COLUMN "sentido" "SentidoFusion" NOT NULL DEFAULT 'A_LABORATORIO';
