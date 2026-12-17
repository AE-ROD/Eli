/**
 * Textos y formatos de la zona del administrador (`/plataforma`). Puros y sin
 * nada del servidor: los usan las pantallas (componentes de cliente) y las
 * rutas por igual.
 */

/** Las duraciones que se pueden regalar. La base lo exige con un CHECK (`meses IN (1, 3, 6, 12)`). */
export const MESES_DE_UN_CODIGO = [1, 3, 6, 12] as const
export type MesesDeUnCodigo = (typeof MESES_DE_UN_CODIGO)[number]

const ZONA = "America/Santiago"

/** El año de una fecha en la hora de Chile (el 31 de diciembre a las 22:00 de Chile ya es enero en UTC). */
function anioEnChile(fecha: Date): string {
  return fecha.toLocaleDateString("es-CL", { year: "numeric", timeZone: ZONA })
}

/**
 * `23 de diciembre`, en la hora de Chile; con el año (`16 de diciembre de
 * 2027`) cuando no es el año en curso en Chile: un código de 12 meses o una
 * renovación en enero no se leen como si fueran de este año.
 */
export function diaLargo(fecha: Date | string, ahora: Date = new Date()): string {
  const dia = new Date(fecha)
  if (anioEnChile(dia) !== anioEnChile(ahora)) return diaLargoConAnio(dia)
  return dia.toLocaleDateString("es-CL", { day: "numeric", month: "long", timeZone: ZONA })
}

/** `23 de diciembre de 2026`, en la hora de Chile. */
export function diaLargoConAnio(fecha: Date | string): string {
  return new Date(fecha).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: ZONA })
}

export function textoDeMeses(meses: number): string {
  return meses === 1 ? "1 mes" : `${meses} meses`
}

/**
 * El mensaje sugerido para mandarle el código a quien lo recibe. Lleva la
 * dirección directa de «Activar mi plan» (`/dashboard/plan`, donde está el
 * canje): con el cobro apagado ningún botón del panel lleva ahí.
 */
export function mensajeParaEnviarElCodigo(codigo: string, meses: number, venceCanjeEn: Date | string, ahora: Date = new Date()): string {
  return (
    `Hola, este es tu código para activar ${textoDeMeses(meses)} de Eli: ${codigo}. ` +
    `Vale hasta el ${diaLargo(venceCanjeEn, ahora)}. Se usa una sola vez: entra a tu cuenta en eliagenda.com ` +
    `(o créala), abre eliagenda.com/dashboard/plan («Activar mi plan») y toca «¿Tienes algún código?»`
  )
}

/** Lo que dice la lista de suscriptores de cada estado de acceso (los ids son los de `lib/plataforma-estados.ts`). */
export const NOMBRE_DEL_ESTADO_DE_ACCESO = {
  prueba: "En prueba",
  codigo: "Con código",
  "gracia-inicial": "Gracia inicial",
  activa: "Suscripción activa",
  "pago-fallido": "Pago fallido",
  cancelada: "Cancelada",
  "sin-acceso": "Sin acceso",
} as const

/**
 * El estado de un negocio con su fecha: "En prueba hasta el 23 de diciembre",
 * o "Con código hasta el 16 de diciembre de 2027 (12 meses)" si no es de este
 * año en Chile (`diaLargo`).
 */
export function textoDelEstadoDeAcceso(
  estado: { tipo: string; hasta: string | null; meses: number | null },
  ahora: Date = new Date()
): string {
  const nombre = (NOMBRE_DEL_ESTADO_DE_ACCESO as Record<string, string>)[estado.tipo] ?? "Sin acceso"
  if (!estado.hasta) return nombre
  const dia = diaLargo(estado.hasta, ahora)
  switch (estado.tipo) {
    case "prueba":
      return `${nombre} hasta el ${dia}`
    case "codigo":
      return `${nombre} hasta el ${dia}${estado.meses ? ` (${textoDeMeses(estado.meses)})` : ""}`
    case "activa":
      return `${nombre} (renueva el ${dia})`
    case "cancelada":
    case "gracia-inicial":
      return `${nombre} hasta el ${dia}`
    case "pago-fallido":
      // Hasta cuándo dura la gracia del pago: después queda sin acceso.
      return `${nombre} (con acceso hasta el ${dia})`
    default:
      return nombre
  }
}

export const ESTADOS_DE_CODIGO = ["disponible", "vencido", "canjeado", "anulado"] as const
export type EstadoDeCodigo = (typeof ESTADOS_DE_CODIGO)[number]

/** Lo que dice la lista de códigos de cada estado. */
export const NOMBRE_DEL_ESTADO_DE_CODIGO = {
  disponible: "Disponible",
  vencido: "Vencido",
  canjeado: "Canjeado",
  anulado: "Anulado",
} as const
