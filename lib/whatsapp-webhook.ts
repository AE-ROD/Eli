import { prisma } from "@/lib/prisma"
import { enviarAClientes } from "@/lib/envios-a-clientes"
import type { ResultadoDeEnvio } from "@/lib/email"
import { avisarAlNegocioQueNoPuedeIr } from "@/lib/avisos-al-negocio"
import { avisarQueNoPuedeIr, confirmarHoraDeLaCita } from "@/lib/gestion-de-cita"
import { enlaceDeWhatsapp } from "@/lib/pagina-del-negocio"
import { ESTADOS_SIN_RECORDATORIO } from "@/lib/recordatorios"
import { registrarError } from "@/lib/registro-de-errores"
import { aE164Chile } from "@/lib/telefono"
import { urlBase } from "@/lib/url-base"
import { enviarTexto } from "@/lib/whatsapp"
import { darDeAltaPorWhatsapp, darDeBajaPorWhatsapp, esPedidoDeAlta, esPedidoDeBaja } from "@/lib/whatsapp-baja"
import { leerPayloadDeBoton } from "@/lib/whatsapp-firma"

/**
 * (servidor) Lo que se hace con los avisos de Meta al webhook, DESPUÉS de que
 * la ruta verificó la firma (`app/api/whatsapp/webhook/route.ts`).
 *
 * Se entienden tres cosas:
 *
 * - Un mensaje escrito corto que es un pedido de baja ("BAJA", "Baja por
 *   favor", "STOP", "NO MÁS", "DESUSCRIBIRME"...; `lib/whatsapp-baja.ts`): ese
 *   número entra a la lista de bajas y deja de recibir WhatsApp de Eli en todos
 *   los negocios, aunque después se vuelva a marcar la casilla. Se le responde una vez.
 * - Un mensaje escrito corto que es un pedido de alta ("ALTA", "START"): ese
 *   número sale de la lista. Se le responde una vez, sólo si estaba.
 * - Las respuestas a los botones de nuestras plantillas, sólo si su `payload`
 *   trae la firma de Eli (`lib/whatsapp-firma.ts`): un id suelto o manipulado
 *   no hace nada.
 *
 * Todo lo demás (otros textos, estados de entrega, audios...) se ignora. Nada
 * de esto lanza ni escribe teléfonos o textos de la clienta en los logs.
 *
 * Si la cita se movió después del mensaje (la hora firmada en el botón ya no
 * es la de la base), ningún botón hace nada: se le responde que su hora cambió
 * (y, si la hora nueva sigue viva y es futura, que le llegará un recordatorio
 * con ella: su candado es otro, `lib/whatsapp-envios.ts`). La hora firmada va
 * además en la condición de cada escritura: si la cita se reagenda entre la
 * lectura y la escritura, no se confirma ni se marca nada.
 *
 * - "Confirmo": marca la hora como confirmada por la clienta
 *   (`confirmarHoraDeLaCita`, idempotente). No cambia el estado de la cita.
 * - "No puedo ir": NO cancela. Deja `avisoNoPuedeIrEn` en la cita (si sigue
 *   viva) y, sólo la primera vez, le manda un correo al profesional y a la
 *   dueña (`avisarAlNegocioQueNoPuedeIr`, que nunca lanza). Y responde a la
 *   clienta (texto de servicio, dentro de las 24 h que abre el botón) que se
 *   avisa al local y cómo reagendar o cancelar.
 *
 * Meta reenvía lo que no recibe con 200: acá todo es idempotente. "Confirmo"
 * por su condición de escritura; la respuesta a "No puedo ir", porque deja una
 * fila `${citaId}@${inicioMs}:no-voy` en `envios_a_clientes` ANTES de contestar
 * (con la hora: una cita reagendada puede volver a recibirla).
 */

/** Cuántos mensajes se miran por aviso (Meta agrupa pocos; esto es un techo). */
const TOPE_DE_MENSAJES_POR_AVISO = 50

interface MensajeDeMeta {
  from?: unknown
  type?: unknown
  text?: { body?: unknown }
  button?: { payload?: unknown }
  interactive?: { button_reply?: { id?: unknown }; list_reply?: { id?: unknown } }
}

