-- §8.7 (auditoría): ciclo y créditos del curso.
ALTER TABLE "cursos"
  ADD COLUMN "ciclo" INTEGER,
  ADD COLUMN "creditos" INTEGER;

-- DA-01 / DA-05 (auditoría): modo y origen de cada importación, y detalle del lote para deshacer.
CREATE TYPE "ModoImportacion" AS ENUM ('AGREGAR', 'SINCRONIZAR');
CREATE TYPE "OrigenImportacion" AS ENUM ('CSV', 'XLSX', 'TEXTO', 'JSON');

CREATE TABLE "lotes_importacion" (
  "id" TEXT NOT NULL,
  "importacion_id" TEXT NOT NULL,
  "modo" "ModoImportacion" NOT NULL DEFAULT 'AGREGAR',
  "origen" "OrigenImportacion" NOT NULL DEFAULT 'CSV',
  "nombre_archivo" TEXT,
  "periodo" TEXT,
  "resumen" JSONB NOT NULL DEFAULT '{}',
  "errores" JSONB NOT NULL DEFAULT '[]',
  "cambios" JSONB NOT NULL DEFAULT '[]',
  "deshecho_en" TIMESTAMP(3),
  "deshecho_por" TEXT,
  "deshacer_omitidos" JSONB,
  CONSTRAINT "lotes_importacion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "lotes_importacion_importacion_id_key" ON "lotes_importacion"("importacion_id");

ALTER TABLE "lotes_importacion"
  ADD CONSTRAINT "lotes_importacion_importacion_id_fkey"
  FOREIGN KEY ("importacion_id") REFERENCES "importaciones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- §8.6 B (auditoría): correspondencia de columnas del Excel, recordada por tipo de archivo.
CREATE TABLE "mapeos_columnas_importacion" (
  "tipo" "TipoArchivoImportacion" NOT NULL,
  "columnas" JSONB NOT NULL,
  "actualizado_en" TIMESTAMP(3) NOT NULL,
  "actualizado_por" TEXT,
  CONSTRAINT "mapeos_columnas_importacion_pkey" PRIMARY KEY ("tipo")
);
