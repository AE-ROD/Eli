/**
 * La pasarela devuelve a la persona a `/dashboard/plan/resultado?...`. Cómo
 * viene ese regreso lo define el agente de la pasarela; acá sólo se reconoce,
 * sin depender de él, un regreso que dice que el pago NO se hizo. Lo demás se
 * confirma preguntándole al servidor por la suscripción (`GET /api/suscripcion`):
 * nunca se cree en lo que diga la dirección.
 */
const PARAMETROS = ["status", "collection_status", "estado", "resultado"]
const FALLIDOS = new Set(["rejected", "failure", "failed", "cancelled", "canceled", "rechazado", "fallido", "cancelado"])

export function regresoDicePagoFallido(parametros: { get(nombre: string): string | null }): boolean {
  return PARAMETROS.some((nombre) => FALLIDOS.has((parametros.get(nombre) ?? "").trim().toLowerCase()))
}
