import { prisma } from "@/lib/prisma"
import { registrarError } from "@/lib/registro-de-errores"
import { formasDelTelefono } from "@/lib/reserva-publica"
import { telefonoParaWhatsapp, enviarTexto } from "@/lib/whatsapp"

/**
 * (servidor) La baja por WhatsApp: quien responde "BAJA" (o STOP, NO MÁS,
 * CANCELAR SUSCRIPCIÓN, SALIR) al número de Eli deja de recibir mensajes de
 * Eli por WhatsApp, de TODOS los negocios. Lo llama el webhook
 * (`lib/whatsapp-webhook.ts`) después de que la ruta verificó la firma de
 * Meta: el `from` del mensaje lo pone Meta, así que es de verdad el número
 * que escribe.
 *
 * Es la única escritura de WhatsApp que cruza negocios, y a propósito: no es
 * un negocio pidiendo algo, es la dueña del número pidiendo que Eli no le
 * escriba más. Sólo borra consentimientos (los pone en null, nunca los da) y
 * no lee ni devuelve nada de ningún negocio.
 *
 * Se quita el consentimiento de WhatsApp de cada ficha de clienta con ese
 * teléfono (`Customer.whatsappConsentAt`) y de cada inscripción en la lista de
 * espera (`InscripcionEnEspera.whatsappConsentAt`). Volver a darlo es marcar
 * la casilla de nuevo (en una reserva o en la ficha).
 *
 * Se responde UNA vez, con texto libre dentro de las 24 horas que abre su
 * mensaje: sólo si esta baja quitó algo. Si Meta reenvía el aviso, o la
 * persona ya se había dado de baja, no hay nada que quitar y no se responde
 * de nuevo (idempotente).
 */

export const TEXTO_DE_LA_BAJA = "Listo, no te enviaremos más mensajes por WhatsApp desde Eli."

/** Lo que se acepta como pedido de baja, ya normalizado (`normalizarPedido`). */
const PEDIDOS_DE_BAJA: ReadonlySet<string> = new Set(["BAJA", "STOP", "NO MAS", "CANCELAR SUSCRIPCION", "SALIR"])

/** Un texto escrito, para comparar: en mayúsculas, sin tildes, sin espacios de más y sin la puntuación de los bordes ("Baja." o "¡No más!"). */
export function normalizarPedido(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/\s+/gu, " ")
    .trim()
    .replace(/^[\s.,;:!¡?¿"'()-]+|[\s.,;:!¡?¿"'()-]+$/gu, "")
}

/** ¿El texto es un pedido de baja? Cualquier otra cosa (aunque lo contenga: "baja el precio") no. */
export function esPedidoDeBaja(texto: unknown): boolean {
  if (typeof texto !== "string" || texto.length > 100) return false
  return PEDIDOS_DE_BAJA.has(normalizarPedido(texto))
}

export type ResultadoDeLaBaja = "dada-de-baja" | "sin-cambios" | "telefono-invalido"

/**
 * Quita el consentimiento de WhatsApp del número `de` (el `from` de Meta) en
 * todos los negocios y, si quitó algo, le responde una vez. Nunca lanza.
 */
export async function darDeBajaPorWhatsapp(de: unknown): Promise<ResultadoDeLaBaja> {
  // Sólo celulares chilenos: a otros números Eli no les escribe.
  const para = typeof de === "string" ? telefonoParaWhatsapp(de) : null
  if (!para) return "telefono-invalido"
  const formas = formasDelTelefono(`+${para}`)
  if (formas.length === 0) return "telefono-invalido"

  try {
    const clientas = await prisma.customer.updateMany({
      where: { phone: { in: formas }, whatsappConsentAt: { not: null } },
      data: { whatsappConsentAt: null, whatsappConsentSource: null },
    })
    const inscripciones = await prisma.inscripcionEnEspera.updateMany({
      where: { telefono: { in: formas }, whatsappConsentAt: { not: null } },
      data: { whatsappConsentAt: null },
    })
    if (clientas.count + inscripciones.count === 0) return "sin-cambios"
  } catch (error) {
    registrarError("dando de baja un número de WhatsApp", error)
    return "sin-cambios"
  }

  const respuesta = await enviarTexto({ para: `+${para}`, texto: TEXTO_DE_LA_BAJA })
  if (!respuesta.ok) console.error("No se pudo confirmar una baja por WhatsApp:", { error: respuesta.error })
  return "dada-de-baja"
}
