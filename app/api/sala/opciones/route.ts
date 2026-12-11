import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { actorDeSesion, esClinicaDental, puedeCambiarDeProfesionalEnLaSala } from "@/lib/permisos"
import { registrarError } from "@/lib/registro-de-errores"
import { leerSala } from "@/lib/sala-de-espera-servidor"

/** Lo más que puede durar una persona en el cálculo: 8 horas. */
const DURACION_MAXIMA_MIN = 480

/**
 * GET /api/sala/opciones — las opciones del selector "¿Con quién espera?" al
 * llegar alguien: cada profesional que trabaja hoy con cuánta gente espera y
 * en cuánto quedaría libre, y a quién se asignaría con "Próximo turno más
 * rápido". `?duracion=30` (minutos, opcional) afina la estimación con lo que
 * dura lo que se le va a hacer; inválida, 400.
 *
 * Dueña y encargado (`puedeCambiarDeProfesionalEnLaSala`); el profesional y sin
 * sesión, 401; clínica dental, 404. Siempre el negocio de la sesión. Es sólo
 * lo que muestra el selector: el servidor vuelve a decidir al guardar la llegada.
 */
export async function GET(request: NextRequest) {
  const actor = actorDeSesion(await getServerSession(authOptions))
  if (!actor) return NextResponse.json({ error: "No autorizado" }, { status: 401 })
  if (esClinicaDental(actor)) return NextResponse.json({ error: "No encontrado" }, { status: 404 })
  if (!puedeCambiarDeProfesionalEnLaSala(actor)) return NextResponse.json({ error: "No autorizado" }, { status: 401 })

  const crudo = new URL(request.url).searchParams.get("duracion")
  let duracion: number | null = null
  if (crudo !== null) {
    duracion = /^\d{1,3}$/.test(crudo) ? Number(crudo) : Number.NaN
    if (!(duracion >= 1 && duracion <= DURACION_MAXIMA_MIN)) {
      return NextResponse.json({ error: `La duración tiene que ser de 1 a ${DURACION_MAXIMA_MIN} minutos` }, { status: 400 })
    }
  }

  try {
    const sala = await leerSala(actor.businessId, new Date(), duracion)
    if (!sala) return NextResponse.json({ error: "No encontrado" }, { status: 404 })
    return NextResponse.json(sala.opciones, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    registrarError("leyendo las opciones de la sala de espera", error)
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 })
  }
}
