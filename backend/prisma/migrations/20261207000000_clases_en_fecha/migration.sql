-- DO-12 (auditoría): clases de un solo día (cambiar el aula una fecha, o recuperar una clase).

CREATE TYPE "EstadoClaseEnFecha" AS ENUM ('PENDIENTE', 'APROBADA', 'RECHAZADA', 'RETIRADA', 'ANULADA');

CREATE TABLE "clases_en_fecha" (
    "id" TEXT NOT NULL,
    "seccion_id" TEXT NOT NULL,
    "horario_id" TEXT,
    "fecha" DATE NOT NULL,
    "hora_inicio" TEXT,
    "hora_fin" TEXT,
    "motivo" TEXT NOT NULL,
    "estado" "EstadoClaseEnFecha" NOT NULL DEFAULT 'PENDIENTE',
    "docente_id" TEXT,
    "creada_por_id" TEXT,
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resuelta_por_id" TEXT,
    "fecha_resolucion" TIMESTAMP(3),
    "motivo_rechazo" TEXT,
    "sin_aula" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "clases_en_fecha_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "clases_en_fecha_espacios" (
    "clase_en_fecha_id" TEXT NOT NULL,
    "espacio_id" TEXT NOT NULL,

    CONSTRAINT "clases_en_fecha_espacios_pkey" PRIMARY KEY ("clase_en_fecha_id","espacio_id")
);

CREATE INDEX "clases_en_fecha_fecha_idx" ON "clases_en_fecha"("fecha");
CREATE INDEX "clases_en_fecha_seccion_id_idx" ON "clases_en_fecha"("seccion_id");

ALTER TABLE "clases_en_fecha" ADD CONSTRAINT "clases_en_fecha_seccion_id_fkey" FOREIGN KEY ("seccion_id") REFERENCES "secciones"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "clases_en_fecha" ADD CONSTRAINT "clases_en_fecha_horario_id_fkey" FOREIGN KEY ("horario_id") REFERENCES "horarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "clases_en_fecha" ADD CONSTRAINT "clases_en_fecha_docente_id_fkey" FOREIGN KEY ("docente_id") REFERENCES "docentes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "clases_en_fecha" ADD CONSTRAINT "clases_en_fecha_creada_por_id_fkey" FOREIGN KEY ("creada_por_id") REFERENCES "cuentas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "clases_en_fecha" ADD CONSTRAINT "clases_en_fecha_resuelta_por_id_fkey" FOREIGN KEY ("resuelta_por_id") REFERENCES "cuentas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "clases_en_fecha_espacios" ADD CONSTRAINT "clases_en_fecha_espacios_clase_en_fecha_id_fkey" FOREIGN KEY ("clase_en_fecha_id") REFERENCES "clases_en_fecha"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "clases_en_fecha_espacios" ADD CONSTRAINT "clases_en_fecha_espacios_espacio_id_fkey" FOREIGN KEY ("espacio_id") REFERENCES "espacios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Como en `habilitar_rls`: sin políticas, la API REST de Supabase no lee estas tablas.
ALTER TABLE "clases_en_fecha" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "clases_en_fecha_espacios" ENABLE ROW LEVEL SECURITY;
