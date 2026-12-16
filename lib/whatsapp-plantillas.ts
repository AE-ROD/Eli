/**
 * Las plantillas de WhatsApp de Eli: el NOMBRE y el TEXTO EXACTO que el dueño
 * crea en Meta (`docs/whatsapp-plantillas.md`). Meta sólo deja mandar una
 * plantilla aprobada, y la aprueba por su texto: si acá se cambia una palabra,
 * hay que crear la plantilla de nuevo en Meta. Un test fija los textos.
 *
 * Sin servidor ni llaves: lo usan `lib/whatsapp.ts` (que arma el pedido) y el
 * documento para el dueño.
 *
 * Un solo número de Eli para todos los negocios: el nombre del negocio va
 * DENTRO del texto ("Salón X vía Eli"), no en el remitente.
 *
 * No hay plantilla de "cambio de hora": el correo `enviarAvisoDeCambioDelCliente`
 * es un aviso AL NEGOCIO (el cliente canceló o reagendó), no al cliente. Si un
 * día el local le avisa por WhatsApp a quien movió su hora, se agrega acá.
 */

export const IDIOMA_DE_LAS_PLANTILLAS = "es"

/** La página pública de Eli: la base del botón con enlace de `confirmacion_de_reserva`. */
export const BASE_DEL_BOTON_DE_ENLACE = "https://eliagenda.com/"

export type NombreDePlantilla = "recordatorio_de_hora" | "confirmacion_de_reserva"

export interface BotonDeRespuestaRapida {
  tipo: "respuesta-rapida"
  texto: string
}

export interface BotonDeEnlace {
  tipo: "enlace"
  texto: string
  /** La URL que se crea en Meta; `{{1}}` es lo que Eli completa en cada envío. */
  url: string
}

export interface PlantillaDeWhatsapp {
  nombre: NombreDePlantilla
  categoria: "UTILITY"
  idioma: typeof IDIOMA_DE_LAS_PLANTILLAS
  /** El cuerpo tal cual se pega en Meta, con sus `{{n}}`. */
  cuerpo: string
  /** Texto fijo al pie (sin variables). */
  pie: string
  /** Cuántas variables `{{n}}` tiene el cuerpo. */
  variables: number
  /** Un ejemplo por variable: Meta los pide al crear la plantilla. */
  ejemplos: readonly string[]
  /** Cada botón, en el orden en que se crean (su índice es su posición). */
  botones: readonly (BotonDeRespuestaRapida | BotonDeEnlace)[]
}

export const BOTON_CONFIRMO = "Confirmo"
export const BOTON_NO_PUEDO_IR = "No puedo ir"

/** El largo máximo del pie que acepta Meta (texto fijo, sin variables). */
export const LARGO_MAXIMO_DEL_PIE = 60

/** Lo que dice el pie para darse de baja: responder "BAJA" (`lib/whatsapp-baja.ts`). */
export const PIE_DE_LA_BAJA = "Responde BAJA para no recibir más mensajes."

/**
 * Un pie corto y fijo, igual en todas: deja claro que el mensaje viene vía Eli
 * y cómo dejar de recibirlos. 52 caracteres (Meta acepta hasta 60; un test lo fija).
 */
export const PIE = `Vía Eli. ${PIE_DE_LA_BAJA}`

export const PLANTILLAS: Record<NombreDePlantilla, PlantillaDeWhatsapp> = {
  recordatorio_de_hora: {
    nombre: "recordatorio_de_hora",
    categoria: "UTILITY",
    idioma: IDIOMA_DE_LAS_PLANTILLAS,
    cuerpo:
      "Hola {{1}}, te escribimos de {{2}} para recordarte tu hora de {{3}}, {{4}} a las {{5}}. ¿Nos confirmas que vienes? Si no puedes, avísanos.",
    pie: PIE,
    variables: 5,
    ejemplos: ["María", "Salón Uno", "Corte de pelo", "miércoles 7 de octubre", "10:00"],
    botones: [
      { tipo: "respuesta-rapida", texto: BOTON_CONFIRMO },
      { tipo: "respuesta-rapida", texto: BOTON_NO_PUEDO_IR },
    ],
  },
  // El cuerpo NO termina en una variable (Meta lo rechaza) y el enlace a la
  // cita va en el botón, con la parte final dinámica: `reservar/<negocio>/cita/<token>`.
  confirmacion_de_reserva: {
    nombre: "confirmacion_de_reserva",
    categoria: "UTILITY",
    idioma: IDIOMA_DE_LAS_PLANTILLAS,
    cuerpo:
      "Hola {{1}}, tu reserva en {{2}} quedó agendada para {{3}} a las {{4}} ({{5}}). Si necesitas cambiarla, usa el botón de abajo.",
    pie: PIE,
    variables: 5,
    ejemplos: ["María", "Salón Uno", "miércoles 7 de octubre", "10:00", "Corte de pelo"],
    botones: [{ tipo: "enlace", texto: "Ver o cambiar mi hora", url: `${BASE_DEL_BOTON_DE_ENLACE}{{1}}` }],
  },
}
