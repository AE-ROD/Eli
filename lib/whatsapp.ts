import { aE164Chile } from "@/lib/telefono"
import { registrarError } from "@/lib/registro-de-errores"
import { IDIOMA_DE_LAS_PLANTILLAS, PLANTILLAS, type NombreDePlantilla } from "@/lib/whatsapp-plantillas"

/**
 * (servidor) WhatsApp Business Platform (Cloud API de Meta), directo, con UN
 * número de Eli para todos los negocios. Nada de esto toca el navegador: las
 * llaves viven sólo en el servidor.
 *
 * Variables de entorno (README.md). Las cuatro primeras son obligatorias para
 * que WhatsApp esté prendido; sin alguna, `whatsappActivo()` es false y NADA
 * sale ni se expone (ni se llama a `fetch`):
 *
 * - `WHATSAPP_PHONE_NUMBER_ID`: el id del número de Eli en Meta.
 * - `WHATSAPP_ACCESS_TOKEN`: token permanente de un usuario del sistema.
 * - `WHATSAPP_APP_SECRET`: firma los avisos de Meta al webhook y los botones.
 * - `WHATSAPP_VERIFY_TOKEN`: el del "apretón de manos" al configurar el webhook.
 * - `WHATSAPP_GRAPH_VERSION` (opcional): por defecto `v21.0`.
 *
 * Los envíos nunca lanzan: devuelven `{ ok, ... }`. Y NUNCA se loguea un
 * teléfono, un token ni el cuerpo de una respuesta: sólo códigos fijos.
 */

export const VERSION_DE_GRAPH_POR_DEFECTO = "v21.0"

/** Cuánto se espera a Meta antes de darlo por caído. */
export const TIEMPO_DE_ESPERA_MS = 10_000

export interface ConfiguracionDeWhatsapp {
  phoneNumberId: string
  accessToken: string
  appSecret: string
  verifyToken: string
  version: string
}

const valor = (nombre: string): string => process.env[nombre]?.trim() ?? ""

/** La configuración, o `null` si falta alguna de las cuatro obligatorias. */
export function configuracionDeWhatsapp(): ConfiguracionDeWhatsapp | null {
  const phoneNumberId = valor("WHATSAPP_PHONE_NUMBER_ID")
  const accessToken = valor("WHATSAPP_ACCESS_TOKEN")
  const appSecret = valor("WHATSAPP_APP_SECRET")
  const verifyToken = valor("WHATSAPP_VERIFY_TOKEN")
  if (!phoneNumberId || !accessToken || !appSecret || !verifyToken) return null
  // El número de versión va dentro de la URL: sólo "v" y números con punto.
  const pedida = valor("WHATSAPP_GRAPH_VERSION")
  const version = /^v\d{1,3}\.\d{1,2}$/.test(pedida) ? pedida : VERSION_DE_GRAPH_POR_DEFECTO
  // El id va dentro de la URL: sólo dígitos.
  if (!/^\d{1,30}$/.test(phoneNumberId)) return null
  return { phoneNumberId, accessToken, appSecret, verifyToken, version }
}

/** ¿Están las cuatro variables? Sin ellas, nada de WhatsApp se manda ni se muestra. */
export function whatsappActivo(): boolean {
  return configuracionDeWhatsapp() !== null
}

/**
 * El teléfono como lo pide la API: E.164 chileno de un celular, sin el `+`
 * (`56912345678`). Un fijo no tiene WhatsApp y un número que no se lee como
 * chileno tampoco se manda: `null`.
 */
export function telefonoParaWhatsapp(telefono: string | null | undefined): string | null {
  const e164 = aE164Chile(telefono)
  return e164 && /^\+569\d{8}$/.test(e164) ? e164.slice(1) : null
}

export type ResultadoDeWhatsapp =
  | { ok: true; id: string }
  | {
      ok: false
      /** Un código fijo, sin datos de nadie. */
      error: ErrorDeWhatsapp
      /** Si tiene sentido volver a intentarlo más tarde (5xx, 429, red, tiempo). */
      reintentable: boolean
    }

