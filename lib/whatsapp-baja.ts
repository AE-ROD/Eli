import { prisma } from "@/lib/prisma"
import { registrarError } from "@/lib/registro-de-errores"
import { formasDelTelefono } from "@/lib/reserva-publica"
import { telefonoParaWhatsapp, enviarTexto } from "@/lib/whatsapp"

/**
 * (servidor) La baja por WhatsApp: quien responde "BAJA" (o STOP, NO MÁS,
 * DESUSCRIBIRME...) al número de Eli deja de recibir mensajes de Eli por
 * WhatsApp, de TODOS los negocios; quien después responde "ALTA" (o START)
 * vuelve a recibirlos. Lo llama el webhook (`lib/whatsapp-webhook.ts`) después
 * de que la ruta verificó la firma de Meta: el `from` del mensaje lo pone Meta,
 * así que es de verdad el número que escribe.
 *
 * La baja es DURABLE: el número (en E.164) queda en `bajas_de_whatsapp`, y
 * antes de mandar cualquier plantilla se consulta esa lista
 * (`numeroDadoDeBaja`, en `lib/whatsapp-envios.ts`). Así, aunque después se
 * vuelva a marcar la casilla (una reserva nueva con otro nombre, la ficha del
 * panel, la importación) o la ficha tenga el teléfono escrito de otra forma
 * ("+569 1234 5678", "9-1234-5678"), a ese número no le sale nada.
 *
 * Además, como antes, se quita el consentimiento de WhatsApp de cada ficha de
 * clienta con ese teléfono (`Customer.whatsappConsentAt`) y de cada inscripción
 * en la lista de espera: el panel muestra que ya no lo tiene.
 *
 * Es la única escritura de WhatsApp que cruza negocios, y a propósito: no es
 * un negocio pidiendo algo, es la dueña del número pidiendo que Eli no le
 * escriba más (o que vuelva a hacerlo). Sólo escribe la lista y borra
 * consentimientos; no lee ni devuelve nada de ningún negocio.
 *
 * Se responde UNA vez, con texto libre dentro de las 24 horas que abre su
 * mensaje: a la baja, sólo si es nueva o quitó algo; al alta, sólo si sacó el
 * número de la lista. Si Meta reenvía el aviso o la persona repite el pedido,
 * no hay nada que cambiar y no se responde de nuevo (idempotente). El alta NO
 * devuelve los consentimientos borrados: la persona vuelve a marcar la casilla
 * al reservar.
 */

export const TEXTO_DE_LA_BAJA = "Listo, no te enviaremos más mensajes por WhatsApp desde Eli."
export const TEXTO_DEL_ALTA = "Listo, vuelves a recibir los recordatorios por WhatsApp."

/** El largo máximo (en caracteres, sin los espacios de los bordes) de un mensaje que puede ser un pedido. */
export const LARGO_MAXIMO_DEL_PEDIDO = 40

/** Un techo para no procesar un texto enorme (Meta acepta hasta 4096). */
const LARGO_MAXIMO_A_MIRAR = 4096

/** Cualquiera de estas, como palabra suelta, es un pedido de baja ("Baja por favor", "Dar de baja"). */
const PALABRAS_DE_BAJA: ReadonlySet<string> = new Set(["BAJA", "STOP", "DESUSCRIBIR", "DESUSCRIBIRME"])

/** Los pedidos que ya se aceptaban, como mensaje entero (no como palabra: "salir" sola sí, "¿a qué hora salir?" no). */
const PEDIDOS_ENTEROS_DE_BAJA: ReadonlySet<string> = new Set(["CANCELAR SUSCRIPCION", "SALIR"])

/** Cualquiera de estas, como palabra suelta, es un pedido de alta. */
const PALABRAS_DE_ALTA: ReadonlySet<string> = new Set(["ALTA", "START"])

/**
 * Un texto escrito, para comparar: en mayúsculas, sin tildes, y con todo lo
 * que no es letra ni número (puntuación, emojis, símbolos) cambiado por un
 * espacio; un solo espacio entre palabras. "¡No más! 🙏" → "NO MAS".
 */
export function normalizarPedido(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
}

/** Las palabras de un mensaje corto, o `null` si no es texto o es largo (no es un pedido). */
function palabrasDelPedido(texto: unknown): string[] | null {
  if (typeof texto !== "string" || texto.length > LARGO_MAXIMO_A_MIRAR) return null
  if (Array.from(texto.trim()).length > LARGO_MAXIMO_DEL_PEDIDO) return null
  const normalizado = normalizarPedido(texto)
  return normalizado ? normalizado.split(" ") : null
}

/**
 * ¿El texto es un pedido de baja? Un mensaje de hasta 40 caracteres que
 * contiene como PALABRA "BAJA", "STOP", "DESUSCRIBIR" o "DESUSCRIBIRME", o la
 * frase "NO MÁS"; o que es entero "SALIR" o "CANCELAR SUSCRIPCIÓN". Ante la
 * duda es baja, que es lo seguro ("no me den de baja" también cuenta). Una
 * palabra que sólo la contiene ("BAJAR") no.
 */
