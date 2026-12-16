import type { Prisma } from "@prisma/client"

/**
 * (servidor) ¿Puede un negocio mandar WhatsApp pagado por Eli? Cada plantilla
 * la paga Eli, y crear un negocio de prueba no cuesta nada: sin esto, cualquiera
 * abría un negocio, reservaba en él con el celular de otra persona y Eli le
 * mandaba a esa persona un WhatsApp con el texto que eligió quien abrió el
 * negocio. Hacen falta las dos:
 *
 * 1. La DUEÑA del negocio confirmó su correo (`User.emailVerificadoEn`).
 * 2. El negocio tiene acceso hoy: está dentro de la prueba
 *    (`pruebaTerminaEl` > ahora) o tiene una suscripción `activa` con
 *    `periodoHasta` > ahora.
 *
 * Todo se lee de la base por el negocio de la cita; quien llama no pasa nada
 * de esto. Falla cerrado: un dato que falta o no se entiende es "no".
 *
 * TODO unificar con lib/acceso.ts: esta regla es más estricta a propósito
 * (sin gracia de pago, sin gracia inicial y sin mirar si el cobro está
 * encendido: WhatsApp cuesta plata aunque Eli no cobre), pero lo de "prueba
 * vigente" y "suscripción vigente" debería salir de un solo lugar. No se
 * importa todavía porque ese módulo se está escribiendo en paralelo.
 */

export type ImpedimentoDeWhatsapp = "correo-sin-verificar" | "sin-acceso"

/** Lo que se lee del negocio para decidirlo (y su plan, para la cuota). */
export const SELECCION_PARA_WHATSAPP = {
  plan: true,
  pruebaTerminaEl: true,
  user: { select: { emailVerificadoEn: true } },
  suscripcion: { select: { estado: true, periodoHasta: true } },
} satisfies Prisma.BusinessSelect

export interface NegocioParaElegibilidad {
  pruebaTerminaEl?: Date | null
  user?: { emailVerificadoEn?: Date | null } | null
  suscripcion?: { estado?: string | null; periodoHasta?: Date | null } | null
}

const esFecha = (valor: unknown): valor is Date => valor instanceof Date && !Number.isNaN(valor.getTime())

/** `null` si puede mandar; si no, por qué. Puro. */
export function impedimentoParaWhatsapp(negocio: NegocioParaElegibilidad | null | undefined, ahora: Date): ImpedimentoDeWhatsapp | null {
  if (!negocio || !esFecha(negocio.user?.emailVerificadoEn)) return "correo-sin-verificar"
  const enPrueba = esFecha(negocio.pruebaTerminaEl) && negocio.pruebaTerminaEl.getTime() > ahora.getTime()
  const suscripcion = negocio.suscripcion
  const suscrito =
    suscripcion?.estado === "activa" && esFecha(suscripcion.periodoHasta) && suscripcion.periodoHasta.getTime() > ahora.getTime()
  return enPrueba || suscrito ? null : "sin-acceso"
}
