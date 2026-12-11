import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { MENSAJES_INCLUIDOS_POR_PLAN, mensajesIncluidos } from "./whatsapp-cuotas"
import { leerPayloadDeBoton } from "./whatsapp-firma"
import { NEGOCIO, OTRO_NEGOCIO, datosBase } from "@/pruebas/datos"

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

// Se importan después de que `vi.mock` arme la base: cada llamada pasa por su import dinámico.
type Envios = typeof import("./whatsapp-envios")
type Cuotas = typeof import("./whatsapp-cuotas")
const recordarPorWhatsapp = async (...a: Parameters<Envios["recordarPorWhatsapp"]>) => (await import("./whatsapp-envios")).recordarPorWhatsapp(...a)
const confirmarReservaPorWhatsapp = async (...a: Parameters<Envios["confirmarReservaPorWhatsapp"]>) =>
  (await import("./whatsapp-envios")).confirmarReservaPorWhatsapp(...a)
const fechaParaWhatsapp = (fecha: string) => import("./whatsapp-envios").then((m) => m.fechaParaWhatsapp(fecha))
const mensajesDelMes = async (...a: Parameters<Cuotas["mensajesDelMes"]>) => (await import("./whatsapp-cuotas")).mensajesDelMes(...a)
const cuotaDisponible = async (...a: Parameters<Cuotas["cuotaDisponible"]>) => (await import("./whatsapp-cuotas")).cuotaDisponible(...a)

const AHORA = new Date("2026-10-06T13:00:00.000Z")
const INICIO = new Date("2026-10-07T13:00:00.000Z")
const TELEFONO = "+56912345678"

const NEGOCIO_DE_LA_CITA = { name: "Salón Uno", slug: "salon-uno", timezone: "America/Santiago" }

type Registro = Record<string, unknown>

function escenario({ cliente = {}, citas = [], envios = [], negocio = {} }: { cliente?: Registro; citas?: Registro[]; envios?: Registro[]; negocio?: Registro } = {}) {
  const datos = datosBase()
  base.reiniciar({
    ...datos,
    business: datos.business.map((b) => (b.id === NEGOCIO ? { ...b, ...negocio } : b)),
    customer: [
      { id: "c-lucia", businessId: NEGOCIO, name: "Lucía Pérez", email: "lucia@correo.test", phone: TELEFONO, whatsappConsentAt: new Date("2026-09-01"), whatsappConsentSource: "reserva-publica", ...cliente },
      { id: "c-otra-casa", businessId: OTRO_NEGOCIO, name: "Ajena", phone: TELEFONO, whatsappConsentAt: new Date("2026-09-01") },
    ],
    appointment: [
      { id: "cita-1", businessId: NEGOCIO, customerId: "c-lucia", title: "Corte", startTime: INICIO, endTime: new Date(INICIO.getTime() + 3_600_000), status: "pendiente", ...citas[0] },
    ],
    envioAClientes: envios,
  })
}

const PEDIDO = {
  citaId: "cita-1",
  businessId: NEGOCIO,
  customerId: "c-lucia",
  negocio: NEGOCIO_DE_LA_CITA,
  servicio: "Corte",
  fecha: "2026-10-07",
  hora: "10:00",
  ahora: AHORA,
}

let mockFetch: ReturnType<typeof vi.fn>
let errores: ReturnType<typeof vi.spyOn>
let avisos: ReturnType<typeof vi.spyOn>

function prender() {
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "1098")
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "token-secreto")
  vi.stubEnv("WHATSAPP_APP_SECRET", "app-secret")
  vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "verify")
}

const enviadosPorWhatsapp = () => base.buscar("envioAClientes", { canal: "whatsapp" })
const cuerpoDelEnvio = () => JSON.parse(mockFetch.mock.calls[0][1].body)

beforeEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  mockFetch = vi.fn(async () => new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] }), { status: 200 }))
  vi.stubGlobal("fetch", mockFetch)
  errores = vi.spyOn(console, "error").mockImplementation(() => {})
  avisos = vi.spyOn(console, "warn").mockImplementation(() => {})
  escenario()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  errores.mockRestore()
  avisos.mockRestore()
})

