import { createHash, createHmac, timingSafeEqual } from "node:crypto"
import { configuracionDeWhatsapp } from "@/lib/whatsapp"

/**
 * (servidor) Las firmas del WhatsApp de Eli:
 *
 * 1. La que Meta pone a cada aviso al webhook (`X-Hub-Signature-256`): un HMAC
 *    SHA-256 del CUERPO CRUDO con el app secret. Es la barrera real del
 *    webhook: sin ella válida no se toca nada.
 * 2. La del botón de una plantilla: lo que Eli mete en el `payload` de
 *    "Confirmo" y "No puedo ir". Lleva el id de la cita firmado, para que
 *    nadie confirme citas ajenas adivinando ids.
 *
 * Todas las comparaciones son en tiempo constante.
 */

/** Compara dos textos en tiempo constante, sin importar que midan distinto. */
export function mismoTexto(a: string, b: string): boolean {
  const hashA = createHash("sha256").update(a, "utf8").digest()
  const hashB = createHash("sha256").update(b, "utf8").digest()
  return timingSafeEqual(hashA, hashB)
}

// ─── Firma del webhook ───────────────────────────────────────────────────────

/** `sha256=<hex>` del cuerpo crudo con el app secret. */
export function firmaDeMeta(cuerpo: Uint8Array | string, appSecret: string): string {
  return `sha256=${createHmac("sha256", appSecret).update(cuerpo).digest("hex")}`
}

/** ¿La cabecera `X-Hub-Signature-256` es la del cuerpo? Ausente o mal formada: no. */
export function firmaDeMetaValida(cuerpo: Uint8Array | string, cabecera: string | null | undefined, appSecret: string): boolean {
  if (!cabecera || !appSecret || !/^sha256=[0-9a-f]{64}$/i.test(cabecera.trim())) return false
  return mismoTexto(cabecera.trim().toLowerCase(), firmaDeMeta(cuerpo, appSecret))
}

// ─── Apretón de manos del webhook ────────────────────────────────────────────

/** El `hub.challenge` si es un `subscribe` con el verify token correcto; si no, `null`. */
export function respuestaDelApreton(params: URLSearchParams, verifyToken: string): string | null {
  const challenge = params.get("hub.challenge")
  if (params.get("hub.mode") !== "subscribe" || !verifyToken || challenge === null) return null
  return mismoTexto(params.get("hub.verify_token") ?? "", verifyToken) ? challenge : null
}

// ─── Payload de los botones ──────────────────────────────────────────────────

export type AccionDeBoton = "confirmo" | "no-voy"

const LETRA_DE_LA_ACCION: Record<AccionDeBoton, string> = { confirmo: "c", "no-voy": "n" }
const LARGO_DE_LA_FIRMA = 22
const ID_VALIDO = /^[A-Za-z0-9_-]{1,64}$/

function firmaDelBoton(accion: AccionDeBoton, citaId: string, appSecret: string): string {
  return createHmac("sha256", appSecret).update(`eli-wa:${LETRA_DE_LA_ACCION[accion]}:${citaId}`).digest("base64url").slice(0, LARGO_DE_LA_FIRMA)
}

/**
 * El `payload` de un botón: `eli:<c|n>:<id de la cita>:<firma>`. Sin
 * configuración (WhatsApp apagado) o con un id raro, `null`.
 */
export function payloadDeBoton(accion: AccionDeBoton, citaId: string): string | null {
  const config = configuracionDeWhatsapp()
  if (!config || !ID_VALIDO.test(citaId)) return null
  return `eli:${LETRA_DE_LA_ACCION[accion]}:${citaId}:${firmaDelBoton(accion, citaId, config.appSecret)}`
}

/** Lo que dice un payload firmado, o `null` si no es de Eli, está manipulado o WhatsApp está apagado. */
export function leerPayloadDeBoton(payload: unknown): { accion: AccionDeBoton; citaId: string } | null {
  const config = configuracionDeWhatsapp()
  if (!config || typeof payload !== "string" || payload.length > 128) return null
  const partes = payload.split(":")
  if (partes.length !== 4 || partes[0] !== "eli") return null
  const [, letra, citaId, firma] = partes
  const accion = (Object.keys(LETRA_DE_LA_ACCION) as AccionDeBoton[]).find((a) => LETRA_DE_LA_ACCION[a] === letra)
  if (!accion || !ID_VALIDO.test(citaId)) return null
  return mismoTexto(firma, firmaDelBoton(accion, citaId, config.appSecret)) ? { accion, citaId } : null
}
