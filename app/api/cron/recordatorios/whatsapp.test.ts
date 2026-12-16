import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import type { NextRequest } from "next/server"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { NEGOCIO, OTRO_NEGOCIO, datosBase } from "@/pruebas/datos"

/**
 * El recordatorio por WhatsApp dentro del cron de recordatorios: sale además
 * del correo, nunca en su lugar, y un fallo de WhatsApp no toca el correo.
 */

const mockEnviarRecordatorio = vi.fn()
vi.mock("@/lib/email", () => ({ enviarRecordatorio: (...args: unknown[]) => mockEnviarRecordatorio(...args) }))

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

// Los topes de WhatsApp (por número y de la plataforma) se simulan: por defecto dejan pasar.
const mockVerificarLimite = vi.fn()
vi.mock("@/lib/rate-limit", () => ({
  verificarLimite: (...args: unknown[]) => mockVerificarLimite(...args),
  devolverLimite: vi.fn(async () => {}),
}))

const SECRETO = "secreto-del-cron-de-prueba"
/** Martes 6 de octubre de 2026, 10:00 en Santiago. */
const AHORA = new Date("2026-10-06T13:00:00.000Z")
const MAÑANA = new Date("2026-10-07T13:00:00.000Z")
const TELEFONO = "+56912345678"

type Registro = Record<string, unknown>

/** Las dos dueñas confirmaron su correo y los dos negocios están en su prueba: pueden mandar WhatsApp. */
const CORREO_CONFIRMADO = new Date("2026-09-01T12:00:00.000Z")
const PRUEBA_VIGENTE = new Date("2026-10-20T12:00:00.000Z")

function escenario({ cliente = {}, envios = [], negocio = {}, duena = {} }: { cliente?: Registro; envios?: Registro[]; negocio?: Registro; duena?: Registro } = {}) {
  const datos = datosBase()
  base.reiniciar({
    ...datos,
    user: datos.user.map((u) => (u.id === "u-duena" ? { ...u, emailVerificadoEn: CORREO_CONFIRMADO, ...duena } : u.id === "u-otro" ? { ...u, emailVerificadoEn: CORREO_CONFIRMADO } : u)),
    business: datos.business.map((b) => (b.id === NEGOCIO ? { ...b, pruebaTerminaEl: PRUEBA_VIGENTE, ...negocio } : { ...b, pruebaTerminaEl: PRUEBA_VIGENTE })),
    customer: [
      { id: "c-lucia", businessId: NEGOCIO, name: "Lucía", lastName: "Pérez", email: "lucia@correo.test", phone: TELEFONO, whatsappConsentAt: new Date("2026-09-01"), ...cliente },
      { id: "c-otra", businessId: OTRO_NEGOCIO, name: "Otra", email: "otra@correo.test", phone: "+56911112222", whatsappConsentAt: new Date("2026-09-01") },
    ],
    appointment: [
      { id: "cita-1", businessId: NEGOCIO, customerId: "c-lucia", title: "Corte", startTime: MAÑANA, endTime: new Date(MAÑANA.getTime() + 3_600_000), status: "pendiente" },
      { id: "cita-2", businessId: OTRO_NEGOCIO, customerId: "c-otra", title: "Corte", startTime: MAÑANA, endTime: new Date(MAÑANA.getTime() + 3_600_000), status: "pendiente" },
    ],
    envioAClientes: envios,
  })
}

const llamada = (): NextRequest => ({ headers: new Headers({ authorization: `Bearer ${SECRETO}` }) }) as unknown as NextRequest
const correr = async () => {
  const { GET } = await import("./route")
  const respuesta = await GET(llamada())
  return { status: respuesta.status, cuerpo: await respuesta.json() }
}

let mockFetch: ReturnType<typeof vi.fn>
let errores: ReturnType<typeof vi.spyOn>

function prender() {
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1098")
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "token-secreto")
  vi.stubEnv("WHATSAPP_APP_SECRET", "app-secret")
  vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "verify")
}

const aWhatsapp = () => mockFetch.mock.calls.map(([, init]) => JSON.parse(init.body))
const filasDeWhatsapp = () => base.buscar("envioAClientes", { canal: "whatsapp" })

beforeEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  vi.stubEnv("CRON_SECRET", SECRETO)
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(AHORA)
  mockEnviarRecordatorio.mockResolvedValue({ data: { id: "correo-1" }, error: null })
  mockVerificarLimite.mockResolvedValue({ permitido: true, restantes: 2 })
  mockFetch = vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] }), { status: 200 }))
  vi.stubGlobal("fetch", mockFetch)
  errores = vi.spyOn(console, "error").mockImplementation(() => {})
  escenario()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  errores.mockRestore()
})