export type ErrorDeWhatsapp =
  | "apagado"
  | "telefono-invalido"
  | "plantilla-invalida"
  | "texto-vacio"
  | "rechazado"
  | "limite-de-meta"
  | "servidor-de-meta"
  | "tiempo-agotado"
  | "sin-conexion"
  | "respuesta-ilegible"

const fallo = (error: ErrorDeWhatsapp, reintentable = false): ResultadoDeWhatsapp => ({ ok: false, error, reintentable })

/**
 * Los fallos que NO dicen si el mensaje salió: el pedido ya partió hacia Meta
 * y no hay una respuesta clara de que lo rechazó. Pasado el tiempo de espera,
 * con la red cortada (no se sabe si antes o después de que Meta lo recibiera),
 * con un 5xx (Meta pudo haberlo encolado) o con un 200 ilegible, el mensaje
 * pudo llegar y cobrarse. Reintentarlo podría mandarlo (y cobrarlo) dos veces.
 *
 * Los demás SÍ dicen que no salió: los que ni llegaron a pedirse (apagado,
 * teléfono, plantilla, texto vacío) y los 4xx con que Meta lo rechaza
 * (validación, o 429 por su propio límite).
 */
const FALLOS_AMBIGUOS: ReadonlySet<ErrorDeWhatsapp> = new Set<ErrorDeWhatsapp>(["tiempo-agotado", "sin-conexion", "servidor-de-meta", "respuesta-ilegible"])

/** ¿El mensaje pudo haber salido pese a este fallo? Ver `FALLOS_AMBIGUOS`. */
export function falloAmbiguo(resultado: ResultadoDeWhatsapp): boolean {
  return !resultado.ok && FALLOS_AMBIGUOS.has(resultado.error)
}

export type BotonParaEnviar =
  | { tipo: "respuesta-rapida"; indice: number; payload: string }
  | { tipo: "enlace"; indice: number; sufijo: string }

export interface PedidoDePlantilla {
  /** E.164 chileno, ya normalizado (`+56912345678`). */
  para: string
  plantilla: NombreDePlantilla
  idioma?: typeof IDIOMA_DE_LAS_PLANTILLAS
  variables: readonly string[]
  botones?: readonly BotonParaEnviar[]
}

/** Meta no acepta saltos de línea, tabulaciones ni vacíos en una variable. */
function limpiarVariable(texto: string): string {
  const limpio = String(texto ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/ {2,}/g, " ")
    .trim()
    .slice(0, 200)
  return limpio || "-"
}

const LARGO_MAXIMO_DEL_PAYLOAD = 128

/** Que los botones pedidos existan en la plantilla, del mismo tipo y con valores razonables. */
function botonesValidos(plantilla: NombreDePlantilla, botones: readonly BotonParaEnviar[]): boolean {
  const definidos = PLANTILLAS[plantilla].botones
  const usados = new Set<number>()
  for (const boton of botones) {
    const definido = definidos[boton.indice]
    if (!Number.isInteger(boton.indice) || !definido || usados.has(boton.indice)) return false
    usados.add(boton.indice)
    if (boton.tipo === "respuesta-rapida") {
      if (definido.tipo !== "respuesta-rapida" || !boton.payload || boton.payload.length > LARGO_MAXIMO_DEL_PAYLOAD) return false
    } else if (definido.tipo !== "enlace" || !boton.sufijo || boton.sufijo.length > 2000) {
      return false
    }
  }
  return true
}