describe("cuotas", () => {
  it("los incluidos por plan son constantes; un plan desconocido no incluye nada", () => {
    expect(MENSAJES_INCLUIDOS_POR_PLAN).toEqual({ independiente: 60, equipo: 200 })
    expect(mensajesIncluidos("independiente")).toBe(60)
    expect(mensajesIncluidos("equipo")).toBe(200)
    expect(mensajesIncluidos("gratis")).toBe(0)
    expect(mensajesIncluidos(null)).toBe(0)
  })

  it("cuenta sólo WhatsApp, sólo de este negocio y sólo del mes en la zona del negocio", async () => {
    const fila = (id: string, extra: Registro) => ({ id, businessId: NEGOCIO, tipo: "recordatorio", canal: "whatsapp", categoria: "servicio", referencia: id, enviadoAt: new Date("2026-10-02T12:00:00Z"), ...extra })
    escenario({
      envios: [
        fila("a", {}),
        fila("b", { tipo: "confirmacion-de-reserva" }),
        fila("correo", { canal: "correo" }),
        fila("ajeno", { businessId: OTRO_NEGOCIO }),
        // 1 de octubre 00:30 en Santiago = 03:30 UTC: ya es octubre allá.
        fila("limite-dentro", { enviadoAt: new Date("2026-10-01T03:30:00Z") }),
        // 30 de septiembre 23:30 en Santiago = 02:30 UTC del 1.º: todavía es septiembre allá.
        fila("limite-fuera", { enviadoAt: new Date("2026-10-01T02:30:00Z") }),
        fila("mes-pasado", { enviadoAt: new Date("2026-09-15T12:00:00Z") }),
        // La respuesta gratis a "No puedo ir" no gasta cuota.
        fila("cita-9:no-voy", {}),
      ],
    })
    expect(await mensajesDelMes(base.prisma as never, NEGOCIO, AHORA)).toBe(3)
    expect(await mensajesDelMes(base.prisma as never, NEGOCIO, AHORA, "America/Santiago")).toBe(3)
  })

  it("cuotaDisponible: lo que queda y si cabe uno más", async () => {
    expect(await cuotaDisponible(base.prisma as never, NEGOCIO, "independiente", AHORA)).toEqual({ usados: 0, incluidos: 60, quedan: 60, disponible: true })
    const lleno = Array.from({ length: 60 }, (_, i) => ({ id: `e${i}`, businessId: NEGOCIO, tipo: "recordatorio", canal: "whatsapp", categoria: "servicio", referencia: `c${i}`, enviadoAt: AHORA }))
    escenario({ envios: lleno })
    expect(await cuotaDisponible(base.prisma as never, NEGOCIO, "independiente", AHORA)).toEqual({ usados: 60, incluidos: 60, quedan: 0, disponible: false })
    expect((await cuotaDisponible(base.prisma as never, NEGOCIO, "equipo", AHORA)).disponible).toBe(true)
    expect((await cuotaDisponible(base.prisma as never, NEGOCIO, "desconocido", AHORA)).disponible).toBe(false)
  })
})

describe("fechaParaWhatsapp", () => {
  it("el día en palabras", async () => {
    expect(await fechaParaWhatsapp("2026-10-07")).toBe("miércoles 7 de octubre")
    expect(await fechaParaWhatsapp("basura")).toBe("basura")
  })
})

