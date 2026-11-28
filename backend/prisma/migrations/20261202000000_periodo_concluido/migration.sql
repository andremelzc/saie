-- F-01 (auditoría): activar un periodo ya no cierra el anterior; lo deja «concluido» (solo
-- consulta, reversible mientras no se cierre). Solo agrega un valor al enum.
ALTER TYPE "EstadoPeriodo" ADD VALUE 'CONCLUIDO' BEFORE 'CERRADO';
