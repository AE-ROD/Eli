import type { PlanId } from "@/lib/planes"
import { FRASES } from "./_vista"

/**
 * Lo que la pantalla de «Activar mi plan» le pide al servidor: canjear un
 * código (`POST /api/cuenta/codigo`), iniciar el pago, dar de baja y mirar la
 * suscripción (`/api/suscripcion/**`, de la pasarela). Cada función devuelve
 * `{ ok }` con el dato o el mensaje que se le dice a la persona; ninguna lanza.
 */

export type Resultado<T> = { ok: true; datos: T } | { ok: false; error: string; status?: number }

async function pedir<T>(url: string, init: RequestInit, leer: (cuerpo: unknown) => T | null): Promise<Resultado<T>> {
  let respuesta: Response
  try {
    respuesta = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } })
  } catch {
    return { ok: false, error: FRASES.sinConexion }
  }
  let cuerpo: unknown = null
  try {
    cuerpo = await respuesta.json()
  } catch {
    // Una respuesta sin cuerpo (o que no es JSON) no trae mensaje: se dice uno genérico.
  }
  if (!respuesta.ok) {
    const mensaje = (cuerpo as { error?: unknown } | null)?.error
    return { ok: false, status: respuesta.status, error: typeof mensaje === "string" && mensaje ? mensaje : FRASES.errorGenerico }
  }
  const datos = leer(cuerpo)
  return datos === null ? { ok: false, status: respuesta.status, error: FRASES.errorGenerico } : { ok: true, datos }
}

export interface CanjeHecho {
  plan: "equipo"
  meses: number
  /** ISO. */
  hasta: string
}

export function canjearCodigo(codigo: string): Promise<Resultado<CanjeHecho>> {
  return pedir("/api/cuenta/codigo", { method: "POST", body: JSON.stringify({ codigo }) }, (cuerpo) => {
    const { meses, hasta } = (cuerpo ?? {}) as { meses?: unknown; hasta?: unknown }
    return typeof meses === "number" && typeof hasta === "string" ? { plan: "equipo", meses, hasta } : null
  })
}

/** Sólo se manda a la pasarela una dirección https: lo que llegue de otra forma no se abre. */
export function esUrlDePagoSegura(valor: unknown): valor is string {
  if (typeof valor !== "string") return false
  try {
    return new URL(valor).protocol === "https:"
  } catch {
    return false
  }
}

export async function iniciarPago(plan: PlanId, personas: number): Promise<Resultado<{ urlDePago: string }>> {
  const resultado = await pedir("/api/suscripcion/iniciar", { method: "POST", body: JSON.stringify({ plan, personas }) }, (cuerpo) => {
    const url = (cuerpo as { urlDePago?: unknown } | null)?.urlDePago
    return esUrlDePagoSegura(url) ? { urlDePago: url } : null
  })
  // 503: la pasarela todavía no está conectada. No es culpa de quien paga.
  if (!resultado.ok && resultado.status === 503) return { ok: false, status: 503, error: FRASES.pagoNoDisponible }
  return resultado
}

export function darDeBaja(): Promise<Resultado<true>> {
  return pedir("/api/suscripcion/cancelar", { method: "POST", body: "{}" }, () => true)
}

/** Lo que la pantalla de resultado necesita de `GET /api/suscripcion`. */
export interface SuscripcionVista {
  /** `activa`, `pago-fallido`, `cancelada`, o `null` si el servidor todavía no sabe de ella. */
  estado: string | null
}

/**
 * `GET /api/suscripcion` la arma el agente de la pasarela. Se acepta el estado
 * suelto (`{ estado }`) o dentro de `suscripcion` (`{ suscripcion: { estado } | null }`).
 */
export function leerEstadoDeLaRespuesta(cuerpo: unknown): SuscripcionVista {
  const crudo = cuerpo as { estado?: unknown; suscripcion?: { estado?: unknown } | null } | null
  const estado = crudo?.suscripcion?.estado ?? crudo?.estado
  return { estado: typeof estado === "string" ? estado : null }
}

export function leerSuscripcion(): Promise<Resultado<SuscripcionVista>> {
  return pedir("/api/suscripcion", { method: "GET" }, leerEstadoDeLaRespuesta)
}

/** Espera a que `promesa` termine y, además, al menos `ms`: la pantalla de carga se alcanza a ver. */
export async function esperarAlMenos<T>(promesa: Promise<T>, ms: number): Promise<T> {
  const [resultado] = await Promise.all([promesa, new Promise<void>((listo) => setTimeout(listo, ms))])
  return resultado
}

/** El tiempo mínimo que se ve la pantalla de carga del canje. Con "reducir movimiento" no se espera de más. */
export const ESPERA_MINIMA_DEL_CANJE_MS = 1200

export const REINTENTO_DE_LA_CONFIRMACION_MS = 2000
export const TOPE_DE_LA_CONFIRMACION_MS = 20_000

/**
 * Pregunta por la suscripción cada `cada` ms hasta que esté `activa` o pasen
 * `tope` ms (el webhook de la pasarela puede tardar). `confirmada: false` al
 * final del plazo no es un error: se le dice "te avisamos por correo".
 */
export async function esperarLaConfirmacion(opciones: {
  leer?: () => Promise<Resultado<SuscripcionVista>>
  dormir?: (ms: number) => Promise<void>
  cada?: number
  tope?: number
}): Promise<{ confirmada: boolean; estado: string | null }> {
  const leer = opciones.leer ?? leerSuscripcion
  const dormir = opciones.dormir ?? ((ms: number) => new Promise<void>((listo) => setTimeout(listo, ms)))
  const cada = opciones.cada ?? REINTENTO_DE_LA_CONFIRMACION_MS
  const tope = opciones.tope ?? TOPE_DE_LA_CONFIRMACION_MS

  let transcurrido = 0
  let estado: string | null = null
  for (;;) {
    const respuesta = await leer()
    if (respuesta.ok) {
      estado = respuesta.datos.estado
      if (estado === "activa") return { confirmada: true, estado }
    }
    if (transcurrido >= tope) return { confirmada: false, estado }
    await dormir(cada)
    transcurrido += cada
  }
}
