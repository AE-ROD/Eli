/**
 * Textos y formatos de la zona del administrador (`/plataforma`). Puros y sin
 * nada del servidor: los usan las pantallas (componentes de cliente) y las
 * rutas por igual.
 */

/** Las duraciones que se pueden regalar. La base lo exige con un CHECK (`meses IN (1, 3, 6, 12)`). */
export const MESES_DE_UN_CODIGO = [1, 3, 6, 12] as const
export type MesesDeUnCodigo = (typeof MESES_DE_UN_CODIGO)[number]

const ZONA = "America/Santiago"

/** `23 de diciembre`, en la hora de Chile. */
export function diaLargo(fecha: Date | string): string {
  return new Date(fecha).toLocaleDateString("es-CL", { day: "numeric", month: "long", timeZone: ZONA })
}

/** `23 de diciembre de 2026`, en la hora de Chile. */
export function diaLargoConAnio(fecha: Date | string): string {
  return new Date(fecha).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: ZONA })
}

export function textoDeMeses(meses: number): string {
  return meses === 1 ? "1 mes" : `${meses} meses`
}

/** El mensaje sugerido para mandarle el código a quien lo recibe. */
export function mensajeParaEnviarElCodigo(codigo: string, meses: number, venceCanjeEn: Date | string): string {
  return (
    `Hola, este es tu código para activar ${textoDeMeses(meses)} de Eli: ${codigo}. ` +
    `Vale hasta el ${diaLargo(venceCanjeEn)}. Se usa una sola vez: entra a eliagenda.com, ` +
    `ve a Configuración › Plan y toca «¿Tienes algún código?»`
  )
}

/** Lo que dice la lista de suscriptores de cada estado de acceso (los ids son los de `lib/plataforma-estados.ts`). */
export const NOMBRE_DEL_ESTADO_DE_ACCESO = {
  prueba: "En prueba",
  codigo: "Con código",
  activa: "Suscripción activa",
  "pago-fallido": "Pago fallido",
  cancelada: "Cancelada",
  "sin-acceso": "Sin acceso",
} as const

/** El estado de un negocio con su fecha: "En prueba hasta el 23 de diciembre". */
export function textoDelEstadoDeAcceso(estado: { tipo: string; hasta: string | null; meses: number | null }): string {
  const nombre = (NOMBRE_DEL_ESTADO_DE_ACCESO as Record<string, string>)[estado.tipo] ?? "Sin acceso"
  if (!estado.hasta) return nombre
  const dia = diaLargo(estado.hasta)
  switch (estado.tipo) {
    case "prueba":
      return `${nombre} hasta el ${dia}`
    case "codigo":
      return `${nombre} hasta el ${dia}${estado.meses ? ` (${textoDeMeses(estado.meses)})` : ""}`
    case "activa":
      return `${nombre} (renueva el ${dia})`
    case "cancelada":
      return `${nombre} hasta el ${dia}`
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
