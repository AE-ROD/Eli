import { createHmac } from "node:crypto"
import { devolverLimite, verificarLimite } from "@/lib/rate-limit"
import { registrarError } from "@/lib/registro-de-errores"

/**
 * (servidor) Los dos topes que se piden justo antes de mandar una plantilla de
 * WhatsApp, además de la cuota mensual del negocio (`lib/whatsapp-cuotas.ts`):
 *
 * - **Por número** (`whatsappPorTelefono`): `TOPE_DE_WHATSAPP_POR_TELEFONO`
 *   mensajes cada 24 horas a un mismo celular, sumando todos los negocios.
 * - **De la plataforma** (`whatsappGlobal`): `TOPE_DIARIO_DE_WHATSAPP` cada 24
 *   horas entre todos.
 *
 * Fallan CERRADO: si el limitador dice que no, no responde o lanza, no se
 * manda (el correo sigue saliendo como siempre: esto sólo frena WhatsApp).
 * Upstash nunca ve el número: cuenta por un HMAC-SHA256 del teléfono con el
 * app secret, que no se puede revertir probando los 100 millones de celulares
 * chilenos sin conocer ese secreto.
 */

export type FrenoDeWhatsapp = "tope-por-telefono" | "tope-diario"

/** El identificador del número para el limitador: nunca el número en claro. */
export function claveDelTelefono(e164: string, appSecret: string): string {
  return createHmac("sha256", appSecret).update(`eli-wa-tope:${e164}`).digest("hex")
}

/** El único balde de la plataforma. */
const CLAVE_GLOBAL = "plataforma"

async function permitido(tipo: "whatsappPorTelefono" | "whatsappGlobal", clave: string): Promise<boolean> {
  try {
    return (await verificarLimite(tipo, clave)).permitido === true
  } catch (error) {
    registrarError(`consultando el tope "${tipo}" de WhatsApp`, error)
    return false
  }
}

async function devolver(tipo: "whatsappPorTelefono" | "whatsappGlobal", clave: string): Promise<void> {
  try {
    await devolverLimite(tipo, clave)
  } catch (error) {
    registrarError(`devolviendo el tope "${tipo}" de WhatsApp`, error)
  }
}

/**
 * Devuelve a los dos baldes lo que descontó `frenoDeLosTopes`, para cuando
 * está CLARO que el mensaje no salió (Meta lo rechazó con un 4xx): un rechazo
 * no gasta el cupo del número. Con un fallo ambiguo no se llama (pudo salir).
 * Nunca lanza; si Upstash falla, el cupo queda gastado (el lado estricto).
 */
export async function devolverLosTopes(e164: string, appSecret: string): Promise<void> {
  await devolver("whatsappPorTelefono", claveDelTelefono(e164, appSecret))
  await devolver("whatsappGlobal", CLAVE_GLOBAL)
}

/**
 * `null` si el mensaje puede salir (y ya descontó de los dos baldes); si no,
 * cuál lo frenó. Primero el del número: así un abuso contra una sola persona
 * no gasta el de la plataforma. Si el de la plataforma frena, se devuelve lo
 * descontado al del número (no salió nada). Nunca lanza.
 */
export async function frenoDeLosTopes(e164: string, appSecret: string): Promise<FrenoDeWhatsapp | null> {
  const clave = claveDelTelefono(e164, appSecret)
  if (!(await permitido("whatsappPorTelefono", clave))) return "tope-por-telefono"
  if (!(await permitido("whatsappGlobal", CLAVE_GLOBAL))) {
    await devolver("whatsappPorTelefono", clave)
    return "tope-diario"
  }
  return null
}
