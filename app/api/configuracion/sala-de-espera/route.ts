import { NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { actorDeSesion, puedeConfigurarSalaDeEspera } from "@/lib/permisos"
import { registrarError } from "@/lib/registro-de-errores"
import { apagarEnlaceDeSala, estadoDelEnlaceDeSala, generarEnlaceDeSala } from "@/lib/sala-de-espera-servidor"
import { enlaceDeLaSala } from "@/lib/sala-de-espera"

/**
 * El enlace de sólo lectura de la sala de espera, para el televisor. Sólo la
 * dueña (`puedeConfigurarSalaDeEspera`); encargado, profesional, sin sesión y
 * clínica dental, 401. Siempre el negocio de la sesión. El límite de
 * peticiones es el del panel (`proxy.ts`).
 *
 * - GET: si el enlace está activo. Nunca devuelve el token (no se guarda: sólo
 *   su hash).
 * - POST: genera el enlace, o lo renueva: el anterior deja de servir en el
 *   acto. Devuelve la ruta con el token en claro, UNA sola vez.
 * - DELETE: lo apaga; el token deja de servir.
 */

const NO_AUTORIZADO = () => NextResponse.json({ error: "No autorizado" }, { status: 401 })
const ERROR_INTERNO = () => NextResponse.json({ error: "Error interno del servidor" }, { status: 500 })

export async function GET() {
  const actor = actorDeSesion(await getServerSession(authOptions))
  if (!actor || !puedeConfigurarSalaDeEspera(actor)) return NO_AUTORIZADO()
  try {
    const estado = await estadoDelEnlaceDeSala(actor)
    if (!estado) return NextResponse.json({ error: "Negocio no encontrado" }, { status: 404 })
    return NextResponse.json({ activo: estado.activo }, { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    registrarError("leyendo el enlace de la sala de espera", error)
    return ERROR_INTERNO()
  }
}

export async function POST() {
  const actor = actorDeSesion(await getServerSession(authOptions))
  if (!actor || !puedeConfigurarSalaDeEspera(actor)) return NO_AUTORIZADO()
  try {
    const generado = await generarEnlaceDeSala(actor)
    if (!generado) return NextResponse.json({ error: "Negocio no encontrado" }, { status: 404 })
    return NextResponse.json(
      { activo: true, enlace: enlaceDeLaSala(generado.slug, generado.token) },
      { headers: { "Cache-Control": "no-store" } }
    )
  } catch (error) {
    registrarError("generando el enlace de la sala de espera", error)
    return ERROR_INTERNO()
  }
}

export async function DELETE() {
  const actor = actorDeSesion(await getServerSession(authOptions))
  if (!actor || !puedeConfigurarSalaDeEspera(actor)) return NO_AUTORIZADO()
  try {
    if (!(await apagarEnlaceDeSala(actor))) return NextResponse.json({ error: "Negocio no encontrado" }, { status: 404 })
    return NextResponse.json({ activo: false })
  } catch (error) {
    registrarError("apagando el enlace de la sala de espera", error)
    return ERROR_INTERNO()
  }
}
