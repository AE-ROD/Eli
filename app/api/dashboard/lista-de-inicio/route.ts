import { NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { actorDeSesion, veLaListaDeInicio } from "@/lib/permisos"
import { leerListaDeInicioDelNegocio } from "@/lib/lista-de-inicio-servidor"

/**
 * Los cuatro pasos de "Deja tu negocio listo", hechos o no, y si la prueba ya
 * terminó. Sólo el dueño (401 para el resto: no es un recurso ajeno, es algo
 * que su rol no ve). Todo se lee del negocio de la sesión, y sólo viaja un
 * sí o un no por paso: ni un id, ni una fecha, ni una cuenta
 * (`lib/lista-de-inicio-servidor.ts`, la misma lectura que hace el Inicio
 * desde el servidor).
 */
export async function GET() {
  const session = await getServerSession(authOptions)
  const actor = actorDeSesion(session)
  if (!actor || !veLaListaDeInicio(actor)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 })
  }

  const datos = await leerListaDeInicioDelNegocio(actor.businessId)
  if (!datos) {
    return NextResponse.json({ error: "Negocio no encontrado" }, { status: 404 })
  }
  return NextResponse.json(datos)
}
