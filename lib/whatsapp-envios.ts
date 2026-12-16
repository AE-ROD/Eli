import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { cobroActivoDesde } from "@/lib/acceso"
import { enviarAClientes, type TipoDeEnvio } from "@/lib/envios-a-clientes"
import type { ResultadoDeEnvio } from "@/lib/email"
import { registrarError } from "@/lib/registro-de-errores"
import { ESTADOS_SIN_RECORDATORIO } from "@/lib/recordatorios"
import { numeroDadoDeBaja } from "@/lib/whatsapp-baja"
import { cuotaDisponible } from "@/lib/whatsapp-cuotas"
import { impedimentoParaWhatsapp, SELECCION_PARA_WHATSAPP, type ImpedimentoDeWhatsapp } from "@/lib/whatsapp-elegibilidad"
import { payloadDeBoton } from "@/lib/whatsapp-firma"
import { devolverLosTopes, frenoDeLosTopes, type FrenoDeWhatsapp } from "@/lib/whatsapp-topes"
import { negocioSeguro, primerNombreSeguro, servicioSeguro } from "@/lib/whatsapp-variables"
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
 *    WhatsApp y tiene un celular válido; ese número NO pidió la baja
 *    (`bajas_de_whatsapp`, `lib/whatsapp-baja.ts`: vale aunque después se haya
 *    vuelto a marcar la casilla); la dueña del negocio confirmó su correo y el
 *    negocio tiene acceso, con la regla de `lib/acceso.ts`
 *    (`lib/whatsapp-elegibilidad.ts`); el negocio tiene cuota este mes; la cita
 *    sigue a la hora que dice el texto (y, el recordatorio, sigue viva); y, ya
 *    con el candado tomado, la cita sigue a esa hora y el número no pasó su
 *    tope de 24 horas ni la plataforma el suyo (`lib/whatsapp-topes.ts`,
 *    fallan cerrado).
 *
 * Quien reserva escribe su teléfono y marca la casilla, y nadie comprueba que
 * el número sea suyo: por eso las capas de arriba, la baja respondiendo "BAJA"
 * y las variables limpias (`lib/whatsapp-variables.ts`: sin enlaces, dominios,
 * correos, teléfonos ni saltos de línea, que el texto lo pone un desconocido).
 *
 * La hora del texto y la del botón son la MISMA: quien llama pasa el `inicio`
 * con que armó la fecha y la hora, los botones se firman con ese `inicio`, y si
 * la cita de la base ya no empieza ahí no se manda (`cita-cambio`; el cron la
 * toma de nuevo con su hora nueva, porque reagendar pone `reminderSentAt` en null).
 *
 * La fila de `envios_a_clientes` (tipo, canal "whatsapp", categoría
 * "servicio") es el candado contra duplicados y la cuenta de la cuota
 * (`lib/envios-a-clientes.ts`, `lib/whatsapp-cuotas.ts`). Su referencia: la
 * confirmación de la reserva, el id de la cita (una vez por cita); el
 * recordatorio, `<id de la cita>@<inicio en ms>` (una vez por cita Y hora: una
 * cita reagendada recibe el recordatorio de su hora nueva).
 * Se libera sólo si está claro que el mensaje NO salió (Meta lo rechazó con un
 * 4xx, la cita cambió de hora o los topes lo frenaron antes de pedirlo). Con
 * un fallo ambiguo (tiempo agotado, red cortada, 5xx, 200 ilegible) se queda:
 * pudo salir y cobrarse, y reintentarlo lo cobraría dos veces (`falloAmbiguo`
 * en `lib/whatsapp.ts`).
 */

