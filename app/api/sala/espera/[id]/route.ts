import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { z } from "zod"
import { authOptions } from "@/lib/auth"
import { cuerpoConTope, respuestaDeCuerpoDemasiadoGrande } from "@/lib/cuerpo-del-pedido"
import { actorDeSesion, esClinicaDental, puedeCambiarDeProfesionalEnLaSala } from "@/lib/permisos"
import { respuestaDeDatosInvalidos } from "@/lib/respuesta-de-validacion"
import { cambiarEspera } from "@/lib/sala-de-espera-servidor"
import { respuestaDeError } from "@/lib/tablero"

const cuerpoSchema = z.object(
  { esperaConId: z.string().min(1).max(100).nullable() },
  { invalid_type_error: "Datos inválidos", required_error: "Datos inválidos" }
)

/**
 * PATCH /api/sala/espera/[id] — "Cambiar de profesional": con quién espera una
 * atención que sigue en espera. `{ esperaConId: "<miembro>" }` la pasa a ese
 * profesional; `{ esperaConId: null }` la deja sin asignar ("Próximo turno").
 *
 * Dueña y encargado (`puedeCambiarDeProfesionalEnLaSala`); el profesional y sin
 * sesión, 401; clínica dental, 404. La atención tiene que ser del negocio de la
 * sesión (404 si no) y seguir en espera (409). El profesional tiene que ser de
 * ese negocio y estar en el equipo (404 si no) y atender (400 si no). Nada de
 * esto sale del navegador: el negocio es el de la sesión.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = actorDeSesion(await getServerSession(authOptions))
  if (!actor) return NextResponse.json({ error: "No autorizado" }, { status: 401 })
  if (esClinicaDental(actor)) return NextResponse.json({ error: "No encontrado" }, { status: 404 })
  if (!puedeCambiarDeProfesionalEnLaSala(actor)) return NextResponse.json({ error: "No autorizado" }, { status: 401 })

  const { id } = await params
  const recibido = await cuerpoConTope(request)
  if (recibido.excedido) return respuestaDeCuerpoDemasiadoGrande()
  const leido = cuerpoSchema.safeParse(recibido.cuerpo)
  if (!leido.success) return respuestaDeDatosInvalidos(leido.error)

  try {
    await cambiarEspera(actor, id, leido.data.esperaConId)
    return NextResponse.json({ esperaConId: leido.data.esperaConId })
  } catch (error) {
    return respuestaDeError(error, "cambiando de profesional a quien espera")
  }
}
