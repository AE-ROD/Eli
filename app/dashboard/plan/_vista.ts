import type { MotivoDeAcceso } from "@/lib/acceso"
import type { PlanId } from "@/lib/planes"
import { calcularPrecio, formatearPesos } from "@/lib/precios"

/**
 * Qué pantalla de «Activar mi plan» le toca al negocio, y las frases de cada
 * una. Puro: lo arma `page.tsx` con lo que leyó de la base (`lib/acceso-servidor.ts`)
 * y lo pintan los componentes de `_componentes/`. Lenguaje simple: la dueña no es
 * técnica. Los precios salen de `lib/precios.ts`, siempre más IVA.
 */

export interface DatosDelPlan {
  /** `COBRO_ACTIVO_DESDE` está puesta: el cobro funciona. */
  cobroEncendido: boolean
  acceso: { tiene: boolean; motivo: MotivoDeAcceso; hasta: string | null; diasRestantes: number | null }
  /** La suscripción pagada, si hay (cualquier estado). */
  suscripcion: { estado: string; plan: PlanId; personas: number; periodoHasta: string | null } | null
  /** El código promocional que canjeó, si canjeó uno. */
  codigo: { meses: number } | null
  /** Cuándo termina la prueba o el período del código (`Business.pruebaTerminaEl`), ISO. */
  pruebaTerminaEl: string
  planDelNegocio: PlanId
  /** Con cuántas personas que atienden se propone calcular el precio. */
  personasSugeridas: number
  /** `Business.timezone`: las fechas se dicen en la hora del negocio. */
  zona: string
}

export type VistaDelPlan =
  /** Paga con tarjeta y la suscripción sigue: "Tu plan se renueva el X". */
  | "pagado"
  /** Dio de baja: sigue hasta el fin de lo pagado. */
  | "baja-dada"
  /** El cobro falló, está en los días de gracia. */
  | "pago-fallido"
  /** Tiene un código vigente: plan gratis hasta una fecha. */
  | "con-codigo"
  /** En prueba (o en la gracia de los negocios antiguos): puede activar su plan. */
  | "en-prueba"
  /** Modo sólo lectura: la prueba terminó y no activó nada. */
  | "sin-acceso"
  /** El cobro todavía no está encendido: nada se bloquea. */
  | "sin-cobro"

export function vistaDelPlan(datos: DatosDelPlan): VistaDelPlan {
  const { acceso, suscripcion, codigo } = datos
  if (!datos.cobroEncendido) return "sin-cobro"
  if (acceso.motivo === "suscripcion") return suscripcion?.estado === "cancelada" ? "baja-dada" : "pagado"
  if (acceso.motivo === "gracia-de-pago") return "pago-fallido"
  if (acceso.motivo === "codigo" && codigo) return "con-codigo"
  if (acceso.tiene) return "en-prueba"
  return "sin-acceso"
}

const MESES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
]

/**
 * «16 de diciembre de 2027», en la hora del negocio. Se arma a mano (no con
 * `toLocaleDateString`) para que no dependa de los datos de idioma del
 * servidor y el HTML del servidor coincida con el del navegador.
 */
export function fechaLarga(fecha: string | Date, zona: string): string {
  const instante = typeof fecha === "string" ? new Date(fecha) : fecha
  if (Number.isNaN(instante.getTime())) return ""
  let partes: Intl.DateTimeFormatPart[]
  try {
    partes = new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(instante)
  } catch {
    partes = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(instante)
  }
  const valor = (tipo: string) => Number(partes.find((parte) => parte.type === tipo)?.value)
  return `${valor("day")} de ${MESES[valor("month") - 1]} de ${valor("year")}`
}

/** «1 mes», «12 meses». */
export function textoDeMeses(meses: number): string {
  return meses === 1 ? "1 mes" : `${meses} meses`
}

/** «1 día», «3 días». */
export function textoDeDias(dias: number): string {
  return dias === 1 ? "1 día" : `${dias} días`
}

/** «$34.990 + IVA al mes» para un plan y unas personas. */
export function montoMensual(plan: PlanId, personas: number): string {
  return `${formatearPesos(calcularPrecio(Math.max(1, personas), plan).total)} + IVA al mes`
}

const nombre = (plan: PlanId) => (plan === "equipo" ? "Equipo" : "Independiente")

