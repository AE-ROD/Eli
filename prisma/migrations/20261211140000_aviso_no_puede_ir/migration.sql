-- Aviso "No puedo ir" de la clienta (respuesta por WhatsApp al recordatorio).
--
-- Aditiva y sin pérdida: una columna nullable. No reescribe ninguna fila.
--
-- Lo que agrega:
--   citas."avisoNoPuedeIrEn": cuándo la clienta avisó, con el botón "No puedo
--     ir" del recordatorio, que no puede ir a su hora. NULL = no avisó. No
--     cancela ni cambia el `status` de la cita: el negocio decide si la
--     cancela o la mantiene. Es independiente de `confirmadaPorClienteEn`: la
--     última respuesta de la clienta gana y borra la otra. Reagendar o
--     cancelar la cita también la borra. Además es el candado del correo que
--     avisa al negocio (se manda una sola vez por aviso).
--
-- Orden de despliegue: ANTES de desplegar el código nuevo. El código viejo
-- sigue andando (no lee la columna).
--
-- Bloqueos: `ADD COLUMN` sin default es sólo catálogo (instantáneo). Si un
-- candado no llega en 5 segundos, falla entera sin dejar nada a medias.
-- Respaldo: no hace falta uno aparte (no reescribe ni borra filas).
--
-- Para deshacerla (con el código viejo desplegado; se pierde quién avisó):
--   ALTER TABLE "citas" DROP COLUMN "avisoNoPuedeIrEn";
BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE "citas" ADD COLUMN "avisoNoPuedeIrEn" TIMESTAMP(3);

COMMIT;