/** El pedido a Meta, o `null` (y nada se manda) si no cuadra con la plantilla. */
function cuerpoDeLaPlantilla(pedido: PedidoDePlantilla, para: string): Record<string, unknown> | null {
  const plantilla = PLANTILLAS[pedido.plantilla]
  const botones = pedido.botones ?? []
  if (!plantilla || pedido.variables.length !== plantilla.variables || !botonesValidos(pedido.plantilla, botones)) return null

  const componentes: Record<string, unknown>[] = [
    { type: "body", parameters: pedido.variables.map((texto) => ({ type: "text", text: limpiarVariable(texto) })) },
  ]
  for (const boton of botones) {
    componentes.push({
      type: "button",
      sub_type: boton.tipo === "respuesta-rapida" ? "quick_reply" : "url",
      index: String(boton.indice),
      parameters: [boton.tipo === "respuesta-rapida" ? { type: "payload", payload: boton.payload } : { type: "text", text: boton.sufijo }],
    })
  }
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: para,
    type: "template",
    template: { name: plantilla.nombre, language: { code: pedido.idioma ?? IDIOMA_DE_LAS_PLANTILLAS }, components: componentes },
  }
}

/** El POST a Meta, con tiempo de espera. Nunca lanza y nunca registra el cuerpo ni el destino. */
async function publicar(config: ConfiguracionDeWhatsapp, cuerpo: Record<string, unknown>): Promise<ResultadoDeWhatsapp> {
  const controlador = new AbortController()
  const temporizador = setTimeout(() => controlador.abort(), TIEMPO_DE_ESPERA_MS)
  try {
    const respuesta = await fetch(`https://graph.facebook.com/${config.version}/${config.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
      signal: controlador.signal,
    })

    if (!respuesta.ok) {
      // Sólo el código HTTP: el cuerpo de Meta puede repetir el número.
      console.error("Error enviando un mensaje de WhatsApp: Meta respondió", { status: respuesta.status })
      if (respuesta.status === 429) return fallo("limite-de-meta", true)
      if (respuesta.status >= 500) return fallo("servidor-de-meta", true)
      return fallo("rechazado")
    }

    let id: unknown
    try {
      const datos = (await respuesta.json()) as { messages?: { id?: unknown }[] }
      id = datos?.messages?.[0]?.id
    } catch {
      id = undefined
    }
    // Con 200 Meta ya aceptó el mensaje: sin id legible no se repite (sería uno doble).
    if (typeof id !== "string" || !id) return fallo("respuesta-ilegible")
    return { ok: true, id }
  } catch (error) {
    if (controlador.signal.aborted) {
      registrarError("enviando un mensaje de WhatsApp (tiempo agotado)", error)
      return fallo("tiempo-agotado", true)
    }
    registrarError("enviando un mensaje de WhatsApp", error)
    return fallo("sin-conexion", true)
  } finally {
    clearTimeout(temporizador)
  }
}

/**
 * Manda una plantilla aprobada. `variables` son los `{{1}}`, `{{2}}`... del
 * cuerpo, en orden, y tiene que haber justo las que dice la plantilla.
 * Con WhatsApp apagado no hace nada (ni llama a `fetch`).
 */
export async function enviarPlantilla(pedido: PedidoDePlantilla): Promise<ResultadoDeWhatsapp> {
  const config = configuracionDeWhatsapp()
  if (!config) return fallo("apagado")
  const para = telefonoParaWhatsapp(pedido.para)
  if (!para) return fallo("telefono-invalido")
  const cuerpo = cuerpoDeLaPlantilla(pedido, para)
  if (!cuerpo) return fallo("plantilla-invalida")
  return publicar(config, cuerpo)
}

/**
 * Un mensaje de servicio de texto libre. Sólo vale dentro de las 24 horas
 * siguientes a un mensaje de la persona (por ejemplo, al responder un botón):
 * Meta rechaza el resto. `para` ya viene normalizado.
 */
export async function enviarTexto(pedido: { para: string; texto: string }): Promise<ResultadoDeWhatsapp> {
  const config = configuracionDeWhatsapp()
  if (!config) return fallo("apagado")
  const para = telefonoParaWhatsapp(pedido.para)
  if (!para) return fallo("telefono-invalido")
  const texto = String(pedido.texto ?? "").trim().slice(0, 1000)
  if (!texto) return fallo("texto-vacio")
  return publicar(config, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: para,
    type: "text",
    text: { preview_url: false, body: texto },
  })
}
