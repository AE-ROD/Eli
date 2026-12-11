import { prisma } from "@/lib/prisma"
import { enviarAClientes, type TipoDeEnvio } from "@/lib/envios-a-clientes"
import type { ResultadoDeEnvio } from "@/lib/email"
import { registrarError } from "@/lib/registro-de-errores"
import { ESTADOS_SIN_RECORDATORIO } from "@/lib/recordatorios"
import { cuotaDisponible } from "@/lib/whatsapp-cuotas"
import { payloadDeBoton } from "@/lib/whatsapp-firma"
import { enviarPlantilla, telefonoParaWhatsapp, whatsappActivo, type PedidoDePlantilla, type ResultadoDeWhatsapp } from "@/lib/whatsapp"

/**
 * (servidor) Los mensajes de WhatsApp que Eli manda por una cita: el
 * recordatorio (dentro del cron de recordatorios) y la confirmación de la
 * reserva (al reservar). Las dos reglas que mandan:
 *
 * 1. WhatsApp NUNCA reemplaza al correo ni lo frena: aquí no se lanza, no se
 *    espera nada del correo y un fallo sólo devuelve un resultado.
 * 2. Sólo sale si TODO se cumple: el servidor tiene WhatsApp prendido, la
 *    clienta (de este negocio) aceptó recibir mensajes por WhatsApp, tiene un
 *    celular válido, el negocio tiene cuota este mes y la hora sigue viva.
 *
 * La fila de `envios_a_clientes` (tipo, canal "whatsapp", categoría
 * "servicio", referencia = id de la cita) es el candado contra duplicados y
 * la cuenta de la cuota (`lib/envios-a-clientes.ts`, `lib/whatsapp-cuotas.ts`).
 */

export type ResultadoDeWhatsappDeCita =
  | "enviado"
  | "apagado"
  | "sin-consentimiento"
  | "sin-telefono"
  | "sin-cuota"
  | "cita-no-vigente"
  | "ya-enviado"
  | "omitido"
  | "fallido"

export interface NegocioParaWhatsapp {
  name: string
  slug: string
  timezone: string | null | undefined
}

interface DatosDeLaCita {
  citaId: string
  /** Siempre el de la cita leída de la base, nunca uno que llegue de afuera. */
  businessId: string
  customerId: string | null | undefined
  negocio: NegocioParaWhatsapp
  /** Para los tests; por defecto, ahora. */
  ahora?: Date
}