/** Las frases de cada pantalla. Una función por frase que lleva datos; el resto, texto fijo. */
export const FRASES = {
  titulo: "Activar mi plan",
  subtitulo: "Elige tu plan y paga con tarjeta, o canjea un código si tienes uno.",
  pagoNoDisponible: "El pago todavía no está disponible. Escríbenos y te ayudamos.",
  sinConexion: "No pudimos conectarnos. Revisa tu internet e intenta de nuevo.",
  errorGenerico: "Algo salió mal. Intenta de nuevo en un momento.",
  soloLaDueña: "El plan lo gestiona la dueña del negocio. Avísale si hay algo que activar.",

  activar: {
    encabezado: "Tu plan",
    plan: "¿Qué plan quieres?",
    personas: "¿Cuántas personas atienden?",
    ayudaPersonas: (plan: PlanId) =>
      plan === "independiente"
        ? "El plan Independiente es para atender solo: una persona."
        : "Cuentas a los profesionales y a ti, si también atiendes. Desde la sexta persona se suma un adicional.",
    total: "Pagarías cada mes",
    iva: "Los precios no incluyen IVA (se suma el 19 %).",
    pagar: "Pagar con tarjeta",
    tarjetaSegura: "Pagas en la página de Mercado Pago: tu tarjeta nunca pasa por Eli.",
    tienesCodigo: "¿Tienes algún código?",
  },

  enPrueba: (dias: number, fecha: string) =>
    dias > 0 ? `Te quedan ${textoDeDias(dias)} para activar tu plan (hasta el ${fecha}). Mientras tanto, usas Eli completo.` : `Puedes usar Eli completo hasta el ${fecha}.`,
  sinCobro: "Todavía no se cobra: tu negocio sigue funcionando completo. Cuando llegue el cobro te avisamos con tiempo.",

  codigo: {
    encabezado: "Canjear un código",
    campo: "Tu código",
    ayuda: "Escríbelo como te lo dieron. No importan las mayúsculas.",
    boton: "Canjear",
    cargando: "Canjeando tu código…",
    cerrar: "Cerrar",
  },

  bienvenida: {
    titulo: "¡Bienvenido a Eli!",
    plan: (meses: number) => `Tu plan Equipo por ${textoDeMeses(meses)}`,
    vale: (fecha: string) => `Vale hasta el ${fecha}`,
    boton: "Ir a mi panel",
  },

  pagado: {
    titulo: (plan: PlanId) => `Tu plan ${nombre(plan)} está activo`,
    renueva: (plan: PlanId, fecha: string) => `Tu plan ${nombre(plan)} se renueva el ${fecha}.`,
    boton: "Dar de baja",
  },

  baja: {
    titulo: "¿Quieres dar de baja tu plan?",
    detalle: (fecha: string) =>
      `Tu plan sigue activo hasta el ${fecha}. Después de esa fecha tu negocio queda en modo sólo lectura y no se borra nada.`,
    confirmar: "Sí, dar de baja",
    cancelar: "Mejor no",
    listo: "Listo, diste de baja tu plan. Puedes volver a activarlo cuando quieras.",
    dadaDeBaja: (fecha: string) => `Diste de baja tu plan. Sigue activo hasta el ${fecha}.`,
    volver: "Volver a activar mi plan",
  },

  conCodigo: {
    titulo: "Tu plan Equipo es gratis por ahora",
    detalle: (fecha: string) => `Tu plan Equipo gratis hasta el ${fecha} (código).`,
    aviso: "Cuando se acerque el fin puedes seguir con un plan de pago. No pierdes nada de lo que cargaste.",
    boton: "Activar mi plan de pago",
  },

  pagoFallido: {
    titulo: "No pudimos cobrar tu tarjeta",
    detalle: (dias: number) => `Tienes ${textoDeDias(dias)} para actualizarla. Mientras tanto, usas Eli con normalidad.`,
    boton: "Actualizar mi tarjeta",
  },

  sinAcceso: {
    titulo: "Tu prueba terminó",
    detalle: "Activa tu plan para seguir agendando; tus datos están a salvo. Mientras tanto puedes mirar todo, pero no agendar ni cobrar.",
  },

  resultado: {
    confirmando: "Estamos confirmando tu pago…",
    ok: "¡Listo! Tu plan está activo",
    okDetalle: "Gracias. Ya puedes seguir agendando con tranquilidad.",
    pendiente: "Estamos confirmando tu pago",
    pendienteDetalle: "Todavía no nos llega la confirmación. Te avisamos por correo apenas se confirme; no tienes que hacer nada más.",
    rechazado: "No se pudo completar el pago",
    rechazadoDetalle: "No te cobramos nada. Puedes intentarlo de nuevo con la misma u otra tarjeta.",
    irAlPanel: "Ir a mi panel",
    reintentar: "Volver a intentar",
  },
} as const
