import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { NextRequest } from "next/server"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { NEGOCIO, OTRO_NEGOCIO, pedido, sesiones } from "@/pruebas/datos"
import { firmaDeMercadoPago } from "@/lib/pasarela/firma"

/**
 * Casos de uso del cobro con Mercado Pago, de punta a punta: la base es la
 * falsa y Mercado Pago es un `fetch` simulado. El detalle para el dueño está en
 * `docs/casos-de-uso-cobro.md`, sección "Cobro con Mercado Pago".
 */

const mockGetServerSession = vi.fn()
vi.mock("next-auth", () => ({ getServerSession: (...args: unknown[]) => mockGetServerSession(...args) }))
vi.mock("@/lib/auth", () => ({ authOptions: {} }))

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

const correos = vi.hoisted(() => ({
  enviarPlanActivo: vi.fn(async () => null),
  enviarPagoFallido: vi.fn(async () => null),
  enviarPlanDadoDeBaja: vi.fn(async () => null),
}))
vi.mock("@/lib/email", () => correos)

const SECRETO = "secreto-de-prueba"
const TOKEN = "TEST-token-de-prueba"
const PROXIMO_COBRO = "2027-01-16T12:00:00.000-03:00"

/** Lo que "tiene" Mercado Pago: las suscripciones y los cobros que el fetch simulado devuelve. */
let suscripcionesDeMp: Record<string, Record<string, unknown>>
let cobrosDeMp: Record<string, Record<string, unknown>>
let llamadas: { metodo: string; ruta: string; cuerpo: Record<string, unknown> | null; cabeceras: Record<string, string> }[]
let caido: boolean

const json = (estado: number, cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status: estado })

const fetchSimulado = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
  const ruta = String(url).replace("https://api.mercadopago.com", "")
  const metodo = init?.method ?? "GET"
  llamadas.push({
    metodo,
    ruta,
    cuerpo: init?.body ? JSON.parse(String(init.body)) : null,
    cabeceras: Object.fromEntries(new Headers(init?.headers).entries()),
  })
  if (caido) throw new TypeError("fetch failed")

  if (metodo === "POST" && ruta === "/preapproval") {
    return json(201, { id: "pre-nueva", status: "pending", init_point: "https://www.mercadopago.cl/subscriptions/checkout?preapproval_id=pre-nueva" })
  }
  const suscripcion = /^\/preapproval\/([\w-]+)$/.exec(ruta)
  if (suscripcion) {
    const actual = suscripcionesDeMp[suscripcion[1]]
    if (!actual) return json(404, { message: "not found" })
    if (metodo === "PUT") {
      actual.status = (init?.body && JSON.parse(String(init.body)).status) ?? actual.status
      return json(200, actual)
    }
    return json(200, actual)
  }
  const cobro = /^\/authorized_payments\/([\w-]+)$/.exec(ruta)
  if (cobro) return cobrosDeMp[cobro[1]] ? json(200, cobrosDeMp[cobro[1]]) : json(404, {})
  return json(500, {})
})

/** Una suscripción de Mercado Pago como la creó Eli: negocio en `external_reference`, monto con IVA. */
const suscripcionDeMp = (id: string, extra: Record<string, unknown> = {}, referencia = NEGOCIO) => ({
  id,
  status: "authorized",
  external_reference: referencia,
  reason: "Eli · Plan Equipo (7 personas)",
  next_payment_date: PROXIMO_COBRO,
  auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: 53514, currency_id: "CLP" },
  ...extra,
})

const negocios = (extra: Record<string, unknown> = {}) => [
  { id: NEGOCIO, name: "Salón Uno", slug: "salon-uno", userId: "u-duena", plan: "independiente", teamSize: 1, address: "Av. 1", comuna: "Providencia", ...extra },
  { id: OTRO_NEGOCIO, name: "Salón Dos", slug: "salon-dos", userId: "u-otro", plan: "independiente", teamSize: 1, address: "Av. 2", comuna: "Maipú" },
]
const usuarios = [
  { id: "u-duena", name: "Dueña Uno", email: "duena@uno.cl", password: "x" },
  { id: "u-otro", name: "Dueño Dos", email: "duenio@dos.cl", password: "x" },
]

const filas = (negocio = NEGOCIO) => base.buscar("suscripcion", { businessId: negocio })
const negocioDe = (id = NEGOCIO) => base.buscar("business", { id })[0]

