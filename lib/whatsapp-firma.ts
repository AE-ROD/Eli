import { createHash, createHmac, timingSafeEqual } from "node:crypto"
import { configuracionDeWhatsapp } from "@/lib/whatsapp"

/**
 * (servidor) Las firmas del WhatsApp de Eli:
 *
 * 1. La que Meta pone a cada aviso al webhook (`X-Hub-Signature-256`): un HMAC
 *    SHA-256 del CUERPO CRUDO con el app secret. Es la barrera real del
 *    webhook: sin ella válida no se toca nada.
 * 2. La del botón de una plantilla: lo que Eli mete en el `payload` de
 *    "Confirmo" y "No puedo ir". Lleva el id de la cita y su hora de inicio
 *    firmados, para que nadie confirme citas ajenas adivinando ids y para que
 *    el botón de un mensaje viejo no confirme una hora que ya se movió.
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
/** Milisegundos desde 1970, sin signo: 13 dígitos hoy, 15 como techo. */
const INSTANTE_VALIDO = /^\d{1,15}$/

function firmaDelBoton(accion: AccionDeBoton, citaId: string, inicioMs: number, appSecret: string): string {
  return createHmac("sha256", appSecret)
    .update(`eli-wa:${LETRA_DE_LA_ACCION[accion]}:${citaId}:${inicioMs}`)
    .digest("base64url")
    .slice(0, LARGO_DE_LA_FIRMA)
}

/**
 * El `payload` de un botón: `eli:<c|n>:<id de la cita>:<inicio en ms>:<firma>`.
 * Lleva firmada la hora de inicio de la cita al mandar el mensaje: si después
 * se reagenda, el botón de ese mensaje ya no confirma la hora nueva (el
 * webhook compara con la de la base). Sin configuración (WhatsApp apagado),
 * con un id raro o una fecha inválida, `null`.
 */
export function payloadDeBoton(accion: AccionDeBoton, citaId: string, inicio: Date): string | null {
  const config = configuracionDeWhatsapp()
  const inicioMs = inicio instanceof Date ? inicio.getTime() : Number.NaN
  if (!config || !ID_VALIDO.test(citaId) || !Number.isSafeInteger(inicioMs) || inicioMs < 0) return null
  return `eli:${LETRA_DE_LA_ACCION[accion]}:${citaId}:${inicioMs}:${firmaDelBoton(accion, citaId, inicioMs, config.appSecret)}`
}

export interface BotonLeido {
  accion: AccionDeBoton
  citaId: string
  /** La hora de inicio de la cita cuando se mandó el mensaje (ms desde 1970). */
  inicioMs: number
}

/** Lo que dice un payload firmado, o `null` si no es de Eli, está manipulado o WhatsApp está apagado. */
export function leerPayloadDeBoton(payload: unknown): BotonLeido | null {
  const config = configuracionDeWhatsapp()
  if (!config || typeof payload !== "string" || payload.length > 128) return null
  const partes = payload.split(":")
  if (partes.length !== 5 || partes[0] !== "eli") return null
  const [, letra, citaId, instante, firma] = partes
  const accion = (Object.keys(LETRA_DE_LA_ACCION) as AccionDeBoton[]).find((a) => LETRA_DE_LA_ACCION[a] === letra)
  if (!accion || !ID_VALIDO.test(citaId) || !INSTANTE_VALIDO.test(instante)) return null
  const inicioMs = Number(instante)
  if (!Number.isSafeInteger(inicioMs)) return null
  return mismoTexto(firma, firmaDelBoton(accion, citaId, inicioMs, config.appSecret)) ? { accion, citaId, inicioMs } : null
}