/** "AAAA-MM-DD" → "miércoles 7 de octubre". Sin poder leerla, tal cual. */
export function fechaParaWhatsapp(fecha: string): string {
  const instante = new Date(`${fecha}T00:00:00.000Z`)
  if (Number.isNaN(instante.getTime())) return fecha
  return new Intl.DateTimeFormat("es-CL", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" })
    .format(instante)
    .replace(",", "")
}

const primerNombreDe = (nombre: string): string => nombre.trim().split(/\s+/)[0] || "Hola"

/** El resultado de WhatsApp como lo entiende `enviarAClientes` (el del correo): sin error, o con un código fijo. */
function comoResultadoDeEnvio(resultado: ResultadoDeWhatsapp): ResultadoDeEnvio {
  if (resultado.ok) return { data: { id: resultado.id }, error: null } as ResultadoDeEnvio
  return { data: null, error: { name: resultado.error, message: "", statusCode: null } } as unknown as ResultadoDeEnvio
}

async function mandar(
  tipo: Extract<TipoDeEnvio, "recordatorio" | "confirmacion-de-reserva">,
  datos: DatosDeLaCita,
  armar: (cliente: { nombre: string }, para: string) => Omit<PedidoDePlantilla, "para"> | null,
  citaVigente: boolean
): Promise<ResultadoDeWhatsappDeCita> {
  // Lo primero y sin tocar nada: sin las variables de entorno no pasa nada.
  if (!whatsappActivo()) return "apagado"
  try {
    const { businessId, citaId, negocio } = datos
    const ahora = datos.ahora ?? new Date()
    if (!datos.customerId) return "sin-consentimiento"

    // Cliente leído por id Y negocio: uno de otro negocio no existe para esta cita.
    const cliente = await prisma.customer.findFirst({
      where: { id: datos.customerId, businessId },
      select: { id: true, name: true, phone: true, whatsappConsentAt: true },
    })
    if (!cliente?.whatsappConsentAt) return "sin-consentimiento"
    const para = telefonoParaWhatsapp(cliente.phone)
    if (!para) return "sin-telefono"

    // El plan se lee acá, de la base y por el negocio de la cita: quien llama no lo pasa.
    const delNegocio = await prisma.business.findFirst({ where: { id: businessId }, select: { plan: true } })
    const cuota = await cuotaDisponible(prisma, businessId, delNegocio?.plan, ahora, negocio.timezone)
    if (!cuota.disponible) return "sin-cuota"

    if (citaVigente) {
      const viva = await prisma.appointment.findFirst({
        where: { id: citaId, businessId, status: { notIn: [...ESTADOS_SIN_RECORDATORIO] }, startTime: { gt: ahora } },
        select: { id: true },
      })
      if (!viva) return "cita-no-vigente"
    }

    const pedido = armar({ nombre: primerNombreDe(cliente.name) }, `+${para}`)
    if (!pedido) return "omitido"

    const resultado = await enviarAClientes({
      businessId,
      zona: negocio.timezone,
      tipo,
      canal: "whatsapp",
      referencia: citaId,
      customerId: cliente.id,
      ahora,
      enviar: async () => comoResultadoDeEnvio(await enviarPlantilla({ ...pedido, para: `+${para}` })),
    })
    if (resultado === "enviado") return "enviado"
    if (resultado === "ya-enviado") return "ya-enviado"
    return resultado === "omitido" ? "omitido" : "fallido"
  } catch (error) {
    registrarError(`mandando un WhatsApp "${tipo}"`, error)
    return "fallido"
  }
}

export interface DatosDelRecordatorio extends DatosDeLaCita {
  servicio: string
  /** "AAAA-MM-DD" y "HH:MM" en el reloj del negocio. */
  fecha: string
  hora: string
}

/**
 * El recordatorio del día antes (`recordatorio_de_hora`), con "Confirmo" y "No
 * puedo ir". Nunca lanza.
 */
export function recordarPorWhatsapp(datos: DatosDelRecordatorio): Promise<ResultadoDeWhatsappDeCita> {
  return mandar(
    "recordatorio",
    datos,
    (cliente) => {
      const confirmo = payloadDeBoton("confirmo", datos.citaId)
      const noVoy = payloadDeBoton("no-voy", datos.citaId)
      if (!confirmo || !noVoy) return null
      return {
        plantilla: "recordatorio_de_hora",
        variables: [cliente.nombre, datos.negocio.name, datos.servicio, fechaParaWhatsapp(datos.fecha), datos.hora],
        botones: [
          { tipo: "respuesta-rapida", indice: 0, payload: confirmo },
          { tipo: "respuesta-rapida", indice: 1, payload: noVoy },
        ],
      }
    },
    true
  )
}

export interface DatosDeLaConfirmacion extends DatosDelRecordatorio {
  /** El token en claro del enlace de la cita: va sólo en el botón. */
  token: string
}

/**
 * La confirmación de una reserva recién hecha (`confirmacion_de_reserva`), con
 * el botón al enlace de la cita. Es para una reserva confirmada: una "por
 * confirmar" no debe llamarla. Nunca lanza.
 */
export function confirmarReservaPorWhatsapp(datos: DatosDeLaConfirmacion): Promise<ResultadoDeWhatsappDeCita> {
  return mandar(
    "confirmacion-de-reserva",
    datos,
    (cliente) => ({
      plantilla: "confirmacion_de_reserva",
      variables: [cliente.nombre, datos.negocio.name, fechaParaWhatsapp(datos.fecha), datos.hora, datos.servicio],
      botones: [{ tipo: "enlace", indice: 0, sufijo: `reservar/${encodeURIComponent(datos.negocio.slug)}/cita/${datos.token}` }],
    }),
    false
  )
}
