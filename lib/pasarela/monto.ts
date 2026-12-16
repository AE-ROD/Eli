import { calcularPrecio } from "@/lib/precios"
import { nombreDePlan, planConocido, type PlanId } from "@/lib/planes"

/**
 * Lo que se le cobra a la tarjeta. Los precios de Eli (`lib/precios.ts`) son
 * SIN IVA; la tarjeta paga el total con el 19 %, redondeado al peso. Esta es la
 * única cuenta: el monto sale siempre del servidor, nunca del navegador.
 */

export const TASA_DE_IVA_PORCENTAJE = 19

/** El IVA de un neto, redondeado al peso (en enteros: sin errores de coma flotante). */
export function ivaDe(neto: number): number {
  return Math.round((neto * TASA_DE_IVA_PORCENTAJE) / 100)
}

/** El total mensual con IVA de un plan y una cantidad de personas. Lanza `RangeError` si no son válidos (`calcularPrecio`). */
export function montoConIva(plan: PlanId, personas: number): number {
  const { total } = calcularPrecio(personas, plan)
  return total + ivaDe(total)
}

/**
 * El texto con que se ve el cobro en Mercado Pago y en el estado de cuenta:
 * "Eli · Plan Equipo (5 personas)". Es también la forma de saber, al llegar el
 * aviso, qué plan y cuántas personas se contrataron sin guardar nada antes.
 */
export function descripcionDelCobro(plan: PlanId, personas: number): string {
  return `Eli · Plan ${nombreDePlan(plan)} (${personas} ${personas === 1 ? "persona" : "personas"})`
}

const FORMA_DE_LA_DESCRIPCION = /^Eli · Plan (Independiente|Equipo) \((\d{1,3}) personas?\)$/

/**
 * Lo contratado, leído de la descripción de la suscripción que devuelve
 * Mercado Pago y VERIFICADO contra el monto real de esa suscripción: si el
 * texto no es el nuestro o el monto no es el que corresponde a ese plan y esas
 * personas, devuelve `null` (no se activa nada con un dato que no cuadra).
 */
export function contratadoDe(descripcion: string | null, monto: number | null): { plan: PlanId; personas: number } | null {
  const partes = descripcion ? FORMA_DE_LA_DESCRIPCION.exec(descripcion) : null
  if (!partes || monto === null) return null
  const plan = planConocido(partes[1].toLowerCase())
  const personas = Number(partes[2])
  if (!plan || !Number.isInteger(personas) || personas < 1 || personas > 200) return null
  if (plan === "independiente" && personas !== 1) return null
  return montoConIva(plan, personas) === monto ? { plan, personas } : null
}