export type ResultadoDeWhatsappDeCita =
  | "enviado"
  | "apagado"
  | "sin-consentimiento"
  | "sin-telefono"
  /** El número respondió "BAJA" (y no "ALTA" después). */
  | "pidio-baja"
  | ImpedimentoDeWhatsapp
  | "sin-cuota"
  | "cita-no-vigente"
  /** La cita ya no empieza a la hora con que se armó el texto: no se manda una hora vieja. */
  | "cita-cambio"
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
  /**
   * La hora de inicio de la cita con que quien llama armó `fecha` y `hora` del
   * texto. Si la de la base ya no es ésta, no se manda (`cita-cambio`), y los
   * botones se firman con ésta: el texto y el botón dicen siempre la misma hora.
   */
  inicio: Date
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

/** Un "no salió" claro, para cuando la cita cambió de hora con el candado ya tomado. */
const NO_SALIO_POR_CAMBIO = { data: null, error: { name: "cita-cambio", message: "", statusCode: null } } as unknown as ResultadoDeEnvio

/** Lo que `armar` recibe: lo de la clienta y la cita. */
interface ParaArmar {
  /** Su primer nombre, ya limpio y recortado. */
  nombre: string
  /** La hora de inicio con que se armó el texto (la misma de la base, ya comprobada). */
  inicio: Date
}

const esFecha = (valor: unknown): valor is Date => valor instanceof Date && !Number.isNaN(valor.getTime())

/**
 * La referencia del candado: la confirmación, una vez por cita; el
 * recordatorio, una vez por cita y hora (`<citaId>@<inicio en ms>`).
 */
export function referenciaDelEnvio(tipo: "recordatorio" | "confirmacion-de-reserva", citaId: string, inicio: Date): string {
  return tipo === "recordatorio" ? `${citaId}@${inicio.getTime()}` : citaId
}

/**
 * Hasta cuánto antes de la hora de la cita pudo salir un recordatorio para
 * ESA hora: el cron corre una vez al día y toma las citas de "mañana" en la
 * zona del negocio, así que lo manda entre unas 14 y unas 45 horas antes
 * (según la zona). 48 horas, con margen.
 */
const ANTICIPO_MAXIMO_DEL_RECORDATORIO_MS = 48 * 3_600_000

/**
 * Transición: antes de que el candado llevara la hora, la referencia del
 * recordatorio era sólo el id de la cita. Una fila así, de las últimas 48
 * horas antes de `inicio`, es el recordatorio de esta misma hora: si se
 * reintenta el cron (el correo falló y liberó su marca), no se repite el
 * WhatsApp. Una fila más vieja era de otra hora (la cita se reagendó más
 * lejos) y no frena el recordatorio nuevo. Pasados dos días del despliegue
 * ya no encuentra nada y se puede quitar.
 */
