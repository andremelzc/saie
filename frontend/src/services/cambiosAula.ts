import api from './api';
import type { CambioAulaDocenteDTO } from '../types/docente';

/** AC-07 — GET /v1/estudiante/cambios-aula: sus secciones que cambiaron de aula hace poco. */
export async function obtenerCambiosAula(): Promise<CambioAulaDocenteDTO[]> {
  const { data } = await api.get<{ success: boolean; data: CambioAulaDocenteDTO[] }>(
    '/v1/estudiante/cambios-aula',
  );
  return data.data;
}