/**
 * La respuesta al botón de un mensaje cuya hora ya no es la de la cita (se
 * reagendó, se canceló o ya pasó). No promete nada que pueda no cumplirse: el
 * cron de recordatorios corre una vez al día y sólo toma las citas de mañana,
 * así que una hora nueva para hoy, o para mañana después de la corrida, no
 * recibe recordatorio. Si el dueño decide mandarlo al reagendar o correr el
 * cron más seguido, este texto puede volver a anunciarlo.
 */
export const TEXTO_DE_HORA_CAMBIADA = "Tu hora cambió, así que este botón ya no sirve. Si tienes dudas, consulta directamente con el local."

const esObjeto = (valor: unknown): valor is Record<string, unknown> => typeof valor === "object" && valor !== null && !Array.isArray(valor)

/** Los mensajes de un aviso de Meta, de cualquier forma que venga (sin confiar en ella). */
export function mensajesDelAviso(aviso: unknown): MensajeDeMeta[] {
  if (!esObjeto(aviso) || !Array.isArray(aviso.entry)) return []
  const mensajes: MensajeDeMeta[] = []
  for (const entrada of aviso.entry) {
    if (!esObjeto(entrada) || !Array.isArray(entrada.changes)) continue
    for (const cambio of entrada.changes) {
      if (!esObjeto(cambio) || cambio.field !== "messages" || !esObjeto(cambio.value) || !Array.isArray(cambio.value.messages)) continue
      for (const mensaje of cambio.value.messages) if (esObjeto(mensaje)) mensajes.push(mensaje as MensajeDeMeta)
    }
  }
  return mensajes.slice(0, TOPE_DE_MENSAJES_POR_AVISO)
}

/** El payload del botón que apretó la clienta, si el mensaje es una respuesta a un botón. */
export function payloadDelMensaje(mensaje: MensajeDeMeta): string | null {
  if (mensaje.type === "button" && typeof mensaje.button?.payload === "string") return mensaje.button.payload
  if (mensaje.type === "interactive") {
    const id = mensaje.interactive?.button_reply?.id ?? mensaje.interactive?.list_reply?.id
    if (typeof id === "string") return id
  }
  return null
}

/** Una respuesta de texto de servicio, como la entiende `enviarAClientes`. */
async function responderEnVentana(para: string, texto: string): Promise<ResultadoDeEnvio> {
  const resultado = await enviarTexto({ para, texto })
  if (resultado.ok) return { data: { id: resultado.id }, error: null } as ResultadoDeEnvio
  return { data: null, error: { name: resultado.error, message: "", statusCode: null } } as unknown as ResultadoDeEnvio
}

function textoDeNoPuedoIr(slug: string, whatsappDelLocal: string | null): string {
  let enlace: string | null = null
  try {
    enlace = `${urlBase()}/reservar/${encodeURIComponent(slug)}`
  } catch (error) {
    registrarError("armando el enlace de la respuesta a \"No puedo ir\"", error)
  }
  const chatDelLocal = enlaceDeWhatsapp(whatsappDelLocal)
  const partes = ["Entendido, avisamos al local."]
  if (enlace) partes.push(`Para reagendar o cancelar tu hora usa el enlace de tu correo de reserva, o reserva otra en ${enlace}`)
  else partes.push("Para reagendar o cancelar tu hora, usa el enlace de tu correo de reserva.")
  if (chatDelLocal) partes.push(`También puedes escribirle al local: ${chatDelLocal}`)
  return partes.join(" ")
}

