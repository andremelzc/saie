import { ErrorRequestHandler } from 'express';

/**
 * F-13: los errores al leer el cuerpo (JSON mal formado, cuerpo demasiado grande) son del cliente.
 * Sin este manejador, `body-parser` los deja pasar al manejador global y responden 500.
 *
 * Se registra después de los parsers. `limite` solo se usa en el mensaje del 413.
 */
export function crearErrorDeCuerpo(limite: string): ErrorRequestHandler {
  return (err, _req, res, next) => {
    const status = typeof err?.status === 'number' ? err.status : null;
    if (status === 400 || status === 413) {
      res.status(status).json({
        success: false,
        message:
          status === 413
            ? `El cuerpo de la solicitud supera el máximo de ${limite}`
            : 'El cuerpo no es un JSON válido',
      });
      return;
    }
    next(err);
  };
}
