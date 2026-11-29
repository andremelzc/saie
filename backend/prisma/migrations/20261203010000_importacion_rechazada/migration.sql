-- IM-06: un archivo que la validación rechaza no guarda ninguna fila y se registra como RECHAZADA,
-- distinto de una carga que falló a medias (CON_ERRORES).
ALTER TYPE "ResultadoImportacion" ADD VALUE 'RECHAZADA';
