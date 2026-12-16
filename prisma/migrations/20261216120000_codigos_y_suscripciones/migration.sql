-- Códigos promocionales y suscripciones (base del cobro de Eli).
--
-- Aditiva y sin pérdida: dos tablas nuevas; no toca ninguna fila existente.
--
-- Lo que agrega:
--   codigos_promocionales: los genera el administrador de la plataforma
--     (/plataforma). Cada código sirve UNA vez: `plan` (por ahora sólo Equipo) y `meses` (1, 3, 6 o
--     12) es lo que se da al negocio que lo canjea. La duración vive en la base,
--     nunca se deduce del texto del código. `venceCanjeEn` es hasta cuándo se
--     puede canjear (7 días desde que se crea). Canjear y anular son excluyentes. `creadoPorEmail` y
--     `anuladoPorEmail` son la huella de quién lo hizo.
--   suscripciones: la suscripción pagada de un negocio, a lo más una. `estado`
--     (activa, pago-fallido, cancelada) y `periodoHasta` (hasta cuándo está
--     pagado) los actualiza el webhook de la pasarela. De la pasarela se guarda
--     sólo su id de suscripción: nunca una tarjeta.
--
-- El acceso del negocio = la prueba o el código (`negocios."pruebaTerminaEl"`,
-- que ya existe y el canje corre) O una suscripción al día. Esa regla vive en
-- lib/acceso.ts.
--
-- Orden de despliegue: ANTES de desplegar el código nuevo. El código viejo
-- sigue andando (no conoce las tablas). Crear tablas no bloquea nada existente.
-- Respaldo: no hace falta uno aparte (no reescribe ni borra filas).
--
-- Para deshacerla (sólo si ningún código se canjeó y nadie pagó):
--   DROP TABLE suscripciones, codigos_promocionales;
BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE TABLE "codigos_promocionales" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "etiqueta" TEXT NOT NULL,
    "plan" TEXT NOT NULL DEFAULT 'equipo',
    "meses" INTEGER NOT NULL,
    "venceCanjeEn" TIMESTAMP(3) NOT NULL,
    "creadoPorEmail" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "canjeadoPorId" TEXT,
    "canjeadoEn" TIMESTAMP(3),
    "anuladoEn" TIMESTAMP(3),
    "anuladoPorEmail" TEXT,

    CONSTRAINT "codigos_promocionales_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "codigos_promocionales_codigo_key" ON "codigos_promocionales"("codigo");
CREATE INDEX "codigos_promocionales_canjeadoPorId_idx" ON "codigos_promocionales"("canjeadoPorId");

ALTER TABLE "codigos_promocionales" ADD CONSTRAINT "codigos_promocionales_canjeadoPorId_fkey"
  FOREIGN KEY ("canjeadoPorId") REFERENCES "negocios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Por ahora los códigos sólo regalan el plan Equipo (decisión del dueño, 2026-12-16).
ALTER TABLE "codigos_promocionales" ADD CONSTRAINT "codigos_promocionales_plan_check" CHECK ("plan" = 'equipo');
ALTER TABLE "codigos_promocionales" ADD CONSTRAINT "codigos_promocionales_meses_check" CHECK ("meses" IN (1, 3, 6, 12));
ALTER TABLE "codigos_promocionales" ADD CONSTRAINT "codigos_promocionales_codigo_check" CHECK ("codigo" = upper("codigo") AND char_length("codigo") BETWEEN 8 AND 60);
-- Un negocio sólo aparece como canjeador si hay fecha de canje; y canjeado y anulado se excluyen.
ALTER TABLE "codigos_promocionales" ADD CONSTRAINT "codigos_promocionales_canje_check" CHECK ("canjeadoPorId" IS NULL OR "canjeadoEn" IS NOT NULL);
ALTER TABLE "codigos_promocionales" ADD CONSTRAINT "codigos_promocionales_excluyentes_check" CHECK (NOT ("canjeadoEn" IS NOT NULL AND "anuladoEn" IS NOT NULL));
ALTER TABLE "codigos_promocionales" ADD CONSTRAINT "codigos_promocionales_anulado_check" CHECK (("anuladoEn" IS NULL) = ("anuladoPorEmail" IS NULL));

CREATE TABLE "suscripciones" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "estado" TEXT NOT NULL,
    "proveedor" TEXT NOT NULL,
    "proveedorSuscripcionId" TEXT,
    "plan" TEXT NOT NULL,
    "personas" INTEGER NOT NULL,
    "periodoHasta" TIMESTAMP(3),
    "canceladaEn" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "suscripciones_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "suscripciones_businessId_key" ON "suscripciones"("businessId");
CREATE UNIQUE INDEX "suscripciones_proveedorSuscripcionId_key" ON "suscripciones"("proveedorSuscripcionId");

ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_businessId_fkey"
  FOREIGN KEY ("businessId") REFERENCES "negocios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_estado_check" CHECK ("estado" IN ('activa', 'pago-fallido', 'cancelada'));
ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_plan_check" CHECK ("plan" IN ('independiente', 'equipo'));
ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_personas_check" CHECK ("personas" BETWEEN 1 AND 200);
ALTER TABLE "suscripciones" ADD CONSTRAINT "suscripciones_proveedor_check" CHECK ("proveedor" IN ('mercadopago'));

COMMIT;
