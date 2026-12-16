import type { Prisma } from "@prisma/client"
import { accesoDelNegocio } from "@/lib/acceso"

/**
 * (servidor) ¿Puede un negocio mandar WhatsApp pagado por Eli? Cada plantilla
 * la paga Eli, y crear un negocio de prueba no cuesta nada: sin esto, cualquiera
 * abría un negocio, reservaba en él con el celular de otra persona y Eli le
 * mandaba a esa persona un WhatsApp con el texto que eligió quien abrió el
 * negocio. Hacen falta las dos:
 *
 * 1. La DUEÑA del negocio confirmó su correo (`User.emailVerificadoEn`).
 * 2. El negocio tiene acceso hoy, con la MISMA regla que el resto de Eli
 *    (`accesoDelNegocio` de `lib/acceso.ts`): prueba o código vigente,
 *    suscripción activa (con su margen de renovación), pago fallido dentro de
 *    la gracia, cancelada hasta lo pagado, gracia inicial; y con el cobro
 *    APAGADO (`COBRO_ACTIVO_DESDE` vacía) todos tienen acceso. Una sola regla:
 *    lo que Eli deja usar, deja mandar.
 *
 * Con acceso siguen valiendo los otros frenos (la cuota del plan, los topes
 * por número y de la plataforma: `lib/whatsapp-cuotas.ts`, `lib/whatsapp-topes.ts`).
 *
 * Todo se lee de la base por el negocio de la cita (`SELECCION_PARA_WHATSAPP`);
 * quien llama no pasa nada de esto. Falla cerrado: un dato que falta o no se
 * entiende es "no" (sin la fecha de la prueba, la prueba no cuenta; sin la de
 * creación, no hay gracia inicial).
 */

export type ImpedimentoDeWhatsapp = "correo-sin-verificar" | "sin-acceso"

/** Lo que se lee del negocio para decidirlo (y su plan, para la cuota): lo mismo que pide `lib/acceso.ts`. */
export const SELECCION_PARA_WHATSAPP = {
  plan: true,
  createdAt: true,
  pruebaTerminaEl: true,
  user: { select: { emailVerificadoEn: true } },
  suscripcion: { select: { estado: true, periodoHasta: true } },
  // Sólo si canjeó alguno: cambia el motivo del acceso, no si lo tiene.
  codigosCanjeados: { select: { id: true }, take: 1 },
} satisfies Prisma.BusinessSelect

export interface NegocioParaElegibilidad {
  createdAt?: Date | null
  pruebaTerminaEl?: Date | null
  user?: { emailVerificadoEn?: Date | null } | null
  suscripcion?: { estado?: string | null; periodoHasta?: Date | null } | null
  codigosCanjeados?: readonly unknown[] | null
}

const esFecha = (valor: unknown): valor is Date => valor instanceof Date && !Number.isNaN(valor.getTime())

/** Un instante que ya pasó siempre: una prueba sin fecha no da acceso. */
const HACE_MUCHO = new Date(0)
/** Un instante que nunca llega: un negocio sin fecha de creación no "existía antes del cobro". */
const NUNCA = new Date(8.64e15)

/**
 * `null` si puede mandar; si no, por qué. Puro: `cobroDesde` es
 * `cobroActivoDesde()` (`null` = el cobro está apagado), lo pasa quien llama.
 */
export function impedimentoParaWhatsapp(
  negocio: NegocioParaElegibilidad | null | undefined,
  ahora: Date,
  cobroDesde: Date | null
): ImpedimentoDeWhatsapp | null {
  if (!negocio || !esFecha(negocio.user?.emailVerificadoEn)) return "correo-sin-verificar"
  const suscripcion = negocio.suscripcion
  const acceso = accesoDelNegocio({
    pruebaTerminaEl: esFecha(negocio.pruebaTerminaEl) ? negocio.pruebaTerminaEl : HACE_MUCHO,
    suscripcion:
      suscripcion && typeof suscripcion.estado === "string"
        ? { estado: suscripcion.estado, periodoHasta: esFecha(suscripcion.periodoHasta) ? suscripcion.periodoHasta : null }
        : null,
    creadoEl: esFecha(negocio.createdAt) ? negocio.createdAt : NUNCA,
    ahora,
    cobroDesde: esFecha(cobroDesde) ? cobroDesde : null,
    codigoCanjeado: (negocio.codigosCanjeados?.length ?? 0) > 0,
  })
  return acceso.tiene ? null : "sin-acceso"
}
