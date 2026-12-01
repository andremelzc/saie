-- ES-05 (auditoría): código de un solo uso para vincular Telegram. Tabla nueva; no toca datos.
CREATE TABLE "codigos_vinculacion_telegram" (
    "id" TEXT NOT NULL,
    "alumno_id" TEXT NOT NULL,
    "codigo_hash" TEXT NOT NULL,
    "vence_en" TIMESTAMP(3) NOT NULL,
    "creado_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "codigos_vinculacion_telegram_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "codigos_vinculacion_telegram_alumno_id_key" ON "codigos_vinculacion_telegram"("alumno_id");
CREATE UNIQUE INDEX "codigos_vinculacion_telegram_codigo_hash_key" ON "codigos_vinculacion_telegram"("codigo_hash");

ALTER TABLE "codigos_vinculacion_telegram" ADD CONSTRAINT "codigos_vinculacion_telegram_alumno_id_fkey" FOREIGN KEY ("alumno_id") REFERENCES "alumnos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