export function esPedidoDeBaja(texto: unknown): boolean {
  const palabras = palabrasDelPedido(texto)
  if (!palabras) return false
  if (PEDIDOS_ENTEROS_DE_BAJA.has(palabras.join(" "))) return true
  if (palabras.some((palabra) => PALABRAS_DE_BAJA.has(palabra))) return true
  return palabras.some((palabra, i) => palabra === "NO" && palabras[i + 1] === "MAS")
}

/** ¿El texto es un pedido de alta? Igual que la baja, con "ALTA" o "START". Si también pide la baja, gana la baja. */
export function esPedidoDeAlta(texto: unknown): boolean {
  const palabras = palabrasDelPedido(texto)
  if (!palabras || esPedidoDeBaja(texto)) return false
  return palabras.some((palabra) => PALABRAS_DE_ALTA.has(palabra))
}

/**
 * El número tal como se guarda en la lista (`+569XXXXXXXX`), si es un celular
 * chileno: a otros números Eli no les escribe. Cualquier forma que entienda
 * `aE164Chile` ("+569 1234 5678", "9-1234-5678", "(9) 1234 5678") da el mismo.
 */
function numeroDeLaLista(telefono: unknown): string | null {
  const para = typeof telefono === "string" ? telefonoParaWhatsapp(telefono) : null
  return para ? `+${para}` : null
}

/**
 * ¿Este número pidió la baja? `telefono` en cualquier forma; uno que no es un
 * celular chileno no está en la lista (y a él tampoco se le manda). Lanza si
 * la base falla: quien llama no manda (falla cerrado).
 */
export async function numeroDadoDeBaja(telefono: string | null | undefined): Promise<boolean> {
  const numero = numeroDeLaLista(telefono)
  if (!numero) return false
  const fila = await prisma.bajaDeWhatsapp.findUnique({ where: { telefono: numero }, select: { id: true } })
  return fila !== null
}

export type ResultadoDeLaBaja = "dada-de-baja" | "sin-cambios" | "telefono-invalido"

/**
 * Anota el número `de` (el `from` de Meta) en la lista de bajas, quita su
 * consentimiento de WhatsApp en todos los negocios y, si algo de eso es nuevo,
 * le responde una vez. Nunca lanza.
 */
export async function darDeBajaPorWhatsapp(de: unknown): Promise<ResultadoDeLaBaja> {
  const numero = numeroDeLaLista(de)
  if (!numero) return "telefono-invalido"
  const formas = formasDelTelefono(numero)

  try {
    const yaEstaba = await prisma.bajaDeWhatsapp.findUnique({ where: { telefono: numero }, select: { id: true } })
    // Idempotente: si Meta reenvía (o llegan dos a la vez), la fila sigue siendo una.
    await prisma.bajaDeWhatsapp.upsert({ where: { telefono: numero }, create: { telefono: numero }, update: {}, select: { id: true } })
    const clientas = await prisma.customer.updateMany({
      where: { phone: { in: formas }, whatsappConsentAt: { not: null } },
      data: { whatsappConsentAt: null, whatsappConsentSource: null },
    })
    const inscripciones = await prisma.inscripcionEnEspera.updateMany({
      where: { telefono: { in: formas }, whatsappConsentAt: { not: null } },
      data: { whatsappConsentAt: null },
    })
    if (yaEstaba && clientas.count + inscripciones.count === 0) return "sin-cambios"
  } catch (error) {
    registrarError("dando de baja un número de WhatsApp", error)
    return "sin-cambios"
  }

  const respuesta = await enviarTexto({ para: numero, texto: TEXTO_DE_LA_BAJA })
  if (!respuesta.ok) console.error("No se pudo confirmar una baja por WhatsApp:", { error: respuesta.error })
  return "dada-de-baja"
}

export type ResultadoDelAlta = "dada-de-alta" | "sin-cambios" | "telefono-invalido"

/**
 * Saca el número `de` de la lista de bajas y, sólo si estaba, le responde una
 * vez. No devuelve consentimientos: cada negocio vuelve a tenerlo cuando la
 * persona marca la casilla. Nunca lanza.
 */
export async function darDeAltaPorWhatsapp(de: unknown): Promise<ResultadoDelAlta> {
  const numero = numeroDeLaLista(de)
  if (!numero) return "telefono-invalido"

  try {
    const { count } = await prisma.bajaDeWhatsapp.deleteMany({ where: { telefono: numero } })
    if (count === 0) return "sin-cambios"
  } catch (error) {
    registrarError("dando de alta un número de WhatsApp", error)
    return "sin-cambios"
  }

  const respuesta = await enviarTexto({ para: numero, texto: TEXTO_DEL_ALTA })
  if (!respuesta.ok) console.error("No se pudo confirmar un alta por WhatsApp:", { error: respuesta.error })
  return "dada-de-alta"
}