const URL_API = "http://localhost/api/suscripcion"
const iniciar = async (sesion: unknown, cuerpo: unknown) => {
  const { POST } = await import("./iniciar/route")
  mockGetServerSession.mockResolvedValueOnce(sesion)
  return POST(pedido(`${URL_API}/iniciar`, cuerpo))
}
const cancelar = async (sesion: unknown) => {
  const { POST } = await import("./cancelar/route")
  mockGetServerSession.mockResolvedValueOnce(sesion)
  return POST()
}
const leer = async (sesion: unknown) => {
  const { GET } = await import("./route")
  mockGetServerSession.mockResolvedValueOnce(sesion)
  return GET()
}

let numeroDeAviso = 0
/** Un aviso de Mercado Pago: con su firma (válida salvo que se pida otra cosa). */
async function aviso(tipo: string, id: string, opciones: { firma?: "valida" | "mala" | "ausente"; secreto?: string; ts?: number } = {}) {
  const { POST } = await import("../pasarela/mercadopago/webhook/route")
  const requestId = `req-${++numeroDeAviso}`
  const ts = String(opciones.ts ?? Date.now())
  const cabeceras = new Headers({ "x-request-id": requestId, "content-type": "application/json" })
  if (opciones.firma !== "ausente") {
    const v1 = opciones.firma === "mala" ? "0".repeat(64) : firmaDeMercadoPago(id, requestId, ts, opciones.secreto ?? SECRETO)
    cabeceras.set("x-signature", `ts=${ts},v1=${v1}`)
  }
  const request = new Request(`http://localhost/api/pasarela/mercadopago/webhook?data.id=${id}&type=${tipo}`, {
    method: "POST",
    headers: cabeceras,
    body: JSON.stringify({ type: tipo, action: "updated", data: { id } }),
  })
  return POST(request as unknown as NextRequest)
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv("MERCADOPAGO_ACCESS_TOKEN", TOKEN)
  vi.stubEnv("MERCADOPAGO_WEBHOOK_SECRET", SECRETO)
  vi.stubGlobal("fetch", fetchSimulado)
  suscripcionesDeMp = {}
  cobrosDeMp = {}
  llamadas = []
  caido = false
  base.reiniciar({ business: negocios(), user: usuarios })
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("(i) la dueña inicia una suscripción: el monto lo pone el servidor", () => {
  it("Equipo con 7 personas: 34.990 + 2 × 4.990 + IVA, redondeado, y se pasa a Mercado Pago; el monto del cliente se ignora", async () => {
    const respuesta = await iniciar(sesiones.dueña, { plan: "equipo", personas: 7, monto: 1, montoConIva: 1, transaction_amount: 1 })

    expect(respuesta.status).toBe(200)
    expect(await respuesta.json()).toEqual({ urlDePago: "https://www.mercadopago.cl/subscriptions/checkout?preapproval_id=pre-nueva" })

    expect(llamadas).toHaveLength(1)
    const [llamada] = llamadas
    expect([llamada.metodo, llamada.ruta]).toEqual(["POST", "/preapproval"])
    expect(llamada.cabeceras.authorization).toBe(`Bearer ${TOKEN}`)
    expect(llamada.cabeceras["x-idempotency-key"]).toMatch(/^[0-9a-f]{64}$/)
    expect(llamada.cuerpo).toMatchObject({
      reason: "Eli · Plan Equipo (7 personas)",
      external_reference: NEGOCIO,
      payer_email: "duena@uno.cl",
      back_url: "http://localhost:3000/dashboard/plan/resultado",
      auto_recurring: { frequency: 1, frequency_type: "months", transaction_amount: 53514, currency_id: "CLP" },
    })
    // Nada se escribe hasta que el webhook confirme.
    expect(filas()).toHaveLength(0)
  })

  it("Independiente siempre es 1 persona, aunque se pidan más", async () => {
    await iniciar(sesiones.dueña, { plan: "independiente", personas: 9 })
    expect(llamadas[0].cuerpo).toMatchObject({
      reason: "Eli · Plan Independiente (1 persona)",
      auto_recurring: { transaction_amount: 11888 },
    })
  })

  it("rechaza un plan o unas personas inválidos sin llamar a Mercado Pago", async () => {
    expect((await iniciar(sesiones.dueña, { plan: "gratis", personas: 1 })).status).toBe(400)
    expect((await iniciar(sesiones.dueña, { plan: "equipo", personas: 0 })).status).toBe(400)
    expect((await iniciar(sesiones.dueña, { plan: "equipo", personas: 201 })).status).toBe(400)
    expect((await iniciar(sesiones.dueña, { plan: "equipo", personas: 2.5 })).status).toBe(400)
    expect(llamadas).toHaveLength(0)
  })

  it("sin sesión es 401; con un plan ya activo, 409", async () => {
    expect((await iniciar(null, { plan: "equipo", personas: 5 })).status).toBe(401)

    base.reiniciar({
      business: negocios(),
      user: usuarios,
      suscripcion: [{ id: "s1", businessId: NEGOCIO, estado: "activa", proveedor: "mercadopago", plan: "equipo", personas: 5, periodoHasta: new Date("2027-01-16") }],
    })
    const respuesta = await iniciar(sesiones.dueña, { plan: "equipo", personas: 5 })
    expect(respuesta.status).toBe(409)
    expect(llamadas).toHaveLength(0)
  })

  it("una 'activa' cuyo período venció hace más que el margen de la renovación (el cobro nunca avisó) deja volver a pagar", async () => {
    base.reiniciar({
      business: negocios(),
      user: usuarios,
      suscripcion: [{ id: "s1", businessId: NEGOCIO, estado: "activa", proveedor: "mercadopago", proveedorSuscripcionId: "pre-1", plan: "independiente", personas: 1, periodoHasta: new Date("2026-01-16T15:00:00.000Z") }],
    })
    const respuesta = await iniciar(sesiones.dueña, { plan: "independiente", personas: 1 })
    expect(respuesta.status).toBe(200)
    expect(llamadas.map((l) => `${l.metodo} ${l.ruta}`)).toEqual(["POST /preapproval"])
  })

  it("el plan que se paga tiene que poder ser el que se usa: Independiente con equipo o invitaciones, 409 y no se abre el pago", async () => {
    base.reiniciar({
      business: negocios({ plan: "equipo", teamSize: 7 }),
      user: usuarios,
      businessMember: [{ id: "m1", businessId: NEGOCIO, userId: "u-otro", role: "worker", archivadoEn: null }],
    })
    const conEquipo = await iniciar(sesiones.dueña, { plan: "independiente", personas: 1 })
    expect(conEquipo.status).toBe(409)
    expect((await conEquipo.json()).error).toMatch(/un integrante/)

    base.reiniciar({
      business: negocios({ plan: "equipo", teamSize: 7 }),
      user: usuarios,
      workerInvitation: [{ id: "i1", businessId: NEGOCIO, email: "x@y.cl", name: "X", role: "worker", tokenHash: "h", acceptedAt: null, expiresAt: new Date("2030-01-01") }],
    })
    const conInvitacion = await iniciar(sesiones.dueña, { plan: "independiente", personas: 1 })
    expect(conInvitacion.status).toBe(409)
    expect((await conInvitacion.json()).error).toMatch(/invitación pendiente/)
    expect(llamadas).toHaveLength(0)
  })

  it("Equipo con sedes activas: 409 (primero pasar a Equipo eligiendo la sede) y no se abre el pago", async () => {
    base.reiniciar({
      business: negocios(),
      user: usuarios,
      sede: [{ id: "sede-1", businessId: NEGOCIO, nombre: "Centro", activo: true }],
    })
    const respuesta = await iniciar(sesiones.dueña, { plan: "equipo", personas: 5 })
    expect(respuesta.status).toBe(409)
    expect((await respuesta.json()).error).toMatch(/primero pasa a Equipo desde Configuración › Plan/)
    expect(llamadas).toHaveLength(0)

    // Con la sede ya inactiva, sí.
    base.reiniciar({ business: negocios(), user: usuarios, sede: [{ id: "sede-1", businessId: NEGOCIO, nombre: "Centro", activo: false }] })
    expect((await iniciar(sesiones.dueña, { plan: "equipo", personas: 5 })).status).toBe(200)
  })

  it("si Mercado Pago no responde, 502 y no se escribe nada", async () => {
    caido = true
    const respuesta = await iniciar(sesiones.dueña, { plan: "equipo", personas: 5 })
    expect(respuesta.status).toBe(502)
    expect(filas()).toHaveLength(0)
  })
})

describe("(ii) webhook con firma válida y suscripción autorizada", () => {
  it("crea la Suscripción activa con periodoHasta, deja el plan pagado en el negocio y avisa; repetido, la misma fila y un solo correo", async () => {
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1")

    const primera = await aviso("subscription_preapproval", "pre-1")
    expect(primera.status).toBe(200)

    expect(filas()).toHaveLength(1)
    expect(filas()[0]).toMatchObject({
      estado: "activa",
      proveedor: "mercadopago",
      proveedorSuscripcionId: "pre-1",
      plan: "equipo",
      personas: 7,
    })
    expect((filas()[0].periodoHasta as Date).toISOString()).toBe(new Date(PROXIMO_COBRO).toISOString())
    expect(negocioDe()).toMatchObject({ plan: "equipo", teamSize: 7 })
    expect(correos.enviarPlanActivo).toHaveBeenCalledTimes(1)
    expect(correos.enviarPlanActivo).toHaveBeenCalledWith(expect.objectContaining({ emailUsuario: "duena@uno.cl", nombreDelPlan: "Equipo" }))

    const repetida = await aviso("subscription_preapproval", "pre-1")
    expect(repetida.status).toBe(200)
    expect(base.buscar("suscripcion", {})).toHaveLength(1)
    expect(correos.enviarPlanActivo).toHaveBeenCalledTimes(1)
  })

  it("no se cree lo que trae el aviso: sólo el id, y el estado sale de la consulta a la API", async () => {
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1", { status: "pending" })
    await aviso("subscription_preapproval", "pre-1")
    // El aviso decía "updated", pero la suscripción real todavía no está autorizada.
    expect(filas()).toHaveLength(0)
    expect(llamadas.map((l) => `${l.metodo} ${l.ruta}`)).toEqual(["GET /preapproval/pre-1"])
  })

  it("un monto que no corresponde a ningún plan no activa nada, pero queda en el registro de errores para revisarlo", async () => {
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1", { auto_recurring: { transaction_amount: 100 } })
    const consola = vi.spyOn(console, "error").mockImplementation(() => {})
    expect((await aviso("subscription_preapproval", "pre-1")).status).toBe(200)
    expect(filas()).toHaveLength(0)
    expect(negocioDe().plan).toBe("independiente")
    expect(consola).toHaveBeenCalledWith(expect.stringContaining("monto no cuadra"), expect.anything())
    consola.mockRestore()
  })
})

describe("(iii) firma inválida o ausente: 401 y nada cambia", () => {
  it.each([
    ["mala", { firma: "mala" as const }],
    ["ausente", { firma: "ausente" as const }],
    ["con otra clave", { secreto: "otra-clave" }],
    ["vieja", { ts: Date.now() - 2 * 3600 * 1000 }],
  ])("firma %s", async (_nombre, opciones) => {
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1")
    const respuesta = await aviso("subscription_preapproval", "pre-1", opciones)
    expect(respuesta.status).toBe(401)
    expect(fetchSimulado).not.toHaveBeenCalled()
    expect(filas()).toHaveLength(0)
    expect(negocioDe().plan).toBe("independiente")
    expect(correos.enviarPlanActivo).not.toHaveBeenCalled()
  })
})

describe("(iv) el negocio de la referencia no existe", () => {
  it("se ignora (200), no se crea nada y no se inventa un negocio", async () => {
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1", {}, "negocio-que-no-existe")
    const respuesta = await aviso("subscription_preapproval", "pre-1")
    expect(respuesta.status).toBe(200)
    expect(base.buscar("suscripcion", {})).toHaveLength(0)
    expect(base.buscar("business", {})).toHaveLength(2)
    expect(correos.enviarPlanActivo).not.toHaveBeenCalled()
  })
})

describe("(v) un cobro rechazado", () => {
  it("pasa a pago-fallido, conserva lo ya pagado y manda el correo una sola vez", async () => {
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1")
    await aviso("subscription_preapproval", "pre-1")
    const pagadoHasta = filas()[0].periodoHasta

    // Mercado Pago intenta el cobro siguiente y la tarjeta lo rechaza.
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1", { next_payment_date: "2027-02-16T12:00:00.000-03:00" })
    cobrosDeMp["cobro-1"] = { id: "cobro-1", preapproval_id: "pre-1", status: "recycling", payment: { status: "rejected" } }
    const respuesta = await aviso("subscription_authorized_payment", "cobro-1")
    expect(respuesta.status).toBe(200)

    expect(filas()[0].estado).toBe("pago-fallido")
    expect(filas()[0].periodoHasta).toEqual(pagadoHasta)
    expect(correos.enviarPagoFallido).toHaveBeenCalledTimes(1)
    expect(correos.enviarPagoFallido).toHaveBeenCalledWith(expect.objectContaining({ emailUsuario: "duena@uno.cl" }))

    await aviso("subscription_authorized_payment", "cobro-1")
    expect(correos.enviarPagoFallido).toHaveBeenCalledTimes(1)
  })

  it("un aviso viejo de la suscripción no tapa un pago fallido si el período no avanzó", async () => {
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1")
    await aviso("subscription_preapproval", "pre-1")
    cobrosDeMp["cobro-1"] = { id: "cobro-1", preapproval_id: "pre-1", status: "recycling", payment: { status: "rejected" } }
    await aviso("subscription_authorized_payment", "cobro-1")

    await aviso("subscription_preapproval", "pre-1") // mismo próximo cobro: nada nuevo se pagó
    expect(filas()[0].estado).toBe("pago-fallido")
  })

  it("un aviso de la suscripción con next_payment_date avanzado NO saca de pago-fallido sin un cobro aprobado", async () => {
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1")
    await aviso("subscription_preapproval", "pre-1")
    const pagadoHasta = filas()[0].periodoHasta
    // Mercado Pago rechaza la renovación y ya corrió el próximo cobro al mes siguiente.
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1", { next_payment_date: "2027-02-16T12:00:00.000-03:00" })
    cobrosDeMp["cobro-1"] = { id: "cobro-1", preapproval_id: "pre-1", status: "recycling", payment: { status: "rejected" } }
    await aviso("subscription_authorized_payment", "cobro-1")

    // Llega un "updated" de la suscripción (sigue autorizada), sin ningún cobro aprobado.
    await aviso("subscription_preapproval", "pre-1")

    expect(filas()[0].estado).toBe("pago-fallido")
    expect(filas()[0].periodoHasta).toEqual(pagadoHasta)
    expect(correos.enviarPlanActivo).toHaveBeenCalledTimes(1) // sólo el de la activación
  })

  it("en orden inverso (el aviso de la suscripción antes que el rechazo) tampoco regala un mes", async () => {
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1")
    await aviso("subscription_preapproval", "pre-1")
    const pagadoHasta = filas()[0].periodoHasta

    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1", { next_payment_date: "2027-02-16T12:00:00.000-03:00" })
    await aviso("subscription_preapproval", "pre-1")
    expect(filas()[0]).toMatchObject({ estado: "activa", periodoHasta: pagadoHasta })

    cobrosDeMp["cobro-1"] = { id: "cobro-1", preapproval_id: "pre-1", status: "recycling", payment: { status: "rejected" } }
    await aviso("subscription_authorized_payment", "cobro-1")
    expect(filas()[0]).toMatchObject({ estado: "pago-fallido", periodoHasta: pagadoHasta })
  })

  it("cuando el cobro se aprueba vuelve a activa y avanza el período", async () => {
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1")
    await aviso("subscription_preapproval", "pre-1")
    cobrosDeMp["cobro-1"] = { id: "cobro-1", preapproval_id: "pre-1", status: "recycling", payment: { status: "rejected" } }
    await aviso("subscription_authorized_payment", "cobro-1")

    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1", { next_payment_date: "2027-02-16T12:00:00.000-03:00" })
    cobrosDeMp["cobro-2"] = { id: "cobro-2", preapproval_id: "pre-1", status: "processed", payment: { status: "approved" } }
    await aviso("subscription_authorized_payment", "cobro-2")

    expect(filas()[0].estado).toBe("activa")
    expect((filas()[0].periodoHasta as Date).toISOString()).toBe(new Date("2027-02-16T12:00:00.000-03:00").toISOString())
    expect(correos.enviarPlanActivo).toHaveBeenCalledTimes(2)
  })
})

describe("(vi) cancelar", () => {
  const conPlanActivo = () =>
    base.reiniciar({
      business: negocios({ plan: "equipo", teamSize: 7 }),
      user: usuarios,
      suscripcion: [
        { id: "s1", businessId: NEGOCIO, estado: "activa", proveedor: "mercadopago", proveedorSuscripcionId: "pre-1", plan: "equipo", personas: 7, periodoHasta: new Date("2027-01-16T15:00:00.000Z") },
      ],
    })

  it("cancela en Mercado Pago, marca cancelada, el acceso sigue hasta periodoHasta, y es idempotente", async () => {
    conPlanActivo()
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1")

    const primera = await cancelar(sesiones.dueña)
    expect(primera.status).toBe(200)
    expect(await primera.json()).toEqual({ ok: true, periodoHasta: "2027-01-16T15:00:00.000Z" })
    expect(filas()[0]).toMatchObject({ estado: "cancelada" })
    expect(filas()[0].canceladaEn).toBeInstanceOf(Date)
    expect((filas()[0].periodoHasta as Date).toISOString()).toBe("2027-01-16T15:00:00.000Z")
    expect(llamadas.map((l) => `${l.metodo} ${l.ruta}`)).toEqual(["PUT /preapproval/pre-1"])
    expect(llamadas[0].cuerpo).toEqual({ status: "cancelled" })
    expect(correos.enviarPlanDadoDeBaja).toHaveBeenCalledTimes(1)

    const segunda = await cancelar(sesiones.dueña)
    expect(segunda.status).toBe(200)
    expect(await segunda.json()).toEqual({ ok: true, periodoHasta: "2027-01-16T15:00:00.000Z" })
    expect(llamadas).toHaveLength(1)
    expect(correos.enviarPlanDadoDeBaja).toHaveBeenCalledTimes(1)
  })

  it("el aviso posterior de Mercado Pago (cancelled) no cambia nada ni repite el correo", async () => {
    conPlanActivo()
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1")
    await cancelar(sesiones.dueña)
    const antes = { ...filas()[0] }

    await aviso("subscription_preapproval", "pre-1")
    expect(filas()[0]).toMatchObject({ estado: "cancelada", periodoHasta: antes.periodoHasta, canceladaEn: antes.canceladaEn })
    expect(correos.enviarPlanDadoDeBaja).toHaveBeenCalledTimes(1)
  })

  it("si la baja la hace la dueña desde Mercado Pago, el aviso la marca cancelada y conserva lo pagado", async () => {
    conPlanActivo()
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1", { status: "cancelled", next_payment_date: null })
    await aviso("subscription_preapproval", "pre-1")
    expect(filas()[0].estado).toBe("cancelada")
    expect((filas()[0].periodoHasta as Date).toISOString()).toBe("2027-01-16T15:00:00.000Z")
    expect(correos.enviarPlanDadoDeBaja).toHaveBeenCalledTimes(1)
  })

  it("si Mercado Pago no responde, 502 y la suscripción sigue activa", async () => {
    conPlanActivo()
    caido = true
    expect((await cancelar(sesiones.dueña)).status).toBe(502)
    expect(filas()[0].estado).toBe("activa")
    expect(correos.enviarPlanDadoDeBaja).not.toHaveBeenCalled()
  })

  it("sin ninguna suscripción, 404", async () => {
    expect((await cancelar(sesiones.dueña)).status).toBe(404)
  })
})

describe("(vii) quién puede, y el negocio sale siempre de la sesión", () => {
  it.each([
    ["el encargado", sesiones.encargado],
    ["una profesional", sesiones.carla],
    ["una profesional sin miembro", sesiones.sinMiembro],
  ])("%s recibe 403 en todo y nada llama a Mercado Pago", async (_quien, sesion) => {
    const mensaje = { error: "El plan lo cambia la dueña." }
    const a = await iniciar(sesion, { plan: "equipo", personas: 5 })
    const b = await cancelar(sesion)
    const c = await leer(sesion)
    expect([a.status, b.status, c.status]).toEqual([403, 403, 403])
    expect(await a.json()).toEqual(mensaje)
    expect(fetchSimulado).not.toHaveBeenCalled()
  })

  it("el dueño de otro negocio sólo ve y toca lo suyo", async () => {
    base.reiniciar({
      business: negocios({ plan: "equipo", teamSize: 7 }),
      user: usuarios,
      suscripcion: [
        { id: "s1", businessId: NEGOCIO, estado: "activa", proveedor: "mercadopago", proveedorSuscripcionId: "pre-1", plan: "equipo", personas: 7, periodoHasta: new Date("2027-01-16T15:00:00.000Z") },
      ],
    })
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1")

    const suya = await leer(sesiones.dueñoAjeno)
    expect(await suya.json()).toMatchObject({ estado: "sin-suscripcion", plan: null, personas: null, periodoHasta: null, montoConIva: null })
    expect((await cancelar(sesiones.dueñoAjeno)).status).toBe(404)
    expect(filas()[0].estado).toBe("activa")
    expect(llamadas).toHaveLength(0)

    // Inicia la suya: la referencia es SU negocio.
    await iniciar(sesiones.dueñoAjeno, { plan: "independiente", personas: 1 })
    expect(llamadas[0].cuerpo).toMatchObject({ external_reference: OTRO_NEGOCIO, payer_email: "duenio@dos.cl" })
  })

  it("GET devuelve el estado, el período y el monto con IVA de la dueña", async () => {
    base.reiniciar({
      business: negocios(),
      user: usuarios,
      suscripcion: [
        { id: "s1", businessId: NEGOCIO, estado: "pago-fallido", proveedor: "mercadopago", plan: "equipo", personas: 7, periodoHasta: new Date("2027-01-16T15:00:00.000Z") },
      ],
    })
    const respuesta = await leer(sesiones.dueña)
    expect(await respuesta.json()).toEqual({
      estado: "pago-fallido",
      plan: "equipo",
      personas: 7,
      periodoHasta: "2027-01-16T15:00:00.000Z",
      montoConIva: 53514,
      pasarelaDisponible: true,
    })
  })
})

describe("(viii) sin las variables de Mercado Pago el cobro está apagado", () => {
  it.each([
    ["sin ninguna", {}],
    ["sólo el token", { MERCADOPAGO_ACCESS_TOKEN: TOKEN }],
    ["sólo la clave del webhook", { MERCADOPAGO_WEBHOOK_SECRET: SECRETO }],
  ])("%s: 503 en iniciar, cancelar y webhook, y fetch nunca se llama", async (_caso, variables) => {
    vi.stubEnv("MERCADOPAGO_ACCESS_TOKEN", "")
    vi.stubEnv("MERCADOPAGO_WEBHOOK_SECRET", "")
    for (const [nombre, valor] of Object.entries(variables)) vi.stubEnv(nombre, valor)

    const a = await iniciar(sesiones.dueña, { plan: "equipo", personas: 5 })
    const b = await cancelar(sesiones.dueña)
    const c = await aviso("subscription_preapproval", "pre-1")
    expect([a.status, b.status, c.status]).toEqual([503, 503, 503])
    expect(await a.json()).toEqual({ error: "El pago todavía no está disponible" })
    // Dar de baja no es pagar: su propio mensaje, con el camino para que se haga igual.
    expect(await b.json()).toEqual({
      error: "No pudimos dar de baja tu plan en este momento. Escríbenos desde Ayuda y lo hacemos por ti.",
    })
    expect(fetchSimulado).not.toHaveBeenCalled()
  })

  it("GET dice que el pago no está disponible", async () => {
    vi.stubEnv("MERCADOPAGO_ACCESS_TOKEN", "")
    const respuesta = await leer(sesiones.dueña)
    expect(await respuesta.json()).toMatchObject({ estado: "sin-suscripcion", pasarelaDisponible: false })
  })
})

describe("(ix) un id de suscripción ya usado por otro negocio no se reasigna", () => {
  it("el aviso se ignora y la fila del otro negocio queda igual", async () => {
    base.reiniciar({
      business: negocios(),
      user: usuarios,
      suscripcion: [
        { id: "s2", businessId: OTRO_NEGOCIO, estado: "activa", proveedor: "mercadopago", proveedorSuscripcionId: "pre-1", plan: "independiente", personas: 1, periodoHasta: new Date("2027-01-16T15:00:00.000Z") },
      ],
    })
    // Una referencia que dice NEGOCIO pero con el id que ya es de OTRO_NEGOCIO.
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1", {}, NEGOCIO)

    const respuesta = await aviso("subscription_preapproval", "pre-1")
    expect(respuesta.status).toBe(200)
    expect(filas(NEGOCIO)).toHaveLength(0)
    expect(filas(OTRO_NEGOCIO)[0]).toMatchObject({ estado: "activa", proveedorSuscripcionId: "pre-1", plan: "independiente", personas: 1 })
    expect(correos.enviarPlanActivo).not.toHaveBeenCalled()
  })

  it("un aviso atrasado de una suscripción anterior no pisa la nueva", async () => {
    base.reiniciar({
      business: negocios(),
      user: usuarios,
      suscripcion: [
        { id: "s1", businessId: NEGOCIO, estado: "activa", proveedor: "mercadopago", proveedorSuscripcionId: "pre-nueva", plan: "equipo", personas: 7, periodoHasta: new Date("2027-03-16T15:00:00.000Z") },
      ],
    })
    suscripcionesDeMp["pre-vieja"] = suscripcionDeMp("pre-vieja", { status: "cancelled" })
    await aviso("subscription_preapproval", "pre-vieja")
    expect(filas()[0]).toMatchObject({ estado: "activa", proveedorSuscripcionId: "pre-nueva" })
  })

  it("una segunda suscripción autorizada con una activa se cancela en Mercado Pago para que no se cobre doble", async () => {
    base.reiniciar({
      business: negocios(),
      user: usuarios,
      suscripcion: [
        { id: "s1", businessId: NEGOCIO, estado: "activa", proveedor: "mercadopago", proveedorSuscripcionId: "pre-1", plan: "equipo", personas: 7, periodoHasta: new Date("2027-03-16T15:00:00.000Z") },
      ],
    })
    suscripcionesDeMp["pre-2"] = suscripcionDeMp("pre-2")
    const consola = vi.spyOn(console, "error").mockImplementation(() => {})
    await aviso("subscription_preapproval", "pre-2")
    expect(llamadas.map((l) => `${l.metodo} ${l.ruta}`)).toEqual(["GET /preapproval/pre-2", "PUT /preapproval/pre-2"])
    expect(filas()[0]).toMatchObject({ proveedorSuscripcionId: "pre-1" })
    // El cobro doble queda en el registro de errores (para devolverlo), no sólo en un aviso de consola.
    expect(consola).toHaveBeenCalledWith(expect.stringContaining("cobro doble"), expect.anything())
    consola.mockRestore()
  })

  it("pagar con otra tarjeta estando en pago fallido cancela la suscripción vieja en Mercado Pago: su reintento no se cobra encima", async () => {
    base.reiniciar({
      business: negocios({ plan: "equipo", teamSize: 7 }),
      user: usuarios,
      suscripcion: [
        { id: "s1", businessId: NEGOCIO, estado: "pago-fallido", proveedor: "mercadopago", proveedorSuscripcionId: "pre-1", plan: "equipo", personas: 7, periodoHasta: new Date("2026-12-16T15:00:00.000Z") },
      ],
    })
    suscripcionesDeMp["pre-1"] = suscripcionDeMp("pre-1") // Mercado Pago la sigue reintentando
    // «Pagar con otra tarjeta»: se abre una nueva (la vieja sigue viva hasta que la nueva se confirme).
    expect((await iniciar(sesiones.dueña, { plan: "equipo", personas: 7 })).status).toBe(200)

    suscripcionesDeMp["pre-nueva"] = suscripcionDeMp("pre-nueva")
    const respuesta = await aviso("subscription_preapproval", "pre-nueva")
    expect(respuesta.status).toBe(200)
    expect(llamadas.map((l) => `${l.metodo} ${l.ruta}`)).toContain("PUT /preapproval/pre-1")
    expect(suscripcionesDeMp["pre-1"].status).toBe("cancelled")
    expect(filas()[0]).toMatchObject({ estado: "activa", proveedorSuscripcionId: "pre-nueva" })

    // Después da de baja: se cancela la nueva, y la vieja ya no puede volver a activar la fila.
    expect((await cancelar(sesiones.dueña)).status).toBe(200)
    cobrosDeMp["cobro-viejo"] = { id: "cobro-viejo", preapproval_id: "pre-1", status: "processed", payment: { status: "approved" } }
    await aviso("subscription_authorized_payment", "cobro-viejo")
    expect(filas()[0]).toMatchObject({ estado: "cancelada", proveedorSuscripcionId: "pre-nueva" })
  })

  it("si Mercado Pago no responde al cancelar la vieja, no se guarda la nueva y el aviso se reintenta (503)", async () => {
    base.reiniciar({
      business: negocios({ plan: "equipo", teamSize: 7 }),
      user: usuarios,
      suscripcion: [
        { id: "s1", businessId: NEGOCIO, estado: "pago-fallido", proveedor: "mercadopago", proveedorSuscripcionId: "pre-1", plan: "equipo", personas: 7, periodoHasta: new Date("2026-12-16T15:00:00.000Z") },
      ],
    })
    suscripcionesDeMp["pre-nueva"] = suscripcionDeMp("pre-nueva")
    const original = fetchSimulado.getMockImplementation()!
    fetchSimulado.mockImplementation(async (url, init) => {
      if (init?.method === "PUT") throw new TypeError("fetch failed")
      return original(url, init)
    })
    const consola = vi.spyOn(console, "error").mockImplementation(() => {})
    const respuesta = await aviso("subscription_preapproval", "pre-nueva")
    consola.mockRestore()
    fetchSimulado.mockImplementation(original)
    expect(respuesta.status).toBe(503)
    expect(filas()[0]).toMatchObject({ estado: "pago-fallido", proveedorSuscripcionId: "pre-1" })
  })
})

describe("el webhook ante fallas pasajeras", () => {
  it("si la API de Mercado Pago no responde, 503 para que el aviso se reenvíe", async () => {
    caido = true
    const respuesta = await aviso("subscription_preapproval", "pre-1")
    expect(respuesta.status).toBe(503)
    expect(filas()).toHaveLength(0)
  })

  it("un tipo de aviso que no conocemos se contesta 200 sin llamar a nadie", async () => {
    const respuesta = await aviso("payment", "123")
    expect(respuesta.status).toBe(200)
    expect(fetchSimulado).not.toHaveBeenCalled()
  })
})
