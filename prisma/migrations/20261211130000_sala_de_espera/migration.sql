-- Sala de espera por profesional: una pantalla de sólo lectura para el
-- televisor del local, con una columna por profesional. Cada persona que llega
-- se ASIGNA a un profesional (la recepcionista lo elige, o queda con "Próximo
-- turno más rápido": quien tenga hora libre antes). Dos columnas nuevas:
--
-- (a) `atenciones."esperaConId"`: con qué profesional espera la atención. NULL
--     = sin asignar (columna "Próximo turno"): las reservas sin profesional y
--     toda atención anterior a esta migración. FK SIMPLE a `miembros_negocio(id)`
--     con ON DELETE SET NULL: una FK compuesta (id, "businessId") con SET NULL
--     anularía también `atenciones."businessId"`, que es NOT NULL. Como la FK
--     simple no ata el negocio, lo hace el trigger `atenciones_espera_mismo_negocio`
--     (abajo): rechaza un profesional de otro negocio, igual que
--     `atencion_servicios_mismo_negocio` con el de una línea. La aplicación
--     además lo valida (404/400) antes de escribir.
--
-- (b) `negocios."salaTokenHash"`: el sha256 del token del enlace de sólo lectura
--     que la dueña pone en el televisor (`/sala/[slug]/[token]`). Sólo el hash:
--     el token en claro se muestra una vez, al generarlo. UNIQUE (los NULL no
--     chocan). NULL = el enlace está apagado.
--
-- Aditiva y sin pérdida: dos columnas nullable sin default y sin relleno, un
-- índice único (sobre una columna toda en NULL) y un trigger. Postgres no
-- reescribe `atenciones` ni `negocios`.
--
-- Orden de despliegue: ANTES de desplegar el código nuevo. El código viejo
-- sigue andando con las columnas puestas (no las lee ni las escribe). El nuevo
-- NO anda sin ellas: el Tablero lee `esperaConId` y la sala lee `salaTokenHash`.
--
-- Bloqueos: ADD COLUMN sin default y CREATE TRIGGER sólo toman un candado
-- breve sobre el catálogo; el índice único se arma sobre una columna vacía de
-- valores. Si el candado no llega en 5 segundos, falla entera sin dejar nada a
-- medias y se reintenta. No hace falta un respaldo aparte (no borra ni reescribe filas).
--
-- Cómo deshacerla (sólo si hace falta; antes hay que desplegar el código
-- anterior, que no usa nada de esto):
--   BEGIN;
--   DROP TRIGGER IF EXISTS atenciones_espera_mismo_negocio ON "atenciones";
--   DROP FUNCTION IF EXISTS atenciones_espera_mismo_negocio();
--   ALTER TABLE "atenciones" DROP COLUMN "esperaConId";
--   DROP INDEX IF EXISTS "negocios_salaTokenHash_key";
--   ALTER TABLE "negocios" DROP COLUMN "salaTokenHash";
--   COMMIT;
-- Se pierde sólo la asignación de las atenciones en espera de hoy y los
-- enlaces de la sala (la dueña genera uno nuevo).
BEGIN;

SET LOCAL lock_timeout = '5s';

-- AlterTable
ALTER TABLE "atenciones" ADD COLUMN     "esperaConId" TEXT;

-- AlterTable
ALTER TABLE "negocios" ADD COLUMN     "salaTokenHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "negocios_salaTokenHash_key" ON "negocios"("salaTokenHash");

-- AddForeignKey: SET NULL si sacan al profesional del negocio (no se borra la
-- atención, sólo queda sin asignar). FK simple a propósito (ver arriba).
ALTER TABLE "atenciones" ADD CONSTRAINT "atenciones_esperaConId_fkey" FOREIGN KEY ("esperaConId") REFERENCES "miembros_negocio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Un profesional de otro negocio no puede ser el de una atención: la FK simple
-- no lo impide. Sólo juzga cuando `esperaConId` se escribe con un valor (el
-- NULL que pone el SET NULL al sacar a alguien no se revisa).
CREATE FUNCTION atenciones_espera_mismo_negocio() RETURNS trigger AS $$
BEGIN
  IF NEW."esperaConId" IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW."esperaConId" IS DISTINCT FROM OLD."esperaConId")
     AND NOT EXISTS (
       SELECT 1 FROM "miembros_negocio" m
       WHERE m."id" = NEW."esperaConId" AND m."businessId" = NEW."businessId"
     )
  THEN
    RAISE EXCEPTION 'atenciones %: el profesional de la espera es de otro negocio', NEW."id"
      USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER atenciones_espera_mismo_negocio
  BEFORE INSERT OR UPDATE OF "esperaConId" ON "atenciones"
  FOR EACH ROW EXECUTE FUNCTION atenciones_espera_mismo_negocio();

COMMIT;
