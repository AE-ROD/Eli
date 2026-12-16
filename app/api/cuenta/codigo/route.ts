import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import {
  canjearCodigo,
  MENSAJE_CODIGO_NO_VALE,
  MENSAJE_ESCRIBE_EL_CODIGO,
  normalizarCodigoPromocional,
} from "@/lib/codigos-promocionales"
import { cuerpoConTope, respuestaDeCuerpoDemasiadoGrande } from "@/lib/cuerpo-del-pedido"
import { actorDeSesion, puedeCanjearCodigo } from "@/lib/permisos"
import { prisma } from "@/lib/prisma"
import { obtenerIp, verificarLimite } from "@/lib/rate-limit"
import { respuestaDeErrorDeSedes, tomarCandadoDePlanYSedes } from "@/lib/sedes-servidor"

/**
 * POST /api/cuenta/codigo — canjea un código promocional para el negocio de la
 * sesión: `{ codigo }`. Responde `{ plan: "equipo", meses, hasta }` (`hasta` en
 * ISO). Las reglas, en `lib/codigos-promocionales.ts`.
 *
 * Sólo la dueña (`puedeCanjearCodigo`); cualquier otro rol o sin sesión, 401.
 * El negocio sale de la sesión, nunca del cuerpo. Límite por negocio (5 por
 * hora) y por IP, los dos fallan cerrado: cada intento es una adivinanza.
 * Todo rechazo del código dice lo mismo (400); los del negocio (ya paga, ya
 * usó uno, tiene sedes) son 409 con su propio mensaje.
 *
 * La sesión del navegador no se actualiza sola: la pantalla llama a `update()`
 * de next-auth para que el plan nuevo se vea (y se quite el modo sólo lectura).
 */
export async function POST(request: NextRequest) {
  const actor = actorDeSesion(await getServerSession(authOptions))
  if (!actor || !puedeCanjearCodigo(actor)) return NextResponse.json({ error: "No autorizado" }, { status: 401 })

  const [porIp, porNegocio] = await Promise.all([
    verificarLimite("canjeDeCodigoPorIp", obtenerIp(request)),
    verificarLimite("canjeDeCodigo", `negocio:${actor.businessId}`),
  ])
  if (!porIp.permitido || !porNegocio.permitido) {
    return NextResponse.json({ error: "Demasiados intentos. Prueba de nuevo en un rato." }, { status: 429 })
  }

  const recibido = await cuerpoConTope(request)
  if (recibido.excedido) return respuestaDeCuerpoDemasiadoGrande()
  const crudo = (recibido.cuerpo as { codigo?: unknown } | null)?.codigo
  if (typeof crudo === "string" && crudo.trim() === "") {
    return NextResponse.json({ error: MENSAJE_ESCRIBE_EL_CODIGO }, { status: 400 })
  }
  const codigo = normalizarCodigoPromocional(crudo)
  if (!codigo) return NextResponse.json({ error: MENSAJE_CODIGO_NO_VALE }, { status: 400 })

  try {
    const ahora = new Date()
    const resultado = await prisma.$transaction(async (tx) => {
      // El mismo candado del cambio de plan y de las sedes: un canje y un cambio de plan no se cruzan.
      await tomarCandadoDePlanYSedes(tx, actor.businessId)
      return canjearCodigo(tx, actor.businessId, codigo, ahora)
    })
    if (!resultado.ok) return NextResponse.json({ error: resultado.error }, { status: resultado.status })
    return NextResponse.json({ plan: resultado.plan, meses: resultado.meses, hasta: resultado.hasta.toISOString() })
  } catch (error) {
    return respuestaDeErrorDeSedes(error, "canjeando el código promocional")
  }
}
