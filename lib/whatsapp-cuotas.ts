import type { Prisma } from "@prisma/client"
import { planConocido, type PlanId } from "@/lib/planes"
import { fechaYMinutosEn, rangoDelDiaEn, zonaDelNegocio } from "@/lib/zona-horaria"

/**
 * (servidor) Cuántos mensajes de WhatsApp incluye cada plan al mes. Cada
 * mensaje de plantilla lo paga Eli, así que hay un tope por negocio. Al
 * agotarse, WhatsApp deja de salir; el correo sigue como siempre.
 *
 * Los números son del dueño y se revisan: cambiarlos acá alcanza (la tarjeta
 * del panel y el envío leen de este mismo lugar).
 */
export const MENSAJES_INCLUIDOS_POR_PLAN: Record<PlanId, number> = {
  independiente: 60,
  equipo: 200,
}

/**
 * Mensajes de plantilla que puede recibir UN mismo número en 24 horas,
 * sumando todos los negocios (`whatsappPorTelefono` en `lib/rate-limit.ts`).
 * Quien reserva escribe el teléfono y marca la casilla sin que nadie compruebe
 * que el número es suyo: con este tope, una reserva con el celular de otra
 * persona le manda a lo más unos pocos mensajes al día, nunca una ráfaga.
 */
export const TOPE_DE_WHATSAPP_POR_TELEFONO = 3

/**
 * Mensajes de plantilla de toda la plataforma en 24 horas (`whatsappGlobal`
 * en `lib/rate-limit.ts`): el techo de lo que un abuso puede gastar en un día,
 * aunque reparta los envíos entre muchos negocios y números.
 */
export const TOPE_DIARIO_DE_WHATSAPP = 2000

/**
 * Lo incluido en el plan. Un plan que falta o no se conoce no incluye nada
 * (falla cerrado: es plata de Eli).
 */
export function mensajesIncluidos(plan: unknown): number {
  const conocido = planConocido(plan)
  return conocido ? MENSAJES_INCLUIDOS_POR_PLAN[conocido] : 0
}

/** Los envíos que cuentan para la cuota: las plantillas, no las respuestas gratis de "No puedo ir". */
const ES_RESPUESTA_GRATIS = (referencia: string) => referencia.endsWith(":no-voy")

type Db = Pick<Prisma.TransactionClient, "envioAClientes" | "business">

/** El primer día del mes siguiente a "AAAA-MM". */
function mesSiguiente(mes: string): string {
  const [año, numero] = mes.split("-").map(Number)
  return numero === 12 ? `${año + 1}-01-01` : `${año}-${String(numero + 1).padStart(2, "0")}-01`
}

/**
 * Cuántos mensajes de WhatsApp salieron este mes (calendario, en la zona del
 * negocio): las filas de `envios_a_clientes` con canal "whatsapp". Esa fila se
 * escribe ANTES de mandar y se borra si falla, así que es a la vez el candado
 * contra duplicados y la cuenta. `zona` se lee del negocio si no se pasa.
 */
export async function mensajesDelMes(
  db: Db,
  businessId: string,
  ahora: Date = new Date(),
  zona?: string | null
): Promise<number> {
  let zonaGuardada = zona
  if (zonaGuardada === undefined) {
    zonaGuardada = (await db.business.findFirst({ where: { id: businessId }, select: { timezone: true } }))?.timezone
  }
  const z = zonaDelNegocio(zonaGuardada)
  const mes = fechaYMinutosEn(ahora, z).fecha.slice(0, 7)
  const desde = rangoDelDiaEn(`${mes}-01`, z).desde
  const hasta = rangoDelDiaEn(mesSiguiente(mes), z).desde
  const filas = await db.envioAClientes.findMany({
    where: { businessId, canal: "whatsapp", enviadoAt: { gte: desde, lt: hasta } },
    select: { referencia: true },
  })
  return filas.filter((fila) => !ES_RESPUESTA_GRATIS(fila.referencia)).length
}

export interface CuotaDeWhatsapp {
  usados: number
  incluidos: number
  /** Lo que queda (nunca negativo). */
  quedan: number
  /** ¿Cabe un mensaje más? */
  disponible: boolean
}

/** El uso del mes frente a lo incluido en el plan. */
export async function cuotaDisponible(
  db: Db,
  businessId: string,
  plan: unknown,
  ahora: Date = new Date(),
  zona?: string | null
): Promise<CuotaDeWhatsapp> {
  const incluidos = mensajesIncluidos(plan)
  const usados = await mensajesDelMes(db, businessId, ahora, zona)
  const quedan = Math.max(0, incluidos - usados)
  return { usados, incluidos, quedan, disponible: quedan > 0 }
}
