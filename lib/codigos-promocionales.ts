import type { Prisma } from "@prisma/client"
import { suscripcionAlDia } from "@/lib/acceso"
import { sumarMeses } from "@/lib/paquetes"

/**
 * Canjear un código promocional (`POST /api/cuenta/codigo`). Un código lo crea
 * el administrador de la plataforma con la forma `ELI-<NEGOCIO>-<N>M-<4 al
 * azar>`; sirve UNA vez, es del plan Equipo y da `meses` de acceso (1, 3, 6 o
 * 12). Los meses salen de la columna `meses`, NUNCA del texto del código.
 *
 * Reglas (decisiones del dueño, 2026-12-16):
 * - Sólo la dueña lo canjea (`puedeCanjearCodigo`).
 * - Se canjea durante 7 días desde que se creó (`venceCanjeEn`).
 * - Un negocio canjea UN código en su vida: no se acumulan.
 * - Un negocio con suscripción pagada y al día (`suscripcionAlDia`: activa, o
 *   en pago fallido dentro de su plazo) no lo necesita: se rechaza. Una
 *   "activa" vencida sin que llegara el cobro ya no cuenta: si no, ese negocio
 *   quedaba en sólo lectura sin poder canjear ni pagar.
 * - Pasar a Equipo con sedes activas exige elegir cuál queda: eso es del
 *   cambio de plan (`lib/cambio-de-plan.ts`), no se repite acá.
 * - Todo rechazo que tenga que ver con el CÓDIGO (no existe, venció, ya se usó,
 *   está anulado) dice lo mismo, para que nadie averigüe cuáles existen.
 *
 * Atómico: el código se toma con un `updateMany` condicionado (sin canjear, sin
 * anular, sin vencer) y sólo si tocó una fila se aplica el resto, todo en la
 * misma transacción y bajo el candado del plan del negocio. Dos canjes del
 * mismo código al mismo tiempo: gana uno.
 */

export const MENSAJE_CODIGO_NO_VALE = "Este código no es válido o ya se usó"
export const MENSAJE_YA_TIENE_PLAN_PAGADO = "Tu negocio ya tiene un plan pagado"
export const MENSAJE_YA_USO_UN_CODIGO = "Tu negocio ya usó un código promocional"
export const MENSAJE_CON_SEDES = "Primero pasa a Equipo desde Configuración › Plan, eligiendo qué sede queda"
export const MENSAJE_ESCRIBE_EL_CODIGO = "Escribe tu código"

/** Largo máximo de lo que se acepta escribir: el más largo real ronda los 40. */
const LARGO_MAXIMO = 80

/** Rayas que un teléfono o un procesador de texto ponen en lugar del guion. */
const RAYAS = /[‐-―−]/g

/**
 * El código como se guarda: mayúsculas, sin espacios, y "/", "_" y las rayas
 * largas convertidos en guion. `null` si no es texto, está vacío o es absurdamente
 * largo (que no se pregunte a la base por eso).
 */
export function normalizarCodigoPromocional(valor: unknown): string | null {
  if (typeof valor !== "string") return null
  const codigo = valor.replace(/\s+/g, "").replace(/[/_]/g, "-").replace(RAYAS, "-").toUpperCase()
  if (!codigo || codigo.length > LARGO_MAXIMO) return null
  return codigo
}

export type ResultadoDelCanje =
  | { ok: true; plan: "equipo"; meses: number; hasta: Date }
  | { ok: false; status: 400 | 409; error: string }

const rechazo = (status: 400 | 409, error: string): ResultadoDelCanje => ({ ok: false, status, error })

type Db = Prisma.TransactionClient

/**
 * Canjea `codigo` (ya normalizado) para `businessId`, DENTRO de una transacción
 * donde ya se tomó `tomarCandadoDePlanYSedes`. El negocio sale de la sesión,
 * nunca del pedido. Todo lo que decide se lee de la base, no del token.
 */
export async function canjearCodigo(tx: Db, businessId: string, codigo: string, ahora: Date): Promise<ResultadoDelCanje> {
  const negocio = await tx.business.findUnique({
    where: { id: businessId },
    select: { pruebaTerminaEl: true, suscripcion: { select: { estado: true, periodoHasta: true } } },
  })
  if (!negocio) return rechazo(400, MENSAJE_CODIGO_NO_VALE)

  // Un reintento del mismo canje (la respuesta se perdió, doble clic) no gasta
  // otro código ni da error: el código ya es de este negocio, y se responde lo mismo.
  const existente = await tx.codigoPromocional.findUnique({
    where: { codigo },
    select: { meses: true, canjeadoPorId: true },
  })
  if (existente && existente.canjeadoPorId === businessId) {
    return { ok: true, plan: "equipo", meses: existente.meses, hasta: negocio.pruebaTerminaEl }
  }

  if (suscripcionAlDia(negocio.suscripcion, ahora)) {
    return rechazo(409, MENSAJE_YA_TIENE_PLAN_PAGADO)
  }
  if ((await tx.codigoPromocional.count({ where: { canjeadoPorId: businessId } })) > 0) {
    return rechazo(409, MENSAJE_YA_USO_UN_CODIGO)
  }
  if ((await tx.sede.count({ where: { businessId, activo: true } })) > 0) {
    return rechazo(409, MENSAJE_CON_SEDES)
  }

  // El código se toma acá, en un solo paso condicionado: nadie más lo toma después de esta fila.
  const tomado = await tx.codigoPromocional.updateMany({
    where: { codigo, canjeadoEn: null, anuladoEn: null, venceCanjeEn: { gt: ahora } },
    data: { canjeadoPorId: businessId, canjeadoEn: ahora },
  })
  if (tomado.count !== 1) return rechazo(400, MENSAJE_CODIGO_NO_VALE)

  const fila = await tx.codigoPromocional.findUnique({ where: { codigo }, select: { meses: true } })
  if (!fila) return rechazo(400, MENSAJE_CODIGO_NO_VALE)

  const nuevoFin = sumarMeses(ahora, fila.meses)
  const hasta = nuevoFin.getTime() > negocio.pruebaTerminaEl.getTime() ? nuevoFin : negocio.pruebaTerminaEl
  await tx.business.update({ where: { id: businessId }, data: { plan: "equipo", pruebaTerminaEl: hasta } })

  return { ok: true, plan: "equipo", meses: fila.meses, hasta }
}
