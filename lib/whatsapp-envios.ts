import { prisma } from "@/lib/prisma"
import { enviarAClientes, type TipoDeEnvio } from "@/lib/envios-a-clientes"
import type { ResultadoDeEnvio } from "@/lib/email"
import { registrarError } from "@/lib/registro-de-errores"
import { ESTADOS_SIN_RECORDATORIO } from "@/lib/recordatorios"
import { cuotaDisponible } from "@/lib/whatsapp-cuotas"
import { impedimentoParaWhatsapp, SELECCION_PARA_WHATSAPP, type ImpedimentoDeWhatsapp } from "@/lib/whatsapp-elegibilidad"
import { payloadDeBoton } from "@/lib/whatsapp-firma"
import { devolverLosTopes, frenoDeLosTopes, type FrenoDeWhatsapp } from "@/lib/whatsapp-topes"
import { LARGO_DEL_NEGOCIO, LARGO_DEL_SERVICIO, primerNombreSeguro, variableSegura } from "@/lib/whatsapp-variables"
import {
  configuracionDeWhatsapp,
  enviarPlantilla,
  falloAmbiguo,
  telefonoParaWhatsapp,
  type PedidoDePlantilla,
  type ResultadoDeWhatsapp,
} from "@/lib/whatsapp"

/**
 * (servidor) Los mensajes de WhatsApp que Eli manda por una cita: el
 * recordatorio (dentro del cron de recordatorios) y la confirmación de la
 * reserva (al reservar). Las dos reglas que mandan:
 *
 * 1. WhatsApp NUNCA reemplaza al correo ni lo frena: aquí no se lanza, no se
 *    espera nada del correo y un fallo sólo devuelve un resultado.
 * 2. Sólo sale si TODO se cumple, en este orden: el servidor tiene WhatsApp
 *    prendido; la clienta (de este negocio) aceptó recibir mensajes por
 *    WhatsApp y tiene un celular válido; la dueña del negocio confirmó su
 *    correo y el negocio tiene acceso (`lib/whatsapp-elegibilidad.ts`); el
 *    negocio tiene cuota este mes; la hora sigue viva; y, ya con el candado
 *    tomado, el número no pasó su tope de 24 horas ni la plataforma el suyo
 *    (`lib/whatsapp-topes.ts`, fallan cerrado).
 *
 * Quien reserva escribe su teléfono y marca la casilla, y nadie comprueba que
 * el número sea suyo: por eso las capas de arriba, la baja respondiendo "BAJA"
 * (`lib/whatsapp-baja.ts`) y las variables limpias (`lib/whatsapp-variables.ts`:
 * sin enlaces ni saltos de línea, que el texto lo pone un desconocido).
 *
 * La fila de `envios_a_clientes` (tipo, canal "whatsapp", categoría
 * "servicio", referencia = id de la cita) es el candado contra duplicados y
 * la cuenta de la cuota (`lib/envios-a-clientes.ts`, `lib/whatsapp-cuotas.ts`).
 * Se libera sólo si está claro que el mensaje NO salió (Meta lo rechazó con un
 * 4xx, o los topes lo frenaron antes de pedirlo). Con un fallo ambiguo (tiempo
 * agotado, red cortada, 5xx, 200 ilegible) se queda: pudo salir y cobrarse, y
 * reintentarlo lo cobraría dos veces (`falloAmbiguo` en `lib/whatsapp.ts`).
 */

export type ResultadoDeWhatsappDeCita =
  | "enviado"
  | "apagado"
  | "sin-consentimiento"
  | "sin-telefono"
  | ImpedimentoDeWhatsapp
  | "sin-cuota"
  | "cita-no-vigente"
  | FrenoDeWhatsapp
  | "ya-enviado"
  | "omitido"
  /** Falló sin saber si salió: el candado se queda y no se reintenta. */
  | "incierto"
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

/** El resultado de WhatsApp como lo entiende `enviarAClientes` (el del correo): sin error, o con un código fijo. */
function comoResultadoDeEnvio(resultado: ResultadoDeWhatsapp): ResultadoDeEnvio {
  if (resultado.ok) return { data: { id: resultado.id }, error: null } as ResultadoDeEnvio
  return { data: null, error: { name: resultado.error, message: "", statusCode: null } } as unknown as ResultadoDeEnvio
}

/** Un "no salió" claro, para cuando los topes frenan el envío antes de pedirlo a Meta. */
const NO_SALIO_POR_TOPE = { data: null, error: { name: "tope", message: "", statusCode: null } } as unknown as ResultadoDeEnvio

