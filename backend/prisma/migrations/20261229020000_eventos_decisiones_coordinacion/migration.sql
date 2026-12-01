-- L-05: el Historial registra las importaciones (y su «Deshacer») y cada decisión de Coordinación.
ALTER TYPE "TipoEventoAuditoria" ADD VALUE 'IMPORTACION';
ALTER TYPE "TipoEventoAuditoria" ADD VALUE 'IMPORTACION_DESHECHA';
ALTER TYPE "TipoEventoAuditoria" ADD VALUE 'DECISION_PISO_1';
ALTER TYPE "TipoEventoAuditoria" ADD VALUE 'DECISION_SOFTWARE';
ALTER TYPE "TipoEventoAuditoria" ADD VALUE 'DECISION_TIPO_AULA';
ALTER TYPE "TipoEventoAuditoria" ADD VALUE 'DECISION_CLASE_EN_FECHA';
ALTER TYPE "TipoEventoAuditoria" ADD VALUE 'DECISION_INSTALACION';
ALTER TYPE "TipoEventoAuditoria" ADD VALUE 'ASIGNACION_MANUAL';
