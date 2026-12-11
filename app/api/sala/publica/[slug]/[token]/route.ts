import { NextRequest, NextResponse } from "next/server"
import { MENSAJE_DEMASIADAS_SOLICITUDES, MENSAJE_ERROR_INTERNO } from "@/app/api/reservar/_mensajes"
import { obtenerIp, verificarLimite } from "@/lib/rate-limit"
import { registrarError } from "@/lib/registro-de-errores"
import { leerSala, negocioDeLaSala } from "@/lib/sala-de-espera-servidor"

/**
 * GET /api/sala/publica/[slug]/[token] — la sala de espera para el televisor,
 * por el enlace de sólo lectura que genera la dueña. Público y sin sesión: la
 * barrera es el token (32 bytes al azar; en la base sólo su sha256).
 *
 * Mismo contenido que `GET /api/sala` (`PantallaDeSala`): nombre con inicial,
 * servicio, hora o número de turno, estado y minutos. Nunca correo, teléfono,
 * notas ni precios.
 *
 * Un token que no es de ese slug (inventado, renovado, apagado, de otro
 * negocio) o de una clínica dental: 404, el mismo para todos. Límite por IP
 * (`salaPublica`, 30 por minuto, falla cerrado) que cuenta antes de mirar el
 * token, para que probar tokens también gaste.
 */

const NO_ENCONTRADO = () => NextResponse.json({ error: "No encontrado" }, { status: 404 })

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string; token: string }> }) {
  const { permitido } = await verificarLimite("salaPublica", obtenerIp(request))
  if (!permitido) return NextResponse.json({ error: MENSAJE_DEMASIADAS_SOLICITUDES }, { status: 429 })

  const { slug, token } = await params
  try {
    const negocio = await negocioDeLaSala(slug, token)
    if (!negocio) return NO_ENCONTRADO()
    const sala = await leerSala(negocio.id)
    if (!sala) return NO_ENCONTRADO()
    return NextResponse.json(sala.pantalla, {
      headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" },
    })
  } catch (error) {
    registrarError("leyendo la sala de espera por enlace", error)
    return NextResponse.json({ error: MENSAJE_ERROR_INTERNO }, { status: 500 })
  }
}
