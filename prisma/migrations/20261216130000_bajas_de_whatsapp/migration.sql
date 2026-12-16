-- La baja durable de WhatsApp: los números que respondieron "BAJA".
--
-- Aditiva y sin pérdida: una tabla nueva; no toca ninguna fila existente.
--
-- Lo que agrega:
--   bajas_de_whatsapp: un número por fila (único), el que pidió no recibir más
--     WhatsApp de Eli, de ningún negocio. Antes de mandar cualquier plantilla se
--     consulta esta tabla: así una reserva nueva con otro nombre, la ficha del
--     panel o la importación, que vuelven a marcar el consentimiento, no le
--     vuelven a escribir. Responder "ALTA" desde ese número borra su fila.
--
--     `telefono` va EN CLARO, normalizado a E.164 (`+56912345678`), y a
--     propósito: un hash con el app secret de WhatsApp se perdería al rotar esa
--     llave, y la persona volvería a recibir los mensajes que pidió no recibir.
--     El número ya está guardado en `clientes."phone"`; guardarlo aquí es lo
--     necesario para respetar su pedido. No guarda nada más (ni nombre, ni
--     negocio, ni el texto del mensaje).
--
-- Orden de despliegue: ANTES de desplegar el código nuevo. El código viejo
-- sigue andando (no conoce la tabla). El nuevo NO anda sin ella: cada envío por
-- WhatsApp la consulta (si no existe, el envío falla y no sale, que es el lado
-- seguro; el correo sigue saliendo).
--
-- Bloqueos: crear una tabla no bloquea nada existente. Si un candado no llega en
-- 5 segundos, falla entera sin dejar nada a medias.
-- Respaldo: no hace falta uno aparte (no reescribe ni borra filas).
--
-- Para deshacerla (con el código viejo desplegado; se pierde la lista de quienes
-- pidieron la baja, que entonces sólo queda en sus fichas sin consentimiento):
--   DROP TABLE "bajas_de_whatsapp";
BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE TABLE "bajas_de_whatsapp" (
    "id" TEXT NOT NULL,
    "telefono" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bajas_de_whatsapp_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "bajas_de_whatsapp_telefono_key" ON "bajas_de_whatsapp"("telefono");

-- E.164: un "+" y de 8 a 15 dígitos, nada más (ni espacios ni guiones).
ALTER TABLE "bajas_de_whatsapp" ADD CONSTRAINT "bajas_de_whatsapp_telefono_check" CHECK ("telefono" ~ '^\+[0-9]{8,15}$');

COMMIT;
