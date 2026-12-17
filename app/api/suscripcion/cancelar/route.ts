import { NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { enviarPlanDadoDeBaja } from "@/lib/email"
import { cancelarSuscripcion, pasarelaActiva } from "@/lib/pasarela/mercadopago"
import { actorDeSesion, puedeGestionarSuscripcion } from "@/lib/permisos"
import { nombreDePlan, planConocido } from "@/lib/planes"
import { prisma } from "@/lib/prisma"
import { registrarError } from "@/lib/registro-de-errores"
import { urlBase } from "@/lib/url-base"

/** Sin la pasarela no se puede cancelar allá: se ofrece hacerlo por ella (no "el pago no está disponible"). */
const MENSAJE_BAJA_NO_DISPONIBLE =
  "No pudimos dar de baja tu plan en este momento. Escríbenos desde Ayuda y lo hacemos por ti."

/**
 * POST /api/suscripcion/cancelar — da de baja el plan del negocio de la
 * sesión. Cancela en Mercado Pago (no se vuelve a cobrar), marca la fila
 * `cancelada` con `canceladaEn`, y el acceso sigue hasta `periodoHasta` (lo ya
 * pagado se respeta, `lib/acceso.ts`). Idempotente: cancelar una ya cancelada
 * responde igual y no vuelve a llamar a Mercado Pago ni a mandar el correo.
 * Sólo la dueña. Respuesta: `{ ok: true, periodoHasta }`.
 *
 * Si Mercado Pago no responde, 502 y NO se cambia nada: no se le dice a la
 * dueña que se dio de baja algo que se seguiría cobrando.
 *
 * Sin las variables de Mercado Pago, 503 con un mensaje de la baja (no el de
 * "el pago todavía no está disponible", que habla de pagar): no se puede
 * cancelar allá, así que se le ofrece hacerlo por ella desde Ayuda.
 */
export async function POST() {
  const actor = actorDeSesion(await getServerSession(authOptions))
  if (!actor) return NextResponse.json({ error: "No autorizado" }, { status: 401 })
  if (!puedeGestionarSuscripcion(actor)) return NextResponse.json({ error: "El plan lo cambia la dueña." }, { status: 403 })
  if (!pasarelaActiva()) return NextResponse.json({ error: MENSAJE_BAJA_NO_DISPONIBLE }, { status: 503 })

  const fila = await prisma.suscripcion.findUnique({ where: { businessId: actor.businessId } })
  if (!fila) return NextResponse.json({ error: "No tienes un plan que dar de baja." }, { status: 404 })
  if (fila.estado === "cancelada") return NextResponse.json({ ok: true, periodoHasta: fila.periodoHasta?.toISOString() ?? null })

  if (fila.proveedorSuscripcionId) {
    const baja = await cancelarSuscripcion(fila.proveedorSuscripcionId)
    // Que ya no exista allá tampoco es un problema: no se va a cobrar.
    if (!baja.ok && baja.motivo !== "no-encontrada") {
      return NextResponse.json({ error: "No pudimos dar de baja el plan ahora. Intenta de nuevo en un momento." }, { status: 502 })
    }
  }

  // Sólo la que de verdad pasa a cancelada manda el correo (dos clics a la vez: uno solo).
  const cambio = await prisma.suscripcion.updateMany({
    where: { businessId: actor.businessId, estado: { in: ["activa", "pago-fallido"] } },
    data: { estado: "cancelada", canceladaEn: new Date() },
  })

  if (cambio.count > 0) {
    try {
      const negocio = await prisma.business.findUnique({ where: { id: actor.businessId }, select: { userId: true } })
      const dueña = negocio ? await prisma.user.findUnique({ where: { id: negocio.userId }, select: { email: true, name: true } }) : null
      const plan = planConocido(fila.plan)
      if (dueña && plan) {
        await enviarPlanDadoDeBaja({
          emailUsuario: dueña.email,
          nombreUsuario: dueña.name,
          nombreDelPlan: nombreDePlan(plan),
          hasta: fila.periodoHasta,
          enlaceDelPlan: `${urlBase()}/dashboard/plan`,
        })
      }
    } catch (error) {
      registrarError("avisando de la baja del plan", error)
    }
  }

  return NextResponse.json({ ok: true, periodoHasta: fila.periodoHasta?.toISOString() ?? null })
}
