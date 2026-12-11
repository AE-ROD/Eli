import { NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { actorDeSesion, puedeVerWhatsappDelNegocio } from "@/lib/permisos"
import { leerEstadoDeWhatsapp } from "@/lib/whatsapp-estado"

/**
 * /api/configuracion/whatsapp — la tarjeta "WhatsApp" de Configuración ›
 * Mensajes a clientes.
 *
 * GET: `{ activo: false }` si Eli todavía no tiene WhatsApp conectado en el
 * servidor; si lo tiene, `{ activo: true, mes, cuota: { usados, incluidos,
 * quedan, disponible } }` del negocio de la sesión. Sólo la dueña
 * (`puedeVerWhatsappDelNegocio`); el encargado y el profesional, 401. Nunca
 * devuelve teléfonos, tokens ni variables de entorno. El límite de peticiones
 * es el del panel (`proxy.ts`).
 */
export async function GET() {
  const actor = actorDeSesion(await getServerSession(authOptions))
  if (!actor || !puedeVerWhatsappDelNegocio(actor)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 })
  }

  const estado = await leerEstadoDeWhatsapp(actor.businessId)
  if (!estado) return NextResponse.json({ error: "Negocio no encontrado" }, { status: 404 })
  return NextResponse.json(estado)
}
