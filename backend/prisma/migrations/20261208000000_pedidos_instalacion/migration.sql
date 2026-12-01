-- B-01 (auditoría): Coordinación pide a Jefatura instalar software en un laboratorio para una
-- sección en revisión.

-- CreateEnum
CREATE TYPE "EstadoPedidoInstalacion" AS ENUM ('PENDIENTE', 'ATENDIDO', 'ANULADO');

-- CreateTable
CREATE TABLE "pedidos_instalacion" (
    "id" TEXT NOT NULL,
    "seccion_id" TEXT NOT NULL,
    "espacio_id" TEXT NOT NULL,
    "software_ids" TEXT[],
    "fecha_limite" DATE,
    "nota" TEXT,
    "estado" "EstadoPedidoInstalacion" NOT NULL DEFAULT 'PENDIENTE',
    "creado_por_id" TEXT,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fecha_atencion" TIMESTAMP(3),

    CONSTRAINT "pedidos_instalacion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pedidos_instalacion_estado_idx" ON "pedidos_instalacion"("estado");

-- CreateIndex
CREATE INDEX "pedidos_instalacion_espacio_id_idx" ON "pedidos_instalacion"("espacio_id");

-- AddForeignKey
ALTER TABLE "pedidos_instalacion" ADD CONSTRAINT "pedidos_instalacion_seccion_id_fkey" FOREIGN KEY ("seccion_id") REFERENCES "secciones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedidos_instalacion" ADD CONSTRAINT "pedidos_instalacion_espacio_id_fkey" FOREIGN KEY ("espacio_id") REFERENCES "espacios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedidos_instalacion" ADD CONSTRAINT "pedidos_instalacion_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "cuentas"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Como en `habilitar_rls`: sin políticas, la API REST de Supabase no lee esta tabla.
ALTER TABLE "pedidos_instalacion" ENABLE ROW LEVEL SECURITY;
