import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { verificarLimite } from "@/lib/rate-limit"
import { actorDeSesion, type Actor } from "@/lib/permisos"
import { leerMesPedido } from "@/lib/reporte-del-contador"
import { zonaDelNegocio } from "@/lib/zona-horaria"

/**
 * Lo que comparten las descargas de "Para el contador": sesión y permiso (401
 * sin ellos, como las demás exportaciones), el límite de exportación por
 * negocio, la zona del negocio y el mes pedido (`?mes=2026-10`; sin mes, el
 * último mes cerrado). Todo lo que sigue lee sólo `actor.businessId`.
 */
export type DescargaPreparada =
  | { ok: true; actor: Actor; mes: string; zona: string }
  | { ok: false; respuesta: Response }

export async function prepararDescarga(
  request: NextRequest,
  puede: (actor: Actor | null) => boolean
): Promise<DescargaPreparada> {
  const session = await getServerSession(authOptions)
  const actor = actorDeSesion(session)
  if (!actor || !puede(actor)) {
    return { ok: false, respuesta: NextResponse.json({ error: "No autorizado" }, { status: 401 }) }
  }

  const { permitido } = await verificarLimite("exportacion", `negocio:${actor.businessId}`)
  if (!permitido) {
    return {
      ok: false,
      respuesta: NextResponse.json({ error: "Ya se descargaron varias planillas en la última hora. Intenta más tarde." }, { status: 429 }),
    }
  }

  const negocio = await prisma.business.findUnique({ where: { id: actor.businessId }, select: { timezone: true } })
  const zona = zonaDelNegocio(negocio?.timezone)

  const { searchParams } = new URL(request.url)
  const mes = leerMesPedido(searchParams.get("mes"), new Date(), zona)
  if (!mes.ok) return { ok: false, respuesta: NextResponse.json({ error: mes.error }, { status: 400 }) }

  return { ok: true, actor, mes: mes.mes, zona }
}