async function atender(mensaje: MensajeDeMeta, ahora: Date): Promise<void> {
  if (mensaje.type === "text") {
    if (esPedidoDeBaja(mensaje.text?.body)) await darDeBajaPorWhatsapp(mensaje.from)
    else if (esPedidoDeAlta(mensaje.text?.body)) await darDeAltaPorWhatsapp(mensaje.from)
    return
  }

  const payload = payloadDelMensaje(mensaje)
  const dicho = payload === null ? null : leerPayloadDeBoton(payload)
  if (!dicho) return

  // La cita sale del id firmado; desde acá TODO se acota a SU negocio.
  const cita = await prisma.appointment.findUnique({
    where: { id: dicho.citaId },
    select: {
      id: true,
      businessId: true,
      status: true,
      startTime: true,
      customerId: true,
      customer: { select: { id: true, phone: true, businessId: true } },
      business: { select: { slug: true, whatsapp: true, timezone: true } },
    },
  })
  if (!cita || !cita.customer || cita.customer.businessId !== cita.businessId) return

  // Quien aprieta tiene que ser la clienta de la cita: un botón reenviado a otro chat no sirve.
  const quienEscribe = typeof mensaje.from === "string" ? aE164Chile(mensaje.from) : null
  const telefonoDeLaClienta = aE164Chile(cita.customer.phone)
  if (!quienEscribe || !telefonoDeLaClienta || quienEscribe !== telefonoDeLaClienta) return

  const sigueViva = !(ESTADOS_SIN_RECORDATORIO as readonly string[]).includes(cita.status) && cita.startTime > ahora

  // El botón es de un mensaje sobre otra hora (la cita se reagendó después):
  // no confirma ni avisa nada de la hora nueva. Texto libre, en la ventana de 24 h.
  if (cita.startTime.getTime() !== dicho.inicioMs) {
    const respuesta = await enviarTexto({ para: telefonoDeLaClienta, texto: TEXTO_DE_HORA_CAMBIADA })
    if (!respuesta.ok) console.error("No se pudo responder a un botón de una hora que cambió:", { error: respuesta.error })
    return
  }

  // La hora firmada va en la condición de la escritura: comparar y escribir en un solo paso.
  const inicioFirmado = new Date(dicho.inicioMs)

  if (dicho.accion === "confirmo") {
    await confirmarHoraDeLaCita(prisma, { id: cita.id, businessId: cita.businessId }, ahora, inicioFirmado)
    return
  }

  // "No puedo ir": sólo se contesta por una hora que sigue viva, y una vez por cita y hora.
  if (!sigueViva) return

  // El aviso al negocio: se marca en la cita (acotado a su negocio) y SÓLO si
  // esta respuesta lo puso, sale el correo. Si el correo falla, la respuesta a
  // la clienta sale igual.
  try {
    if (!(await avisarQueNoPuedeIr(prisma, { id: cita.id, businessId: cita.businessId }, ahora, inicioFirmado))) {
      // No quedó marcado. Si es porque la cita se movió o se canceló entre la
      // lectura y la escritura, no se le dice "avisamos al local" (no se avisó);
      // si ya estaba marcada (un segundo toque), la respuesta la frena su candado.
      const igual = await prisma.appointment.findFirst({
        where: { id: cita.id, businessId: cita.businessId, status: { notIn: [...ESTADOS_SIN_RECORDATORIO] }, startTime: { equals: inicioFirmado, gt: ahora } },
        select: { id: true },
      })
      if (!igual) return
    } else {
      await avisarAlNegocioQueNoPuedeIr(cita.id, cita.businessId)
    }
  } catch (error) {
    registrarError("avisando al negocio de un \"No puedo ir\"", error)
  }

  // Texto libre dentro de la ventana de 24 h: no se cobra, así que aquí no va
  // `quizasSalio` (H2): si falla, la fila se libera y otro toque del botón lo reintenta.
  await enviarAClientes({
    businessId: cita.businessId,
    zona: cita.business.timezone,
    tipo: "recordatorio",
    canal: "whatsapp",
    referencia: `${cita.id}@${dicho.inicioMs}:no-voy`,
    customerId: cita.customer.id,
    ahora,
    enviar: () => responderEnVentana(telefonoDeLaClienta.slice(1), textoDeNoPuedoIr(cita.business.slug, cita.business.whatsapp)),
  })
}

/**
 * Procesa un aviso ya autenticado. Un mensaje que falla no frena a los demás
 * ni hace fallar la respuesta a Meta (que si no, reintenta en bucle).
 */
export async function procesarAvisoDeMeta(aviso: unknown, ahora: Date = new Date()): Promise<void> {
  for (const mensaje of mensajesDelAviso(aviso)) {
    try {
      await atender(mensaje, ahora)
    } catch (error) {
      registrarError("atendiendo un mensaje de WhatsApp", error)
    }
  }
}
