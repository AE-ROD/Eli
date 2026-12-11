-- Confirmar la hora y recordatorios por WhatsApp.
--
-- Aditiva y sin pérdida: una columna nullable y dos valores más en un CHECK.
-- No reescribe ninguna fila.
--
-- Lo que agrega:
--   citas."confirmadaPorClienteEn": cuándo la clienta confirmó que va a ir, con
--     el botón "Confirmar mi hora" (página de su cita, enlace del recordatorio o
--     respuesta por WhatsApp). NULL = no confirmó. No cambia el `status` de la
--     cita: "confirmada" sigue siendo que el NEGOCIO la confirmó; esto es la
--     confirmación de la clienta, y la agenda las muestra aparte.
--   envios_a_clientes_tipo_check: suma 'recordatorio' y 'confirmacion-de-reserva'
--     (mensajes de servicio, por WhatsApp o correo). El registro de envíos es
--     también la cuenta de mensajes del mes de cada negocio.
--
-- Orden de despliegue: ANTES de desplegar el código nuevo. El código viejo sigue
-- andando (no lee la columna ni escribe los tipos nuevos).
--
-- Bloqueos: `ADD COLUMN` sin default es sólo catálogo (instantáneo). El CHECK se
-- reemplaza como NOT VALID y se valida aparte, sin frenar escrituras. Si un
-- candado no llega en 5 segundos, falla entera sin dejar nada a medias.
-- Respaldo: no hace falta uno aparte (no reescribe ni borra filas).
--
-- Para deshacerla: ALTER TABLE "citas" DROP COLUMN "confirmadaPorClienteEn"; y
-- volver el CHECK a los cuatro tipos de antes (sólo si ningún envío usa los dos
-- nuevos).
BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE "citas" ADD COLUMN "confirmadaPorClienteEn" TIMESTAMP(3);

ALTER TABLE "envios_a_clientes" DROP CONSTRAINT "envios_a_clientes_tipo_check";
ALTER TABLE "envios_a_clientes" ADD CONSTRAINT "envios_a_clientes_tipo_check"
  CHECK ("tipo" IN ('lista-de-espera', 'te-toca', 'resena', 'contacto-manual', 'recordatorio', 'confirmacion-de-reserva')) NOT VALID;

COMMIT;

-- Fuera de la transacción: valida el CHECK leyendo la tabla, sin frenar escrituras.
ALTER TABLE "envios_a_clientes" VALIDATE CONSTRAINT "envios_a_clientes_tipo_check";
