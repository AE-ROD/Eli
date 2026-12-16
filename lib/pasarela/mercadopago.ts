import { createHash } from "node:crypto"
import type { PlanId } from "@/lib/planes"
import { registrarError } from "@/lib/registro-de-errores"
import { urlBase } from "@/lib/url-base"
import { descripcionDelCobro } from "@/lib/pasarela/monto"

/**
 * (servidor) Mercado Pago, Suscripciones (`preapproval`), con `fetch` nativo.
 * El access token es una llave secreta: sólo existe acá, en el servidor, y no
 * se escribe en ningún log. La tarjeta se ingresa en la página de Mercado
 * Pago (`init_point`); Eli sólo guarda el id de la suscripción.
 *
 * Todo apagado mientras falten `MERCADOPAGO_ACCESS_TOKEN` y
 * `MERCADOPAGO_WEBHOOK_SECRET` (`pasarelaActiva()`): ninguna función de acá
 * llama a la red sin ellas.
 *
 * NINGUNA función lanza: devuelven `{ ok: false, motivo }`. Los errores se
 * registran con un texto fijo (`registrarError`), sin tokens ni correos.
 *
 * FORMAS DE LA API. La documentación oficial de Mercado Pago no se pudo abrir
 * desde el entorno donde se escribió esto (el sitio estaba bloqueado), así que
 * las formas de abajo salen de las páginas de referencia de "Suscripciones" que
 * muestra el buscador (crear suscripción sin plan asociado, `POST /preapproval`)
 * y de la guía de integración. Lo que no se pudo confirmar va marcado
 * POR CONFIRMAR y está en `docs/mercadopago-pasos.md`. Páginas consultadas:
 *  - https://www.mercadopago.cl/developers/en/reference/subscriptions/_preapproval/post
 *  - https://www.mercadopago.cl/developers/en/docs/subscriptions/integration-configuration/subscription-no-associated-plan/pending-payments
 *  - https://www.mercadopago.com.ar/developers/en/docs/checkout-api-v2/notifications
 */

const API = "https://api.mercadopago.com"

/** Tiempo máximo de cada llamada a Mercado Pago. */
export const TIEMPO_DE_ESPERA_MS = 10_000

/** Los ids de Mercado Pago son alfanuméricos; se validan antes de armar una URL con ellos. */
const ID_VALIDO = /^[A-Za-z0-9_-]{1,64}$/

export interface ConfiguracionDeMercadoPago {
  accessToken: string
  webhookSecret: string
}

export function configuracionDeMercadoPago(): ConfiguracionDeMercadoPago | null {
  const accessToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim()
  const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim()
  return accessToken && webhookSecret ? { accessToken, webhookSecret } : null
}

/** ¿Están las dos variables? Sin ellas el cobro está apagado. */
export function pasarelaActiva(): boolean {
  return configuracionDeMercadoPago() !== null
}

export type MotivoDeFallo = "no-disponible" | "rechazada" | "no-encontrada" | "error"
export type Resultado<T> = ({ ok: true } & T) | { ok: false; motivo: MotivoDeFallo }

interface Respuesta {
  status: number
  json: unknown
}

/** Una llamada con tiempo de espera. `null` si la red falló o se pasó el tiempo. */
async function llamar(
  metodo: "GET" | "POST" | "PUT",
  ruta: string,
  cuerpo?: unknown,
  claveDeIdempotencia?: string
): Promise<Respuesta | null> {
  const config = configuracionDeMercadoPago()
  if (!config) return null

  const control = new AbortController()
  const reloj = setTimeout(() => control.abort(), TIEMPO_DE_ESPERA_MS)
  try {
    const respuesta = await fetch(`${API}${ruta}`, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        "Content-Type": "application/json",
        ...(claveDeIdempotencia ? { "X-Idempotency-Key": claveDeIdempotencia } : {}),
      },
      ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
      signal: control.signal,
    })
    let json: unknown = null
    try {
      json = await respuesta.json()
    } catch {
      // Sin cuerpo o no es JSON: el status alcanza.
    }
    return { status: respuesta.status, json }
  } catch (error) {
    registrarError("llamando a Mercado Pago", error)
    return null
  } finally {
    clearTimeout(reloj)
  }
}