describe("recordatorio por WhatsApp", () => {
  it("sin las variables de entorno: no hace nada, ni toca fetch ni escribe filas", async () => {
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("apagado")
    expect(mockFetch).not.toHaveBeenCalled()
    expect(enviadosPorWhatsapp()).toHaveLength(0)
  })

  it("con todo en orden: manda la plantilla con los botones firmados y deja la fila (candado y cuota)", async () => {
    prender()
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("enviado")

    expect(mockFetch).toHaveBeenCalledTimes(1)
    const { to, template } = cuerpoDelEnvio()
    expect(to).toBe("56912345678")
    expect(template.name).toBe("recordatorio_de_hora")
    expect(template.components[0].parameters.map((p: { text: string }) => p.text)).toEqual(["Lucía", "Salón Uno", "Corte", "miércoles 7 de octubre", "10:00"])
    const [confirmo, noVoy] = template.components.slice(1).map((c: { parameters: { payload: string }[] }) => c.parameters[0].payload)
    expect(leerPayloadDeBoton(confirmo)).toEqual({ accion: "confirmo", citaId: "cita-1" })
    expect(leerPayloadDeBoton(noVoy)).toEqual({ accion: "no-voy", citaId: "cita-1" })

    expect(enviadosPorWhatsapp()).toEqual([
      expect.objectContaining({ businessId: NEGOCIO, customerId: "c-lucia", tipo: "recordatorio", canal: "whatsapp", categoria: "servicio", referencia: "cita-1" }),
    ])
  })

  it("el registro evita duplicados: la segunda vez no sale y la fila sigue una sola", async () => {
    prender()
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("enviado")
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("ya-enviado")
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(enviadosPorWhatsapp()).toHaveLength(1)
  })

  it("dos a la vez: sale sólo uno", async () => {
    prender()
    const resultados = await Promise.all([recordarPorWhatsapp(PEDIDO), recordarPorWhatsapp(PEDIDO)])
    expect(resultados.sort()).toEqual(["enviado", "ya-enviado"])
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it("sin consentimiento de WhatsApp: no se manda", async () => {
    prender()
    escenario({ cliente: { whatsappConsentAt: null, whatsappConsentSource: null } })
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("sin-consentimiento")
    expect(mockFetch).not.toHaveBeenCalled()
    expect(enviadosPorWhatsapp()).toHaveLength(0)
  })

  it("el consentimiento por correo no cuenta como el de WhatsApp", async () => {
    prender()
    escenario({ cliente: { whatsappConsentAt: null, correoPromoConsentAt: new Date("2026-09-01"), correoPromoConsentSource: "panel" } })
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("sin-consentimiento")
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it.each([
    ["sin teléfono", null],
    ["con un fijo", "+56223456789"],
    ["con un número extranjero", "+14155550100"],
  ])("%s: no se manda", async (_caso, phone) => {
    prender()
    escenario({ cliente: { phone } })
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("sin-telefono")
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("sin cliente en la cita: no se manda", async () => {
    prender()
    expect(await recordarPorWhatsapp({ ...PEDIDO, customerId: null })).toBe("sin-consentimiento")
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("aislamiento: un cliente de otro negocio no existe para esta cita", async () => {
    prender()
    expect(await recordarPorWhatsapp({ ...PEDIDO, customerId: "c-otra-casa" })).toBe("sin-consentimiento")
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("sin cuota este mes: no se manda por WhatsApp (el correo lo decide el cron aparte)", async () => {
    prender()
    const lleno = Array.from({ length: 60 }, (_, i) => ({ id: `e${i}`, businessId: NEGOCIO, tipo: "recordatorio", canal: "whatsapp", categoria: "servicio", referencia: `c${i}`, enviadoAt: AHORA }))
    escenario({ envios: lleno, negocio: { plan: "independiente" } })
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("sin-cuota")
    expect(mockFetch).not.toHaveBeenCalled()
    expect(enviadosPorWhatsapp()).toHaveLength(60)
  })

  it.each(["cancelada", "completada", "no-asistio"])("una cita %s ya no se recuerda", async (status) => {
    prender()
    escenario({ citas: [{ status }] })
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("cita-no-vigente")
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("una cita que ya empezó ya no se recuerda", async () => {
    prender()
    escenario({ citas: [{ startTime: new Date("2026-10-06T12:00:00Z") }] })
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("cita-no-vigente")
  })

  it("si Meta falla (4xx, 5xx o red): devuelve fallido, no lanza y libera la fila para reintentar", async () => {
    prender()
    for (const falla of [() => new Response("{}", { status: 400 }), () => new Response("{}", { status: 503 }), () => Promise.reject(new TypeError("red"))]) {
      mockFetch.mockImplementationOnce(async () => falla())
      expect(await recordarPorWhatsapp(PEDIDO)).toBe("fallido")
      expect(enviadosPorWhatsapp()).toHaveLength(0)
    }
    // Y un reintento posterior sale.
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("enviado")
  })

  it("nada de lo que se loguea lleva el teléfono ni el token", async () => {
    prender()
    mockFetch.mockResolvedValue(new Response(JSON.stringify({ error: { message: `no se pudo enviar a ${TELEFONO}` } }), { status: 400 }))
    await recordarPorWhatsapp(PEDIDO)
    const salida = JSON.stringify([...errores.mock.calls, ...avisos.mock.calls])
    expect(salida).not.toContain("5691234")
    expect(salida).not.toContain("token-secreto")
  })
})

describe("confirmación de reserva por WhatsApp", () => {
  it("manda la plantilla con el botón al enlace de la cita y queda registrada", async () => {
    prender()
    expect(await confirmarReservaPorWhatsapp({ ...PEDIDO, token: "tok_abc-123" })).toBe("enviado")
    const { template } = cuerpoDelEnvio()
    expect(template.name).toBe("confirmacion_de_reserva")
    expect(template.components[0].parameters.map((p: { text: string }) => p.text)).toEqual(["Lucía", "Salón Uno", "miércoles 7 de octubre", "10:00", "Corte"])
    expect(template.components[1]).toEqual({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "reservar/salon-uno/cita/tok_abc-123" }] })
    expect(enviadosPorWhatsapp()).toEqual([expect.objectContaining({ tipo: "confirmacion-de-reserva", canal: "whatsapp", categoria: "servicio", referencia: "cita-1" })])
  })

  it("el recordatorio y la confirmación de la misma cita no se pisan entre sí", async () => {
    prender()
    expect(await confirmarReservaPorWhatsapp({ ...PEDIDO, token: "t" })).toBe("enviado")
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("enviado")
    expect(enviadosPorWhatsapp()).toHaveLength(2)
  })

  it("sin variables de entorno, sin consentimiento o sin cuota: nada", async () => {
    expect(await confirmarReservaPorWhatsapp({ ...PEDIDO, token: "t" })).toBe("apagado")
    prender()
    escenario({ cliente: { whatsappConsentAt: null } })
    expect(await confirmarReservaPorWhatsapp({ ...PEDIDO, token: "t" })).toBe("sin-consentimiento")
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("una falla de Meta no lanza", async () => {
    prender()
    mockFetch.mockRejectedValue(new Error("caído"))
    await expect(confirmarReservaPorWhatsapp({ ...PEDIDO, token: "t" })).resolves.toBe("fallido")
  })
})
