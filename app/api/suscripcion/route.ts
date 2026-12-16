import { NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { pasarelaActiva } from "@/lib/pasarela/mercadopago"
import { montoConIva } from "@/lib/pasarela/monto"
import { actorDeSesion, puedeGestionarSuscripcion } from "@/lib/permisos"
import { planConocido } from "@/lib/planes"
import { prisma } from "@/lib/prisma"

/**
 * GET /api/suscripcion — el cobro del negocio de la sesión, para la pantalla del
 * plan: `{ estado, plan, personas, periodoHasta, montoConIva, pasarelaDisponible }`.
 * `estado` es `sin-suscripcion` (nunca se suscribió) o el de la fila:
 * `activa`, `pago-fallido`, `cancelada`. Sólo la dueña; el negocio sale de la
 * sesión, no de la URL.
 */
export async function GET() {
  const actor = actorDeSesion(await getServerSession(authOptions))
  if (!actor) return NextResponse.json({ error: "No autorizado" }, { status: 401 })
  if (!puedeGestionarSuscripcion(actor)) return NextResponse.json({ error: "El plan lo cambia la dueña." }, { status: 403 })

  const fila = await prisma.suscripcion.findUnique({
    where: { businessId: actor.businessId },
    select: { estado: true, plan: true, personas: true, periodoHasta: true },
  })

  const plan = planConocido(fila?.plan)
  let monto: number | null = null
  if (fila && plan) {
    try {
      monto = montoConIva(plan, fila.personas)
    } catch {
      monto = null
    }
  }

  return NextResponse.json({
    estado: fila?.estado ?? "sin-suscripcion",
    plan: fila ? (plan ?? null) : null,
    personas: fila?.personas ?? null,
    periodoHasta: fila?.periodoHasta?.toISOString() ?? null,
    montoConIva: monto,
    pasarelaDisponible: pasarelaActiva(),
  })
}
