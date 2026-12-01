-- C-04 (auditoría): categorías nuevas del catálogo de software. Van en su propia migración:
-- PostgreSQL no deja usar un valor nuevo del enum en la misma transacción que lo agrega.
ALTER TYPE "CategoriaSoftware" ADD VALUE IF NOT EXISTS 'DISENO_MODELADO';
ALTER TYPE "CategoriaSoftware" ADD VALUE IF NOT EXISTS 'DATOS_ANALITICA';
ALTER TYPE "CategoriaSoftware" ADD VALUE IF NOT EXISTS 'HERRAMIENTAS_DESARROLLO';
ALTER TYPE "CategoriaSoftware" ADD VALUE IF NOT EXISTS 'VIRTUALIZACION';
ALTER TYPE "CategoriaSoftware" ADD VALUE IF NOT EXISTS 'NAVEGADOR';
ALTER TYPE "CategoriaSoftware" ADD VALUE IF NOT EXISTS 'GESTION_PROYECTOS';
ALTER TYPE "CategoriaSoftware" ADD VALUE IF NOT EXISTS 'AUTOMATIZACION';
