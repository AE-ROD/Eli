import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { z } from "zod"
import { suscripcionAlDia } from "@/lib/acceso"
import { authOptions } from "@/lib/auth"
import { decidirCambioDePlan } from "@/lib/cambio-de-plan"
import { cuerpoConTope, respuestaDeCuerpoDemasiadoGrande } from "@/lib/cuerpo-del-pedido"
import { EN_EL_EQUIPO } from "@/lib/equipo-activo"
import { crearSuscripcion, pasarelaActiva } from "@/lib/pasarela/mercadopago"
import { montoConIva } from "@/lib/pasarela/monto"
import { actorDeSesion, puedeGestionarSuscripcion } from "@/lib/permisos"
import { PLANES, type PlanId } from "@/lib/planes"
import { prisma } from "@/lib/prisma"
import { verificarLimite } from "@/lib/rate-limit"
import { respuestaDeDatosInvalidos } from "@/lib/respuesta-de-validacion"

/**
 * POST /api/suscripcion/iniciar — `{ plan, personas }`: arma la suscripción en
 * Mercado Pago y devuelve `{ urlDePago }`, la página de ELLOS donde la dueña
 * ingresa la tarjeta (nunca se pide en Eli).
 *
 * - Sólo la dueña (403 "El plan lo cambia la dueña."). El negocio sale de la
 *   sesión; ningún id llega del navegador.
 * - El monto lo calcula el SERVIDOR (`calcularPrecio` + 19 % de IVA). Si el
 *   cuerpo trae un `monto` (o cualquier otra cosa extra), se ignora.
 * - Independiente es siempre 1 persona. Equipo, de 1 a 200.
 * - Ya con plan activo y al día: 409. Sin las variables de Mercado Pago: 503,
 *   sin llamar a nadie.
 * - Un plan que el negocio no puede tener hoy (Independiente con equipo o
 *   invitaciones, Equipo con sedes activas): 409, sin abrir el pago.
 * - No se escribe ninguna fila `Suscripcion`: la crea el webhook cuando Mercado
 *   Pago confirma (el vínculo es `external_reference` = id del negocio).
 */
const MENSAJE_DE_PLAN = "Elige el plan Independiente o el plan Equipo"

const iniciarSchema = z.object(
  {
    plan: z.enum(PLANES, { errorMap: () => ({ message: MENSAJE_DE_PLAN }) }),
    personas: z
      .number({ required_error: "Indica cuántas personas atienden", invalid_type_error: "Indica cuántas personas atienden" })
      .int("Indica cuántas personas atienden")
      .min(1, "Indica cuántas personas atienden")
      .max(200, "Son demasiadas personas: escríbenos a soporte"),
  },
  { required_error: MENSAJE_DE_PLAN, invalid_type_error: MENSAJE_DE_PLAN }
)

/** Para pagar el plan Equipo, el negocio ya tiene que poder serlo: sin sedes activas. */
const MENSAJE_EQUIPO_CON_SEDES =
  "Para pagar el plan Equipo, primero pasa a Equipo desde Configuración › Plan, eligiendo qué sede queda."

/**
 * Por qué el negocio no puede quedar en `plan` (el mensaje para la dueña), o
 * `null` si puede. Independiente: sin integrantes ni invitaciones pendientes.
 * Equipo: sin sedes activas.
 */
async function rechazoDelPlanPedido(businessId: string, plan: PlanId): Promise<string | null> {
  if (plan === "equipo") {
    const sedesActivas = await prisma.sede.count({ where: { businessId, activo: true } })
    return sedesActivas > 0 ? MENSAJE_EQUIPO_CON_SEDES : null
  }
  const [integrantes, invitacionesPendientes] = await Promise.all([
    prisma.businessMember.count({ where: { businessId, ...EN_EL_EQUIPO } }),
    prisma.workerInvitation.count({ where: { businessId, acceptedAt: null } }),
  ])
  const decision = decidirCambioDePlan({
    planActual: "equipo",
    planPedido: "independiente",
    sedeQueSeQueda: null,
    sedes: [],
    integrantes,
    invitacionesPendientes,
  })
  return decision.tipo === "rechazado" ? decision.error : null
}

export async function POST(request: NextRequest) {
  const actor = actorDeSesion(await getServerSession(authOptions))
  if (!actor) return NextResponse.json({ error: "No autorizado" }, { status: 401 })
  if (!puedeGestionarSuscripcion(actor)) return NextResponse.json({ error: "El plan lo cambia la dueña." }, { status: 403 })
  if (!pasarelaActiva()) return NextResponse.json({ error: "El pago todavía no está disponible" }, { status: 503 })

  const recibido = await cuerpoConTope(request)
  if (recibido.excedido) return respuestaDeCuerpoDemasiadoGrande()
  const datos = iniciarSchema.safeParse(recibido.cuerpo)
  if (!datos.success) return respuestaDeDatosInvalidos(datos.error)
  const { plan } = datos.data
  const personas = plan === "independiente" ? 1 : datos.data.personas

  const { permitido } = await verificarLimite("iniciarSuscripcion", `negocio:${actor.businessId}`)
  if (!permitido) return NextResponse.json({ error: "Demasiados intentos, intenta más tarde" }, { status: 429 })

  // Sólo una suscripción activa Y al día frena: una "activa" cuyo período venció sin que llegara el cobro
  // (más el margen de la renovación) dejaba a la dueña sin acceso y sin poder volver a pagar. En pago
  // fallido sí se abre una nueva («Pagar con otra tarjeta»): al confirmarse, el aviso cancela la vieja.
  const existente = await prisma.suscripcion.findUnique({
    where: { businessId: actor.businessId },
    select: { estado: true, periodoHasta: true },
  })
  if (existente?.estado === "activa" && suscripcionAlDia(existente, new Date())) {
    return NextResponse.json({ error: "Ya tienes un plan activo." }, { status: 409 })
  }

  // El plan que se paga tiene que poder ser el plan que se usa (las mismas reglas que el cambio de plan,
  // `lib/cambio-de-plan.ts`, y que los triggers de la base): si no, el aviso no puede fijar el plan y el
  // negocio quedaba usando uno y pagando otro.
  const rechazoDelPlan = await rechazoDelPlanPedido(actor.businessId, plan)
  if (rechazoDelPlan) return NextResponse.json({ error: rechazoDelPlan }, { status: 409 })

  // La dueña del negocio de la sesión (a quien Mercado Pago le pide el correo).
  const negocio = await prisma.business.findUnique({ where: { id: actor.businessId }, select: { userId: true } })
  const dueña = negocio ? await prisma.user.findUnique({ where: { id: negocio.userId }, select: { email: true } }) : null
  if (!dueña) return NextResponse.json({ error: "Negocio no encontrado" }, { status: 404 })

  const resultado = await crearSuscripcion({
    businessId: actor.businessId,
    emailDeLaDueña: dueña.email,
    plan,
    personas,
    montoConIva: montoConIva(plan, personas),
  })
  if (!resultado.ok) {
    return NextResponse.json({ error: "No pudimos abrir el pago. Intenta de nuevo en un momento." }, { status: 502 })
  }
  return NextResponse.json({ urlDePago: resultado.urlDePago })
}