function fallo(respuesta: Respuesta | null): { ok: false; motivo: MotivoDeFallo } {
  if (!respuesta) return { ok: false, motivo: "error" }
  if (respuesta.status === 404) return { ok: false, motivo: "no-encontrada" }
  if (respuesta.status >= 400 && respuesta.status < 500) return { ok: false, motivo: "rechazada" }
  return { ok: false, motivo: "error" }
}

const objeto = (valor: unknown): Record<string, unknown> | null =>
  valor && typeof valor === "object" && !Array.isArray(valor) ? (valor as Record<string, unknown>) : null
const texto = (valor: unknown): string | null => (typeof valor === "string" && valor ? valor : null)
const numero = (valor: unknown): number | null => (typeof valor === "number" && Number.isFinite(valor) ? valor : null)
const fecha = (valor: unknown): Date | null => {
  const t = texto(valor)
  const d = t ? new Date(t) : null
  return d && !Number.isNaN(d.getTime()) ? d : null
}

// ─── Crear ───────────────────────────────────────────────────────────────────

export interface DatosParaSuscribir {
  businessId: string
  /** El correo de la dueña: Mercado Pago lo pide (`payer_email`); no se guarda ni se registra. */
  emailDeLaDueña: string
  plan: PlanId
  personas: number
  /** Total mensual CON IVA, en pesos enteros, calculado en el servidor (`lib/pasarela/monto.ts`). */
  montoConIva: number
}

/**
 * Crea la suscripción en estado `pending` y devuelve la página de Mercado
 * Pago donde la dueña ingresa su tarjeta.
 *
 * `POST /preapproval` (suscripción SIN plan asociado). Cuerpo, según la
 * referencia: `reason`, `external_reference`, `payer_email`, `back_url`,
 * `status: "pending"` y `auto_recurring { frequency, frequency_type,
 * transaction_amount, currency_id }`. Respuesta: `id`, `status`, `init_point`.
 * POR CONFIRMAR: `currency_id: "CLP"` y que Chile acepte suscripciones sin
 * plan asociado con `status: "pending"` (si no, hay que crear antes un plan
 * con `POST /preapproval_plan`); que `X-Idempotency-Key` se admita en este
 * endpoint (si no, la cabecera se ignora sin daño).
 *
 * Idempotencia: la clave cambia cada hora para el mismo negocio, plan, personas
 * y monto; un doble clic no crea dos suscripciones.
 */
export async function crearSuscripcion(
  datos: DatosParaSuscribir,
  ahora: Date = new Date()
): Promise<Resultado<{ urlDePago: string; id: string }>> {
  if (!pasarelaActiva()) return { ok: false, motivo: "no-disponible" }

  const clave = createHash("sha256")
    .update(`${datos.businessId}|${datos.plan}|${datos.personas}|${datos.montoConIva}|${Math.floor(ahora.getTime() / 3_600_000)}`)
    .digest("hex")

  const respuesta = await llamar(
    "POST",
    "/preapproval",
    {
      reason: descripcionDelCobro(datos.plan, datos.personas),
      external_reference: datos.businessId,
      payer_email: datos.emailDeLaDueña,
      back_url: `${urlBase()}/dashboard/plan/resultado`,
      status: "pending",
      auto_recurring: {
        frequency: 1,
        frequency_type: "months",
        transaction_amount: datos.montoConIva,
        currency_id: "CLP",
      },
    },
    clave
  )
  if (!respuesta || respuesta.status < 200 || respuesta.status >= 300) return fallo(respuesta)

  const cuerpo = objeto(respuesta.json)
  const id = texto(cuerpo?.id)
  const urlDePago = texto(cuerpo?.init_point)
  // Sólo se manda a la persona a una página https: nunca a lo que diga una respuesta rara.
  if (!id || !ID_VALIDO.test(id) || !urlDePago || !urlDePago.startsWith("https://")) return { ok: false, motivo: "error" }
  return { ok: true, id, urlDePago }
}

// ─── Leer ────────────────────────────────────────────────────────────────────

/** `pending` (sin tarjeta aún), `authorized`, `paused`, `cancelled`; otro valor llega tal cual. */
export interface SuscripcionDeMercadoPago {
  id: string
  estado: string
  /** El id del negocio que Eli puso al crearla. */
  referenciaExterna: string | null
  /** La descripción (`reason`) con que se creó. */
  descripcion: string | null
  /** El monto mensual (`auto_recurring.transaction_amount`). */
  monto: number | null
  /** La fecha del próximo cobro (`next_payment_date`). */
  proximoCobro: Date | null
}

