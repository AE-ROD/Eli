import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import type { NextRequest } from "next/server"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { NEGOCIO, datosBase } from "@/pruebas/datos"
import { cuerpoDePrueba } from "@/pruebas/pedidos"

/**
 * La confirmación de la reserva por WhatsApp: sale después de guardar, sin
 * hacer esperar la respuesta, y nunca rompe ni cambia la reserva.
 */

vi.mock("@/lib/rate-limit", () => ({
  obtenerIp: () => "203.0.113.7",
  verificarLimite: vi.fn(async () => ({ permitido: true, restantes: 9 })),
  devolverLimite: vi.fn(async () => {}),
}))

const correos = vi.hoisted(() => ({
  cliente: vi.fn(async (..._args: unknown[]): Promise<unknown> => ({ data: { id: "correo" }, error: null })),
  profesional: vi.fn(async (..._args: unknown[]): Promise<unknown> => null),
}))
vi.mock("@/lib/email", () => ({ enviarConfirmacionCliente: correos.cliente, enviarAvisoProfesional: correos.profesional }))

const tareas = vi.hoisted(() => [] as Array<() => unknown>)
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (tarea: () => unknown) => {
    tareas.push(tarea)
  },
}))

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

const AHORA = new Date("2030-01-01T12:00:00.000Z")
const SERVICIO = "s-corte"

let mockFetch: ReturnType<typeof vi.fn>

function prender() {
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1098")
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "token-secreto")
  vi.stubEnv("WHATSAPP_APP_SECRET", "app-secret")
  vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "verify")
}

/** La dueña confirmó su correo y el negocio está en su prueba: puede mandar WhatsApp. */
const CORREO_CONFIRMADO = new Date("2029-12-01T12:00:00.000Z")
const PRUEBA_VIGENTE = new Date("2030-01-15T12:00:00.000Z")

function escenario(negocio: Record<string, unknown> = {}, duena: Record<string, unknown> = {}) {
  const datos = datosBase()
  base.reiniciar({
    ...datos,
    user: datos.user.map((u) => (u.id === "u-duena" ? { ...u, emailVerificadoEn: CORREO_CONFIRMADO, ...duena } : u)),
    business: datos.business.map((b) => (b.id === NEGOCIO ? { ...b, pruebaTerminaEl: PRUEBA_VIGENTE, ...negocio } : b)),
    workSchedule: [{ id: "h", businessId: NEGOCIO, memberId: null, dayOfWeek: 1, startTime: "09:00", endTime: "18:00" }],
  })
}

async function reservar(extra: Record<string, unknown> = {}) {
  const { POST } = await import("./route")
  const cuerpo = { servicioId: SERVICIO, fecha: "2030-01-07", hora: "10:00", nombre: "Lucía", apellido: "Pérez", email: "lucia@correo.test", ...extra }
  const respuesta = await POST({ headers: new Headers(), body: cuerpoDePrueba(cuerpo) } as unknown as NextRequest, {
    params: Promise.resolve({ slug: "salon-uno" }),
  })
  return { status: respuesta.status, cuerpo: await respuesta.json() }
}

async function correrTareas() {
  for (const tarea of tareas.splice(0)) await tarea()
}

const filasDeWhatsapp = () => base.buscar("envioAClientes", { canal: "whatsapp" })

beforeEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(AHORA)
  tareas.length = 0
  mockFetch = vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] }), { status: 200 }))
  vi.stubGlobal("fetch", mockFetch)
  vi.spyOn(console, "error").mockImplementation(() => {})
  escenario()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("confirmación de la reserva por WhatsApp", () => {
  it("sin las variables de entorno: la reserva y el correo salen, WhatsApp no programa nada", async () => {
    const { status } = await reservar({ telefono: "912345678", whatsappConsentimiento: true })
    expect(status).toBe(201)
    expect(correos.cliente).toHaveBeenCalledTimes(1)
    expect(tareas).toHaveLength(0)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("con consentimiento y teléfono: después de guardar, manda la plantilla con el botón a la página de la cita, y el correo sale igual", async () => {
    prender()
    const { status, cuerpo } = await reservar({ telefono: "912345678", whatsappConsentimiento: true })

    expect(status).toBe(201)
    expect(correos.cliente).toHaveBeenCalledTimes(1)
    // La respuesta no esperó a WhatsApp: la tarea corre aparte.
    expect(mockFetch).not.toHaveBeenCalled()
    await correrTareas()

    expect(mockFetch).toHaveBeenCalledTimes(1)
    const { to, template } = JSON.parse(mockFetch.mock.calls[0][1].body)
    expect(to).toBe("56912345678")
    expect(template.name).toBe("confirmacion_de_reserva")
    expect(template.components[0].parameters.map((p: { text: string }) => p.text)).toEqual(["Lucía", "Salón Uno", "lunes 7 de enero", "10:00", "Corte"])
    // El botón lleva el mismo token del enlace de la reserva.
    const token = cuerpo.enlaceDeGestion.split("/cita/")[1]
    expect(template.components[1].parameters[0].text).toBe(`reservar/salon-uno/cita/${token}`)
    expect(filasDeWhatsapp()).toEqual([expect.objectContaining({ tipo: "confirmacion-de-reserva", referencia: cuerpo.citaId })])
  })

  it("sin consentimiento de WhatsApp: no sale", async () => {
    prender()
    await reservar({ telefono: "912345678", whatsappConsentimiento: false })
    await correrTareas()
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("sin teléfono: no sale", async () => {
    prender()
    await reservar({ whatsappConsentimiento: true })
    await correrTareas()
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("una reserva por confirmar todavía no está agendada: no se avisa", async () => {
    prender()
    const datos = datosBase()
    base.reiniciar({
      ...datos,
      user: datos.user.map((u) => (u.id === "u-duena" ? { ...u, emailVerificadoEn: CORREO_CONFIRMADO } : u)),
      business: datos.business.map((b) => (b.id === NEGOCIO ? { ...b, porConfirmarTrasFaltas: 1, pruebaTerminaEl: PRUEBA_VIGENTE } : b)),
      customer: [
        ...datos.customer,
        { id: "c-faltona", businessId: NEGOCIO, name: "Lucía", lastName: "Pérez", email: "lucia@correo.test", phone: "+56912345678", whatsappConsentAt: new Date("2029-06-01") },
      ],
      appointment: [
        { id: "falta-1", businessId: NEGOCIO, customerId: "c-faltona", title: "Corte", status: "no-asistio", startTime: new Date("2029-12-29T12:00:00Z"), endTime: new Date("2029-12-29T13:00:00Z") },
      ],
      workSchedule: [{ id: "h", businessId: NEGOCIO, memberId: null, dayOfWeek: 1, startTime: "09:00", endTime: "18:00" }],
    })
    const { status } = await reservar()
    await correrTareas()
    expect(status).toBe(201)
    expect(base.buscar("appointment", { source: "reserva-publica" })[0].confirmacionPorFaltas).toBe(true)
    expect(tareas).toHaveLength(0)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("si WhatsApp falla (Meta 500 o red caída): la reserva ya estaba guardada y la respuesta fue 201", async () => {
    prender()
    mockFetch.mockRejectedValue(new TypeError("red"))
    const { status, cuerpo } = await reservar({ telefono: "912345678", whatsappConsentimiento: true })
    await expect(correrTareas()).resolves.toBeUndefined()
    expect(status).toBe(201)
    expect(base.buscar("appointment", { id: cuerpo.citaId })).toHaveLength(1)
    // Con la red cortada no se sabe si salió: la fila se queda para no mandarlo (y cobrarlo) dos veces.
    expect(filasDeWhatsapp()).toHaveLength(1)
  })

  it("si Meta lo rechaza (4xx): la reserva sale igual y la fila se libera", async () => {
    prender()
    mockFetch.mockResolvedValue(new Response("{}", { status: 400 }))
    const { status } = await reservar({ telefono: "912345678", whatsappConsentimiento: true })
    await correrTareas()
    expect(status).toBe(201)
    expect(filasDeWhatsapp()).toHaveLength(0)
  })

  it("con la dueña sin el correo confirmado: la reserva y el correo salen, WhatsApp no", async () => {
    prender()
    escenario({}, { emailVerificadoEn: null })
    const { status } = await reservar({ telefono: "912345678", whatsappConsentimiento: true })
    await correrTareas()
    expect(status).toBe(201)
    expect(correos.cliente).toHaveBeenCalledTimes(1)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("con el negocio sin acceso (prueba vencida, sin suscripción, con el cobro encendido): la reserva y el correo salen, WhatsApp no", async () => {
    prender()
    vi.stubEnv("COBRO_ACTIVO_DESDE", "2026-01-01T00:00:00.000Z")
    escenario({ pruebaTerminaEl: new Date("2029-12-01T00:00:00Z") })
    const { status } = await reservar({ telefono: "912345678", whatsappConsentimiento: true })
    await correrTareas()
    expect(status).toBe(201)
    expect(correos.cliente).toHaveBeenCalledTimes(1)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("si `after` no se puede programar, la reserva no se rompe", async () => {
    prender()
    tareas.push = () => {
      throw new Error("fuera de un pedido")
    }
    try {
      const { status } = await reservar({ telefono: "912345678", whatsappConsentimiento: true })
      expect(status).toBe(201)
    } finally {
      delete (tareas as { push?: unknown }).push
    }
  })
})

describe("P2: quien respondió BAJA no recibe más WhatsApp, aunque reserve de nuevo con la casilla marcada", () => {
  /** El aviso firmado de Meta con un texto, tal como llega al webhook. */
  async function responderPorWhatsapp(texto: string, de = "56912345678") {
    const { POST } = await import("@/app/api/whatsapp/webhook/route")
    const { firmaDeMeta } = await import("@/lib/whatsapp-firma")
    const cuerpo = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [{ id: "1", changes: [{ field: "messages", value: { messages: [{ from: de, id: `wamid.${texto}`, type: "text", text: { body: texto } }] } }] }],
    })
    const cabeceras = new Headers({ "x-hub-signature-256": firmaDeMeta(cuerpo, "app-secret") })
    const respuesta = await POST({ headers: cabeceras, body: cuerpoDePrueba(cuerpo) } as unknown as NextRequest)
    expect(respuesta.status).toBe(200)
    mockFetch.mockClear()
  }

  const OTRA_PERSONA = { nombre: "Marisol", apellido: "Rojas", email: "marisol@correo.test", whatsappConsentimiento: true }

  it("después de BAJA, una reserva nueva con otro nombre y la casilla marcada no manda WhatsApp (la reserva y el correo sí salen)", async () => {
    prender()
    await responderPorWhatsapp("BAJA 🙏")
    const { status } = await reservar({ ...OTRA_PERSONA, telefono: "912345678" })
    await correrTareas()
    expect(status).toBe(201)
    expect(correos.cliente).toHaveBeenCalledTimes(1)
    expect(mockFetch).not.toHaveBeenCalled()
    expect(filasDeWhatsapp()).toHaveLength(0)
  })

  it.each(["+56 9 1234 5678", "9-1234-5678", "+569 1234 5678", "(9) 1234 5678"])("tampoco con el número escrito «%s» en la ficha", async (telefono) => {
    prender()
    await responderPorWhatsapp("Baja por favor")
    const { status } = await reservar({ ...OTRA_PERSONA, telefono })
    await correrTareas()
    expect(status).toBe(201)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("después de ALTA, la reserva nueva con la casilla marcada vuelve a recibir la confirmación", async () => {
    prender()
    await responderPorWhatsapp("BAJA")
    await responderPorWhatsapp("ALTA")
    await reservar({ ...OTRA_PERSONA, telefono: "912345678" })
    await correrTareas()
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(JSON.parse(mockFetch.mock.calls[0][1].body).to).toBe("56912345678")
  })

  it("la baja de un número no toca a otro", async () => {
    prender()
    await responderPorWhatsapp("BAJA", "56955554444")
    await reservar({ ...OTRA_PERSONA, telefono: "912345678" })
    await correrTareas()
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })
})
