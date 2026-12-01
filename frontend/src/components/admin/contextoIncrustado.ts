import { createContext } from 'react';

/**
 * J-06: una pantalla del panel (Incidencias, Alertas) mostrada como pestaña dentro de otra
 * (“Pendientes”). Con `true`, `LayoutAdmin` deja solo el contenido y sus acciones: la cabecera, el
 * menú y el título ya los pone la pantalla que la contiene.
 */
export const ContextoIncrustado = createContext(false);
