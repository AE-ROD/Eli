import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { actorDeSesion, whereDeAgenda } from "@/lib/permisos"

const citaNoEncontrada = () => NextResponse.json({ error: "Cita no encontrada" }, { status: 404 })

/**
 * POST /api/citas/[id]/mantener-la-hora — el negocio decide mantener una hora
 * cuya clienta avisó "No puedo ir" (`avisoNoPuedeIrEn`): se borra el aviso y la
 * cita sigue igual. No cambia el estado ni la hora.
 *
 * Qué citas toca cada uno lo dice `whereDeAgenda`: dueña y encargado, todas las
 * del negocio; el profesional, las suyas. Una cita ajena (de otro negocio o de
 * otro profesional) es 404, nunca 403. Idempotente: sin aviso, también 200.
 * Cancelar la hora sigue siendo el PUT de siempre.
 */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = actorDeSesion(await getServerSession(authOptions))
  if (!actor) return NextResponse.json({ error: "No autorizado" }, { status: 401 })

  const { id } = await params
  const cita = await prisma.appointment.findFirst({
    where: whereDeAgenda(actor, { id }),
    select: { id: true, avisoNoPuedeIrEn: true },
  })
  if (!cita) return citaNoEncontrada()

  if (cita.avisoNoPuedeIrEn) {
    // Acotado también al escribir: negocio y, para el profesional, sus citas.
    await prisma.appointment.updateMany({
      where: whereDeAgenda(actor, { id: cita.id }),
      data: { avisoNoPuedeIrEn: null },
    })
  }
  return NextResponse.json({ id: cita.id, avisoNoPuedeIrEn: null })
}
