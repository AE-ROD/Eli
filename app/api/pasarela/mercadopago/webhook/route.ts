import { NextRequest, NextResponse } from "next/server"
import { cuerpoConTope, respuestaDeCuerpoDemasiadoGrande } from "@/lib/cuerpo-del-pedido"
import { configuracionDeMercadoPago } from "@/lib/pasarela/mercadopago"
import { firmaDeMercadoPagoValida } from "@/lib/pasarela/firma"
import { procesarAvisoDeMercadoPago } from "@/lib/pasarela/aviso"
import { obtenerIp, verificarLimite } from "@/lib/rate-limit"

/**
 * POST /api/pasarela/mercadopago/webhook — los avisos de Mercado Pago sobre las
 * suscripciones (`subscription_preapproval`) y sus cobros
 * (`subscription_authorized_payment`). Público, sin sesión.
 *
 * Orden, y nada se toca antes de la firma:
 * 1. Sin las variables de Mercado Pago: 503 (el cobro está apagado).
 * 2. Límite por IP (`webhookDePagos`), generoso: no lleva el límite del panel
 *    (`proxy.ts`), que cuenta por sesión.
 * 3. Cuerpo con tope; la firma `x-signature` (HMAC-SHA256 con
 *    `MERCADOPAGO_WEBHOOK_SECRET`, tiempo constante, `ts` con tolerancia): mala
 *    o ausente, 401 sin tocar nada.
 * 4. Con firma válida se procesa (`lib/pasarela/aviso.ts`: se vuelve a consultar
 *    la suscripción real, no se cree el contenido) y se responde 200 aunque el
 *    contenido no sirva, para que Mercado Pago no reintente en bucle. Sólo si
 *    falló algo pasajero (la API de Mercado Pago o la base) responde 503, para
 *    que el aviso se reenvíe.
 */

/** Un aviso de Mercado Pago pesa menos de 1 KB; esto es un techo muy holgado. */
const TOPE_DEL_AVISO = 16 * 1024

const ID_DE_AVISO = /^[A-Za-z0-9_-]{1,64}$/

const texto = (valor: unknown): string | null => (typeof valor === "string" && valor ? valor : typeof valor === "number" ? String(valor) : null)

export async function POST(request: NextRequest) {
  const config = configuracionDeMercadoPago()
  if (!config) return NextResponse.json({ error: "El pago todavía no está disponible" }, { status: 503 })

  const { permitido } = await verificarLimite("webhookDePagos", obtenerIp(request))
  if (!permitido) return NextResponse.json({ error: "Demasiadas solicitudes" }, { status: 429 })

  const recibido = await cuerpoConTope(request, TOPE_DEL_AVISO)
  if (recibido.excedido) return respuestaDeCuerpoDemasiadoGrande()
  const cuerpo = recibido.cuerpo !== null && typeof recibido.cuerpo === "object" ? (recibido.cuerpo as Record<string, unknown>) : null
  const datos = cuerpo?.data !== null && typeof cuerpo?.data === "object" ? (cuerpo?.data as Record<string, unknown>) : null

  // Mercado Pago pone el id en la URL (`?data.id=`) y en el cuerpo (`data.id`).
  const params = new URL(request.url).searchParams
  const id = texto(params.get("data.id")) ?? texto(datos?.id)

  const valida = firmaDeMercadoPagoValida({
    cabeceraDeFirma: request.headers.get("x-signature"),
    idDelPedido: request.headers.get("x-request-id"),
    idDelDato: id,
    secreto: config.webhookSecret,
  })
  if (!valida) return NextResponse.json({ error: "Firma inválida" }, { status: 401 })

  const tipo = texto(cuerpo?.type) ?? texto(params.get("type")) ?? texto(params.get("topic"))
  const resultado = await procesarAvisoDeMercadoPago({ tipo, id: id && ID_DE_AVISO.test(id) ? id : null })
  if (resultado === "reintentar") return NextResponse.json({ error: "Intenta de nuevo" }, { status: 503 })
  return NextResponse.json({ ok: true })
}