/** Lo que `armar` recibe: lo de la clienta y la cita, leído de la base. */
interface ParaArmar {
  /** Su primer nombre, ya limpio y recortado. */
  nombre: string
  /** La hora de inicio de la cita, de la base (sólo cuando se pidió que siga viva). */
  inicio: Date | null
}

async function mandar(
  tipo: Extract<TipoDeEnvio, "recordatorio" | "confirmacion-de-reserva">,
  datos: DatosDeLaCita,
  armar: (paraArmar: ParaArmar) => Omit<PedidoDePlantilla, "para"> | null,
  citaVigente: boolean
): Promise<ResultadoDeWhatsappDeCita> {
  // Lo primero y sin tocar nada: sin las variables de entorno no pasa nada.
  const config = configuracionDeWhatsapp()
  if (!config) return "apagado"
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

    // La dueña, el acceso y el plan se leen acá, de la base y por el negocio de la cita: quien llama no los pasa.
    const delNegocio = await prisma.business.findFirst({ where: { id: businessId }, select: SELECCION_PARA_WHATSAPP })
    const impedimento = impedimentoParaWhatsapp(delNegocio, ahora)
    if (impedimento) return impedimento
    const cuota = await cuotaDisponible(prisma, businessId, delNegocio?.plan, ahora, negocio.timezone)
    if (!cuota.disponible) return "sin-cuota"

    let inicio: Date | null = null
    if (citaVigente) {
      const viva = await prisma.appointment.findFirst({
        where: { id: citaId, businessId, status: { notIn: [...ESTADOS_SIN_RECORDATORIO] }, startTime: { gt: ahora } },
        select: { id: true, startTime: true },
      })
      if (!viva) return "cita-no-vigente"
      inicio = viva.startTime
    }

    const pedido = armar({ nombre: primerNombreSeguro(cliente.name), inicio })
    if (!pedido) return "omitido"

    // Los topes se piden ya con el candado tomado (dentro de `enviar`): una
    // segunda corrida que choca con el candado no gasta el cupo del número.
    const intento: { freno: FrenoDeWhatsapp | null; respuesta: ResultadoDeWhatsapp | null } = { freno: null, respuesta: null }
    const ambiguo = () => intento.respuesta !== null && falloAmbiguo(intento.respuesta)
    const resultado = await enviarAClientes({
      businessId,
      zona: negocio.timezone,
      tipo,
      canal: "whatsapp",
      referencia: citaId,
      customerId: cliente.id,
      ahora,
      enviar: async () => {
        intento.freno = await frenoDeLosTopes(`+${para}`, config.appSecret)
        if (intento.freno) return NO_SALIO_POR_TOPE
        intento.respuesta = await enviarPlantilla({ ...pedido, para: `+${para}` })
        // Meta lo rechazó y está claro que no salió: no gasta el cupo del número.
        if (!intento.respuesta.ok && !falloAmbiguo(intento.respuesta)) await devolverLosTopes(`+${para}`, config.appSecret)
        return comoResultadoDeEnvio(intento.respuesta)
      },
      quizasSalio: ambiguo,
    })
    if (resultado === "enviado") return "enviado"
    if (resultado === "ya-enviado") return "ya-enviado"
    if (resultado === "omitido") return "omitido"
    if (intento.freno) return intento.freno
    return ambiguo() ? "incierto" : "fallido"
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
    ({ nombre, inicio }) => {
      // La hora firmada es la de la base: si la cita se reagenda, este botón ya no la confirma.
      if (!inicio) return null
      const confirmo = payloadDeBoton("confirmo", datos.citaId, inicio)
      const noVoy = payloadDeBoton("no-voy", datos.citaId, inicio)
      if (!confirmo || !noVoy) return null
      return {
        plantilla: "recordatorio_de_hora",
        variables: [
          nombre,
          variableSegura(datos.negocio.name, LARGO_DEL_NEGOCIO),
          variableSegura(datos.servicio, LARGO_DEL_SERVICIO),
          fechaParaWhatsapp(datos.fecha),
          datos.hora,
        ],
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
    ({ nombre }) => ({
      plantilla: "confirmacion_de_reserva",
      variables: [
        nombre,
        variableSegura(datos.negocio.name, LARGO_DEL_NEGOCIO),
        fechaParaWhatsapp(datos.fecha),
        datos.hora,
        variableSegura(datos.servicio, LARGO_DEL_SERVICIO),
      ],
      botones: [{ tipo: "enlace", indice: 0, sufijo: `reservar/${encodeURIComponent(datos.negocio.slug)}/cita/${datos.token}` }],
    }),
    false
  )
}
