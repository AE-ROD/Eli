import { NextRequest, NextResponse } from "next/server"
import { leerBytesConTope, respuestaDeCuerpoDemasiadoGrande } from "@/lib/cuerpo-del-pedido"
import { obtenerIp, verificarLimite } from "@/lib/rate-limit"
import { registrarError } from "@/lib/registro-de-errores"
import { configuracionDeWhatsapp } from "@/lib/whatsapp"
import { firmaDeMetaValida, respuestaDelApreton } from "@/lib/whatsapp-firma"
import { procesarAvisoDeMeta } from "@/lib/whatsapp-webhook"

/**
 * /api/whatsapp/webhook — el webhook de WhatsApp Business Platform (Meta).
 *
 * GET: el "apretón de manos" al configurar el webhook. Con `hub.mode=subscribe`
 * y el `hub.verify_token` correcto (en tiempo constante) devuelve el
 * `hub.challenge`; con otra cosa, 403.
 *
 * POST: los avisos de Meta (mensajes, estados). La barrera real es la firma:
 * `X-Hub-Signature-256` es el HMAC-SHA256 del CUERPO CRUDO con el app secret.
 * Sin firma válida, 401 sin tocar nada. Con firma válida SIEMPRE 200 (aunque
 * el contenido no sirva) para que Meta no reintente en bucle; lo que no se
 * entiende se ignora. Qué se hace con cada mensaje: `lib/whatsapp-webhook.ts`.
 *
 * Sin las variables de WhatsApp (`whatsappActivo()` false) la ruta no existe: 404.
 *
 * No lleva el límite del panel (`proxy.ts`: no hay sesión, lo llama Meta) sino
 * el suyo por IP, generoso (`webhookDeWhatsapp`).
 */

/** Un aviso de Meta pesa unos pocos KB; esto es un techo muy holgado. */
const TOPE_DEL_AVISO = 256 * 1024

const NO_ENCONTRADO = () => NextResponse.json({ error: "No encontrado" }, { status: 404 })

export async function GET(request: NextRequest) {
  const config = configuracionDeWhatsapp()
  if (!config) return NO_ENCONTRADO()

  const { permitido } = await verificarLimite("webhookDeWhatsapp", obtenerIp(request))
  if (!permitido) return NextResponse.json({ error: "Demasiadas solicitudes" }, { status: 429 })

  const challenge = respuestaDelApreton(new URL(request.url).searchParams, config.verifyToken)
  if (challenge === null) return NextResponse.json({ error: "No autorizado" }, { status: 403 })
  return new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8" } })
}

export async function POST(request: NextRequest) {
  const config = configuracionDeWhatsapp()
  if (!config) return NO_ENCONTRADO()

  const { permitido } = await verificarLimite("webhookDeWhatsapp", obtenerIp(request))
  if (!permitido) return NextResponse.json({ error: "Demasiadas solicitudes" }, { status: 429 })

  let bytes: Uint8Array
  try {
    const leido = await leerBytesConTope(request, TOPE_DEL_AVISO)
    if (leido.excedido) return respuestaDeCuerpoDemasiadoGrande()
    bytes = leido.bytes
  } catch (error) {
    registrarError("leyendo un aviso de WhatsApp", error)
    return NextResponse.json({ error: "Pedido ilegible" }, { status: 400 })
  }

  if (!firmaDeMetaValida(bytes, request.headers.get("x-hub-signature-256"), config.appSecret)) {
    return NextResponse.json({ error: "Firma inválida" }, { status: 401 })
  }

  let aviso: unknown = null
  try {
    aviso = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    // Firmado pero no es JSON: no hay nada que hacer y Meta no tiene que reintentar.
  }
  if (aviso !== null) await procesarAvisoDeMeta(aviso)

  return NextResponse.json({ ok: true })
}