/**
 * `GET /preapproval/{id}`: la suscripción real, que es lo único que se cree.
 * Campos usados: `id`, `status`, `external_reference`, `reason`,
 * `next_payment_date` y `auto_recurring.transaction_amount`.
 */
export async function leerSuscripcion(id: string): Promise<Resultado<{ suscripcion: SuscripcionDeMercadoPago }>> {
  if (!pasarelaActiva()) return { ok: false, motivo: "no-disponible" }
  if (!ID_VALIDO.test(id)) return { ok: false, motivo: "no-encontrada" }

  const respuesta = await llamar("GET", `/preapproval/${id}`)
  if (!respuesta || respuesta.status < 200 || respuesta.status >= 300) return fallo(respuesta)

  const cuerpo = objeto(respuesta.json)
  const estado = texto(cuerpo?.status)
  // Que la respuesta sea de la suscripción que se pidió.
  if (!cuerpo || !estado || texto(cuerpo.id) !== id) return { ok: false, motivo: "error" }

  return {
    ok: true,
    suscripcion: {
      id,
      estado,
      referenciaExterna: texto(cuerpo.external_reference),
      descripcion: texto(cuerpo.reason),
      monto: numero(objeto(cuerpo.auto_recurring)?.transaction_amount),
      proximoCobro: fecha(cuerpo.next_payment_date),
    },
  }
}

export interface PagoDeSuscripcion {
  /** La suscripción a la que pertenece el cobro. */
  suscripcionId: string
  /** Cómo quedó el cobro: aprobado, rechazado, en reintento u otra cosa (no cambia nada). */
  resultado: "aprobado" | "rechazado" | "otro"
}

/**
 * `GET /authorized_payments/{id}`: un cobro recurrente. Campos usados:
 * `preapproval_id`, `status` (`scheduled`, `processed`, `recycling`,
 * `cancelled`) y `payment.status` (`approved`, `rejected`...).
 * POR CONFIRMAR: nombres exactos de los estados y de los campos en Chile.
 * `recycling` es "Mercado Pago está reintentando": cuenta como rechazado.
 */
export async function leerPagoDeSuscripcion(id: string): Promise<Resultado<{ pago: PagoDeSuscripcion }>> {
  if (!pasarelaActiva()) return { ok: false, motivo: "no-disponible" }
  if (!ID_VALIDO.test(id)) return { ok: false, motivo: "no-encontrada" }

  const respuesta = await llamar("GET", `/authorized_payments/${id}`)
  if (!respuesta || respuesta.status < 200 || respuesta.status >= 300) return fallo(respuesta)

  const cuerpo = objeto(respuesta.json)
  const suscripcionId = texto(cuerpo?.preapproval_id)
  if (!cuerpo || !suscripcionId || !ID_VALIDO.test(suscripcionId)) return { ok: false, motivo: "error" }

  const estado = texto(cuerpo.status)
  const estadoDelPago = texto(objeto(cuerpo.payment)?.status)
  const resultado =
    estadoDelPago === "rejected" || estado === "recycling" ? "rechazado" : estado === "processed" && estadoDelPago === "approved" ? "aprobado" : "otro"
  return { ok: true, pago: { suscripcionId, resultado } }
}

// ─── Cancelar ────────────────────────────────────────────────────────────────

/**
 * `PUT /preapproval/{id}` con `{ status: "cancelled" }`. Una suscripción ya
 * cancelada se trata como hecha (idempotente). Es definitivo en Mercado Pago:
 * para volver, la dueña inicia una suscripción nueva.
 */
export async function cancelarSuscripcion(id: string): Promise<Resultado<object>> {
  if (!pasarelaActiva()) return { ok: false, motivo: "no-disponible" }
  if (!ID_VALIDO.test(id)) return { ok: false, motivo: "no-encontrada" }

  const respuesta = await llamar("PUT", `/preapproval/${id}`, { status: "cancelled" })
  if (!respuesta || respuesta.status < 200 || respuesta.status >= 300) return fallo(respuesta)
  return { ok: true }
}
