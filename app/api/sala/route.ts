import { NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { actorDeSesion, esClinicaDental, puedeVerSalaDeEspera } from "@/lib/permisos"
import { registrarError } from "@/lib/registro-de-errores"
import { leerSala } from "@/lib/sala-de-espera-servidor"

/**
 * GET /api/sala — la sala de espera de hoy para la pantalla del panel: una
 * columna por profesional que trabaja hoy, con lo que atiende y quién espera
 * con él, más "Próximo turno" para quienes nadie eligió. Dueña y encargado
 * (`puedeVerSalaDeEspera`); el profesional y sin sesión, 401. En una clínica
 * dental no existe: 404, como la fila virtual.
 *
 * Siempre el negocio de la sesión. Devuelve sólo lo que muestra la pantalla
 * (`PantallaDeSala`): nombre con inicial, servicio, hora o número de turno,
 * estado y minutos; nunca correo, teléfono, notas ni precios. La pantalla la
 * pide cada ~15 s: el límite es el de lectura del panel (`proxy.ts`).
 */
export async function GET() {
  const actor = actorDeSesion(await getServerSession(authOptions))
  if (!actor) return NextResponse.json({ error: "No autorizado" }, { status: 401 })
  if (esClinicaDental(actor)) return NextResponse.json({ error: "No encontrado" }, { status: 404 })
  if (!puedeVerSalaDeEspera(actor)) return NextResponse.json({ error: "No autorizado" }, { status: 401 })

  try {
    const sala = await leerSala(actor.businessId)
    if (!sala) return NextResponse.json({ error: "No encontrado" }, { status: 404 })
    return NextResponse.json(sala.pantalla, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    registrarError("leyendo la sala de espera", error)
    return NextResponse.json({ error: "Error interno del servidor" }, { status: 500 })
  }
}
