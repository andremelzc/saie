import { z } from 'zod';

// F-14: se configura una sola vez, al arrancar la API. Cada campo obligatorio lleva además su
// propio mensaje; esto cubre el resto para que ningún 400 salga en inglés.
z.config(z.locales.es());