async function yaSalioConLaReferenciaVieja(businessId: string, citaId: string, inicio: Date): Promise<boolean> {
  const fila = await prisma.envioAClientes.findFirst({
    where: {
      businessId,
      tipo: "recordatorio",
      canal: "whatsapp",
      referencia: citaId,
      enviadoAt: { gt: new Date(inicio.getTime() - ANTICIPO_MAXIMO_DEL_RECORDATORIO_MS) },
    },
    select: { id: true },
  })
  return fila !== null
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

    // La lista de bajas, por el número ya normalizado: vale aunque la casilla
    // se haya vuelto a marcar o la ficha tenga el número escrito de otra forma.
    if (await numeroDadoDeBaja(`+${para}`)) return "pidio-baja"

    // La dueña, el acceso y el plan se leen acá, de la base y por el negocio de la cita: quien llama no los pasa.
    const delNegocio = await prisma.business.findFirst({ where: { id: businessId }, select: SELECCION_PARA_WHATSAPP })
    const impedimento = impedimentoParaWhatsapp(delNegocio, ahora, cobroActivoDesde())
    if (impedimento) return impedimento
    const cuota = await cuotaDisponible(prisma, businessId, delNegocio?.plan, ahora, negocio.timezone)
    if (!cuota.disponible) return "sin-cuota"

    // La cita, por id Y negocio: viva (el recordatorio) y a la hora con que se armó el texto.
    const inicio = datos.inicio
    if (!esFecha(inicio)) return "omitido"
    const deLaCita: Prisma.AppointmentWhereInput = {
      id: citaId,
      businessId,
      ...(citaVigente && { status: { notIn: [...ESTADOS_SIN_RECORDATORIO] }, startTime: { gt: ahora } }),
    }
    const leida = await prisma.appointment.findFirst({ where: deLaCita, select: { startTime: true } })
    if (!leida) return "cita-no-vigente"
    if (leida.startTime.getTime() !== inicio.getTime()) return "cita-cambio"
    // Lo mismo, y además a la hora del texto: se vuelve a mirar con el candado tomado.
    const aLaMismaHora: Prisma.AppointmentWhereInput = { AND: [deLaCita, { startTime: inicio }] }

    const pedido = armar({ nombre: primerNombreSeguro(cliente.name), inicio })
    if (!pedido) return "omitido"

    if (tipo === "recordatorio" && (await yaSalioConLaReferenciaVieja(businessId, citaId, inicio))) return "ya-enviado"

    // Los topes se piden ya con el candado tomado (dentro de `enviar`): una
    // segunda corrida que choca con el candado no gasta el cupo del número.
    const intento: { freno: FrenoDeWhatsapp | null; cambio: boolean; respuesta: ResultadoDeWhatsapp | null } = {
      freno: null,
      cambio: false,
      respuesta: null,
    }
    const ambiguo = () => intento.respuesta !== null && falloAmbiguo(intento.respuesta)
    const resultado = await enviarAClientes({
      businessId,
      zona: negocio.timezone,
      tipo,
      canal: "whatsapp",
      referencia: referenciaDelEnvio(tipo, citaId, inicio),
      customerId: cliente.id,
      ahora,
      enviar: async () => {
        // Ya con el candado: si la cita se reagendó entretanto, no sale la hora
        // vieja y la fila se libera (no salió nada).
        const sigue = await prisma.appointment.findFirst({ where: aLaMismaHora, select: { id: true } })
        if (!sigue) {
          intento.cambio = true
          return NO_SALIO_POR_CAMBIO
        }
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
    if (intento.cambio) return "cita-cambio"
    if (intento.freno) return intento.freno
    return ambiguo() ? "incierto" : "fallido"
  } catch (error) {
    registrarError(`mandando un WhatsApp "${tipo}"`, error)
    return "fallido"
  }
}

export interface DatosDelRecordatorio extends DatosDeLaCita {
  servicio: string
  /** "AAAA-MM-DD" y "HH:MM" en el reloj del negocio, de `inicio`. */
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
      // La hora firmada es la del texto (y la de la base al mandar): si la cita
      // se reagenda después, este botón ya no confirma la hora nueva.
      const confirmo = payloadDeBoton("confirmo", datos.citaId, inicio)
      const noVoy = payloadDeBoton("no-voy", datos.citaId, inicio)
      if (!confirmo || !noVoy) return null
      return {
        plantilla: "recordatorio_de_hora",
        variables: [nombre, negocioSeguro(datos.negocio.name), servicioSeguro(datos.servicio), fechaParaWhatsapp(datos.fecha), datos.hora],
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
 * confirmar" no debe llamarla. Si la cita se reagendó antes de que salga (sale
 * después de responder), no sale con la hora vieja. Nunca lanza.
 */
export function confirmarReservaPorWhatsapp(datos: DatosDeLaConfirmacion): Promise<ResultadoDeWhatsappDeCita> {
  return mandar(
    "confirmacion-de-reserva",
    datos,
    ({ nombre }) => ({
      plantilla: "confirmacion_de_reserva",
      variables: [nombre, negocioSeguro(datos.negocio.name), fechaParaWhatsapp(datos.fecha), datos.hora, servicioSeguro(datos.servicio)],
      botones: [{ tipo: "enlace", indice: 0, sufijo: `reservar/${encodeURIComponent(datos.negocio.slug)}/cita/${datos.token}` }],
    }),
    false
  )
}