describe("cron de recordatorios con WhatsApp", () => {
  it("sin las variables de entorno: sólo el correo, sin tocar fetch", async () => {
    const { cuerpo } = await correr()
    expect(cuerpo).toMatchObject({ enviados: 2, fallidos: 0 })
    expect(mockEnviarRecordatorio).toHaveBeenCalledTimes(2)
    expect(mockFetch).not.toHaveBeenCalled()
    expect(filasDeWhatsapp()).toHaveLength(0)
  })

  it("prendido: sale el correo Y la plantilla, cada una a su clienta y con su negocio", async () => {
    prender()
    const { cuerpo } = await correr()

    expect(cuerpo).toMatchObject({ enviados: 2, fallidos: 0 })
    expect(mockEnviarRecordatorio).toHaveBeenCalledTimes(2)
    const enviados = aWhatsapp()
    expect(enviados).toHaveLength(2)
    expect(enviados.map((e) => e.to).sort()).toEqual(["56911112222", "56912345678"])
    const deLucia = enviados.find((e) => e.to === "56912345678")
    expect(deLucia.template.name).toBe("recordatorio_de_hora")
    expect(deLucia.template.components[0].parameters.map((p: { text: string }) => p.text)).toEqual(["Lucía", "Salón Uno", "Corte", "miércoles 7 de octubre", "10:00"])
    expect(filasDeWhatsapp().map((f) => [f.businessId, f.referencia, f.tipo, f.categoria]).sort()).toEqual([
      // El candado es por cita y por hora: si la reagendan, la hora nueva tiene su propio recordatorio.
      [NEGOCIO, `cita-1@${MAÑANA.getTime()}`, "recordatorio", "servicio"],
      [OTRO_NEGOCIO, `cita-2@${MAÑANA.getTime()}`, "recordatorio", "servicio"],
    ])
  })

  it("una segunda corrida el mismo día no repite el WhatsApp (el registro es el candado)", async () => {
    prender()
    await correr()
    // Una corrida manual del mismo día que reintenta el correo: libera la marca.
    base.buscar("appointment").forEach((cita) => {
      cita.reminderSentAt = null
    })
    await correr()
    expect(mockFetch).toHaveBeenCalledTimes(2)
    expect(filasDeWhatsapp()).toHaveLength(2)
  })

  it("sin consentimiento de WhatsApp: el correo sale y WhatsApp no", async () => {
    prender()
    escenario({ cliente: { whatsappConsentAt: null } })
    const { cuerpo } = await correr()
    expect(cuerpo).toMatchObject({ enviados: 2 })
    expect(aWhatsapp().map((e) => e.to)).toEqual(["56911112222"])
  })

  it("sin teléfono válido: el correo sale y WhatsApp no", async () => {
    prender()
    escenario({ cliente: { phone: null } })
    await correr()
    expect(mockEnviarRecordatorio).toHaveBeenCalledTimes(2)
    expect(aWhatsapp().map((e) => e.to)).toEqual(["56911112222"])
  })

  it("sin cuota del mes: el correo sale y WhatsApp no", async () => {
    prender()
    const lleno = Array.from({ length: 200 }, (_, i) => ({ id: `e${i}`, businessId: NEGOCIO, tipo: "recordatorio", canal: "whatsapp", categoria: "servicio", referencia: `x${i}`, enviadoAt: new Date("2026-10-02T12:00:00Z") }))
    escenario({ envios: lleno })
    const { cuerpo } = await correr()
    expect(cuerpo).toMatchObject({ enviados: 2 })
    expect(aWhatsapp().map((e) => e.to)).toEqual(["56911112222"])
  })

  it("el plan Independiente tiene su propia cuota (60)", async () => {
    prender()
    const lleno = Array.from({ length: 60 }, (_, i) => ({ id: `e${i}`, businessId: NEGOCIO, tipo: "recordatorio", canal: "whatsapp", categoria: "servicio", referencia: `x${i}`, enviadoAt: new Date("2026-10-02T12:00:00Z") }))
    escenario({ envios: lleno, negocio: { plan: "independiente" } })
    await correr()
    expect(aWhatsapp().map((e) => e.to)).toEqual(["56911112222"])
  })

  it.each([
    // Un 4xx dice que no salió: la fila se libera. Un 5xx no dice si salió: la fila se queda (no se cobra dos veces).
    ["Meta responde 400", () => new Response("{}", { status: 400 }), 0],
    ["Meta responde 503", () => new Response("{}", { status: 503 }), 2],
  ])("%s: el correo sale igual, el cron cuenta el envío y no se rompe", async (_caso, falla, filas) => {
    prender()
    mockFetch.mockImplementation(async () => falla())
    const { status, cuerpo } = await correr()
    expect(status).toBe(200)
    expect(cuerpo).toMatchObject({ enviados: 2, fallidos: 0 })
    expect(mockEnviarRecordatorio).toHaveBeenCalledTimes(2)
    expect(filasDeWhatsapp()).toHaveLength(filas)
  })

  it("dueña sin el correo confirmado: el correo sale y WhatsApp no (sólo el de ese negocio)", async () => {
    prender()
    escenario({ duena: { emailVerificadoEn: null } })
    const { cuerpo } = await correr()
    expect(cuerpo).toMatchObject({ enviados: 2 })
    expect(aWhatsapp().map((e) => e.to)).toEqual(["56911112222"])
  })

  it("negocio sin acceso (prueba vencida, sin suscripción, con el cobro encendido): el correo sale y WhatsApp no", async () => {
    prender()
    vi.stubEnv("COBRO_ACTIVO_DESDE", "2026-01-01T00:00:00.000Z")
    escenario({ negocio: { pruebaTerminaEl: new Date("2026-10-01T00:00:00Z") } })
    const { cuerpo } = await correr()
    expect(cuerpo).toMatchObject({ enviados: 2 })
    expect(aWhatsapp().map((e) => e.to)).toEqual(["56911112222"])
  })

  it("P5: si la reagendan para un día que el cron todavía toma, la corrida de ese día le manda el recordatorio de la hora nueva (texto y botón con la hora nueva)", async () => {
    prender()
    // Martes 10:00: sale el recordatorio del miércoles 10:00.
    await correr()
    expect(aWhatsapp().filter((e) => e.to === "56912345678")).toHaveLength(1)
    // Martes en la tarde la reagendan para el jueves 10:00: se borra la marca del recordatorio (como lo hace la ruta de la cita).
    const JUEVES = new Date("2026-10-08T13:00:00.000Z")
    await base.prisma.appointment.update({ where: { id: "cita-1" }, data: { startTime: JUEVES, endTime: new Date(JUEVES.getTime() + 3_600_000), reminderSentAt: null } })
    mockFetch.mockClear()
    // La corrida diaria siguiente: miércoles 10:00, toma las citas del jueves.
    vi.setSystemTime(new Date("2026-10-07T13:00:00.000Z"))
    await correr()
    const deLucia = aWhatsapp().filter((e) => e.to === "56912345678")
    expect(deLucia).toHaveLength(1)
    expect(deLucia[0].template.components[0].parameters.slice(3).map((p: { text: string }) => p.text)).toEqual(["jueves 8 de octubre", "10:00"])
    const { leerPayloadDeBoton } = await import("@/lib/whatsapp-firma")
    const payload = deLucia[0].template.components.find((c: { type: string }) => c.type === "button").parameters[0].payload
    expect(leerPayloadDeBoton(payload)).toMatchObject({ citaId: "cita-1", inicioMs: JUEVES.getTime() })
    expect(filasDeWhatsapp().filter((f) => f.businessId === NEGOCIO).map((f) => f.referencia).sort()).toEqual([`cita-1@${JUEVES.getTime()}`, `cita-1@${MAÑANA.getTime()}`].sort())
  })

  it("carrera: si la reagendan entre que el cron lee la página y la marca, no se marca ni sale nada con la hora vieja", async () => {
    prender()
    escenario()
    const NUEVA_HORA = new Date("2026-10-09T13:00:00.000Z")
    const leer = base.prisma.appointment.findMany
    // La página se lee con la hora de mañana y, justo después, la clienta reagenda para el viernes.
    const espiaDeLectura = vi.spyOn(base.prisma.appointment, "findMany").mockImplementationOnce(async (...args: Parameters<typeof leer>) => {
      const pagina = await leer(...args)
      await base.prisma.appointment.update({ where: { id: "cita-1" }, data: { startTime: NUEVA_HORA, endTime: new Date(NUEVA_HORA.getTime() + 3_600_000) } })
      return pagina
    })

    await correr()

    const cita = base.buscar("appointment", { id: "cita-1" })[0]
    expect(cita.reminderSentAt ?? null).toBeNull()
    expect(mockEnviarRecordatorio).not.toHaveBeenCalledWith(expect.objectContaining({ to: "lucia@correo.test" }))
    expect(aWhatsapp().filter((m) => m.to === TELEFONO.slice(1))).toHaveLength(0)
    espiaDeLectura.mockRestore()
  })

  it("transición: si el recordatorio de esta hora salió hoy con la referencia vieja (sólo el id de la cita), reintentar el cron no lo repite", async () => {
    prender()
    const vieja = (id: string, businessId: string, customerId: string) => ({ id: `vieja-${id}`, businessId, customerId, tipo: "recordatorio", canal: "whatsapp", categoria: "servicio", referencia: id, enviadoAt: new Date(AHORA.getTime() - 3_600_000) })
    escenario({ envios: [vieja("cita-1", NEGOCIO, "c-lucia"), vieja("cita-2", OTRO_NEGOCIO, "c-otra")] })
    const { cuerpo } = await correr()
    expect(cuerpo).toMatchObject({ enviados: 2 })
    expect(mockFetch).not.toHaveBeenCalled()
    expect(filasDeWhatsapp()).toHaveLength(2)
  })

  // El cron corre una vez al día (`deploy/cron-eli`) y sólo toma las citas de mañana: una hora
  // reagendada para el mismo día o para mañana después de la corrida no recibe recordatorio (ni
  // WhatsApp ni correo). Por eso el webhook ya no promete un recordatorio al tocar un botón viejo.
  it.todo("P5, pendiente de una decisión del dueño: la hora reagendada que el cron ya no alcanza a tomar")

  it("con el limitador caído (falla cerrado) WhatsApp no sale, pero el correo sí", async () => {
    prender()
    mockVerificarLimite.mockResolvedValue({ permitido: false, restantes: 0 })
    const { status, cuerpo } = await correr()
    expect(status).toBe(200)
    expect(cuerpo).toMatchObject({ enviados: 2, fallidos: 0 })
    expect(mockEnviarRecordatorio).toHaveBeenCalledTimes(2)
    expect(mockFetch).not.toHaveBeenCalled()
    expect(filasDeWhatsapp()).toHaveLength(0)
  })

  it("si el limitador lanza, tampoco sale WhatsApp y el correo sale igual", async () => {
    prender()
    mockVerificarLimite.mockRejectedValue(new Error("Upstash caído"))
    const { cuerpo } = await correr()
    expect(cuerpo).toMatchObject({ enviados: 2 })
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("el servicio que va en el WhatsApp es el título de la cita limpio: sin enlaces ni saltos de línea", async () => {
    prender()
    await base.prisma.appointment.update({ where: { id: "cita-1" }, data: { title: "Corte\nentra a www.malo.cl ya" } })
    await correr()
    const deLucia = aWhatsapp().find((e) => e.to === "56912345678")
    expect(deLucia.template.components[0].parameters[2].text).toBe("Corte entra a ya")
  })

  it("si fetch lanza (red caída), el correo sale igual", async () => {
    prender()
    mockFetch.mockRejectedValue(new TypeError("red"))
    const { status, cuerpo } = await correr()
    expect(status).toBe(200)
    expect(cuerpo).toMatchObject({ enviados: 2 })
    expect(mockEnviarRecordatorio).toHaveBeenCalledTimes(2)
  })

  it("si el correo falla, WhatsApp igual sale (y el correo se reintenta aparte)", async () => {
    prender()
    mockEnviarRecordatorio.mockResolvedValue({ data: null, error: { name: "validation_error" } })
    const { cuerpo } = await correr()
    expect(cuerpo).toMatchObject({ enviados: 0, fallidos: 2 })
    expect(mockFetch).toHaveBeenCalledTimes(2)
    // El correo se liberó para reintentar; un reintento no duplica el WhatsApp.
    mockEnviarRecordatorio.mockResolvedValue({ data: { id: "c" }, error: null })
    const { cuerpo: segunda } = await correr()
    expect(segunda).toMatchObject({ enviados: 2 })
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })

  it("el cron no deja teléfonos ni tokens en los logs", async () => {
    prender()
    mockFetch.mockResolvedValue(new Response(JSON.stringify({ error: { message: `fallo ${TELEFONO}` } }), { status: 400 }))
    const avisos = vi.spyOn(console, "warn").mockImplementation(() => {})
    await correr()
    const todo = JSON.stringify([errores.mock.calls, avisos.mock.calls])
    expect(todo).not.toContain("5691234")
    expect(todo).not.toContain("token-secreto")
    avisos.mockRestore()
  })
})
