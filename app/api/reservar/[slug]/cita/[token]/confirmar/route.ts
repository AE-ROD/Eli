import { NextResponse, type NextRequest } from "next/server"
import { prisma } from "@/lib/prisma"
import { confirmarHoraDeLaCita, esGestionable, leerCitaDelEnlaceSinFiltros, mensajeNoSePuedeConfirmar } from "@/lib/gestion-de-cita"
import { abrirEnlace, noEncontrada, type Params } from "../_comun"

/**
 * POST /api/reservar/[slug]/cita/[token]/confirmar — "Confirmar mi hora": la
 * clienta dice que va a ir. Deja `confirmadaPorClienteEn` con la hora de la
 * base y NO toca el `status`. Idempotente: confirmar otra vez responde lo
 * mismo, con la fecha de la primera vez.
 *
 * Mismo patrón que cancelar y reagendar: límite por IP (el de la reserva) y por
 * token, la cita se busca por el hash del token Y por el slug del negocio (el
 * token manda; un slug ajeno es el mismo 404). A diferencia de ellos no depende
 * del plazo para cancelar o cambiar. Una hora que ya pasó, se canceló o el local
 * cerró responde 409 con el motivo (sólo a quien tiene el token de ESA cita en
 * ESE negocio); todo lo demás es el 404 del enlace.
 */
export async function POST(request: NextRequest, contexto: Params) {
  const enlace = await abrirEnlace(request, contexto, "reserva", async ({ slug, token, ahora }) => {
    const existente = await leerCitaDelEnlaceSinFiltros(prisma, slug, token)
    // Cancelada, pasada o cerrada por el local: se dice. Si en cambio sigue viva y
    // no se lee es porque la clienta ya llegó (atención viva): el 404 de siempre.
    if (!existente || esGestionable(existente, ahora)) return null
    return NextResponse.json({ error: mensajeNoSePuedeConfirmar(existente.business.type, existente.business.whatsapp) }, { status: 409 })
  })
  if (enlace instanceof NextResponse) return enlace
  const { cita, ahora } = enlace

  const confirmada = await confirmarHoraDeLaCita(prisma, cita, ahora)
  // Entre que se leyó y se escribió el local la movió, la cerró o la clienta llegó.
  if (!confirmada) return noEncontrada(cita.business.type)

  return NextResponse.json({ mensaje: "Hora confirmada", confirmadaEn: confirmada.confirmadaEn.toISOString() })
}
