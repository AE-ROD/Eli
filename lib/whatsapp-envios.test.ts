import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { crearBaseFalsa } from "@/pruebas/base-falsa"
import { MENSAJES_INCLUIDOS_POR_PLAN, mensajesIncluidos } from "./whatsapp-cuotas"
import { leerPayloadDeBoton } from "./whatsapp-firma"
import { NEGOCIO, OTRO_NEGOCIO, datosBase } from "@/pruebas/datos"

const base = crearBaseFalsa()
vi.mock("@/lib/prisma", () => ({ prisma: base.prisma }))

/**
 * Un limitador en memoria, con los mismos baldes que `lib/rate-limit.ts`
 * (3 por número y 2000 de la plataforma, cada 24 horas). `caido` simula que
 * Upstash no responde y `verificarLimite` falla cerrado.
 */
const limitador = vi.hoisted(() => {
  const topes: Record<string, number> = { whatsappPorTelefono: 3, whatsappGlobal: 2000 }
  const usados = new Map<string, number>()
  const estado = { caido: false as false | "no" | "lanza" }
  const llave = (tipo: string, clave: string) => `${tipo}|${clave}`
  return {
    topes,
    usados,
    estado,
    verificar: vi.fn(async (tipo: string, clave: string) => {
      if (estado.caido === "lanza") throw new Error("Upstash caído")
      if (estado.caido === "no") return { permitido: false, restantes: 0 }
      const n = usados.get(llave(tipo, clave)) ?? 0
      if (n >= (topes[tipo] ?? Infinity)) return { permitido: false, restantes: 0 }
      usados.set(llave(tipo, clave), n + 1)
      return { permitido: true, restantes: (topes[tipo] ?? Infinity) - n - 1 }
    }),
    devolver: vi.fn(async (tipo: string, clave: string) => {
      usados.set(llave(tipo, clave), Math.max(0, (usados.get(llave(tipo, clave)) ?? 0) - 1))
    }),
  }
})
vi.mock("@/lib/rate-limit", () => ({
  verificarLimite: (tipo: string, clave: string) => limitador.verificar(tipo, clave),
  devolverLimite: (tipo: string, clave: string) => limitador.devolver(tipo, clave),
}))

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

/** La dueña confirmó su correo y el negocio está dentro de su prueba: puede mandar WhatsApp. */
const CORREO_CONFIRMADO = new Date("2026-09-01T12:00:00.000Z")
const PRUEBA_VIGENTE = new Date("2026-10-20T12:00:00.000Z")

function escenario({
  cliente = {},
  citas = [],
  envios = [],
  negocio = {},
  duena = {},
  suscripcion = [],
  clientesExtra = [],
  bajas = [],
}: {
  cliente?: Registro
  citas?: Registro[]
  envios?: Registro[]
  negocio?: Registro
  duena?: Registro
  suscripcion?: Registro[]
  clientesExtra?: Registro[]
  bajas?: Registro[]
} = {}) {
  const datos = datosBase()
  base.reiniciar({
    ...datos,
    bajaDeWhatsapp: bajas,
    user: datos.user.map((u) => (u.id === "u-duena" ? { ...u, emailVerificadoEn: CORREO_CONFIRMADO, ...duena } : u.id === "u-otro" ? { ...u, emailVerificadoEn: CORREO_CONFIRMADO } : u)),
    business: datos.business.map((b) => (b.id === NEGOCIO ? { ...b, pruebaTerminaEl: PRUEBA_VIGENTE, ...negocio } : { ...b, pruebaTerminaEl: PRUEBA_VIGENTE })),
    suscripcion,
    customer: [
      { id: "c-lucia", businessId: NEGOCIO, name: "Lucía Pérez", email: "lucia@correo.test", phone: TELEFONO, whatsappConsentAt: new Date("2026-09-01"), whatsappConsentSource: "reserva-publica", ...cliente },
      { id: "c-otra-casa", businessId: OTRO_NEGOCIO, name: "Ajena", phone: TELEFONO, whatsappConsentAt: new Date("2026-09-01") },
      ...clientesExtra,
    ],
    appointment: [
      { id: "cita-1", businessId: NEGOCIO, customerId: "c-lucia", title: "Corte", startTime: INICIO, endTime: new Date(INICIO.getTime() + 3_600_000), status: "pendiente", ...citas[0] },
      ...citas.slice(1),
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
  inicio: INICIO,
  ahora: AHORA,
}

/** La referencia del candado del recordatorio: la cita y su hora. */
const REF = (citaId = "cita-1", inicio = INICIO) => `${citaId}@${inicio.getTime()}`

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
  limitador.usados.clear()
  limitador.estado.caido = false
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
    // La hora firmada es la de la cita en la base.
    expect(leerPayloadDeBoton(confirmo)).toEqual({ accion: "confirmo", citaId: "cita-1", inicioMs: INICIO.getTime() })
    expect(leerPayloadDeBoton(noVoy)).toEqual({ accion: "no-voy", citaId: "cita-1", inicioMs: INICIO.getTime() })

    expect(enviadosPorWhatsapp()).toEqual([
      expect.objectContaining({ businessId: NEGOCIO, customerId: "c-lucia", tipo: "recordatorio", canal: "whatsapp", categoria: "servicio", referencia: REF() }),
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

  it("si Meta lo rechaza con un 4xx (no salió): devuelve fallido, no lanza y libera la fila para reintentar", async () => {
    prender()
    for (const status of [400, 401, 404, 429]) {
      mockFetch.mockImplementationOnce(async () => new Response("{}", { status }))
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

  it("una falla de Meta no lanza (red caída: no se sabe si salió, queda como incierto)", async () => {
    prender()
    mockFetch.mockRejectedValue(new Error("caído"))
    await expect(confirmarReservaPorWhatsapp({ ...PEDIDO, token: "t" })).resolves.toBe("incierto")
  })
})

describe("H1: sólo manda un negocio con la dueña verificada y con acceso", () => {
  it("dueña sin el correo confirmado: no se manda, ni se gasta cupo ni queda fila", async () => {
    prender()
    escenario({ duena: { emailVerificadoEn: null } })
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("correo-sin-verificar")
    expect(await confirmarReservaPorWhatsapp({ ...PEDIDO, token: "t" })).toBe("correo-sin-verificar")
    expect(mockFetch).not.toHaveBeenCalled()
    expect(enviadosPorWhatsapp()).toHaveLength(0)
    expect(limitador.verificar).not.toHaveBeenCalled()
  })

  it("la verificación que cuenta es la de la DUEÑA del negocio de la cita, no la de otro", async () => {
    prender()
    // La dueña del otro negocio está verificada; la de éste no.
    escenario({ duena: { emailVerificadoEn: null } })
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("correo-sin-verificar")
  })

  describe("con el cobro encendido (COBRO_ACTIVO_DESDE con fecha): la regla del acceso de lib/acceso.ts", () => {
    beforeEach(() => vi.stubEnv("COBRO_ACTIVO_DESDE", "2026-01-01T00:00:00.000Z"))

    it("negocio con la prueba vencida y sin suscripción: no se manda", async () => {
      prender()
      escenario({ negocio: { pruebaTerminaEl: new Date("2026-10-01T00:00:00Z") } })
      expect(await recordarPorWhatsapp(PEDIDO)).toBe("sin-acceso")
      expect(await confirmarReservaPorWhatsapp({ ...PEDIDO, token: "t" })).toBe("sin-acceso")
      expect(mockFetch).not.toHaveBeenCalled()
      expect(enviadosPorWhatsapp()).toHaveLength(0)
    })

    it("la prueba que vence justo ahora ya no vale", async () => {
      prender()
      escenario({ negocio: { pruebaTerminaEl: AHORA } })
      expect(await recordarPorWhatsapp(PEDIDO)).toBe("sin-acceso")
    })

    const suscripcion = (extra: Registro) => [{ id: "sus-1", businessId: NEGOCIO, estado: "activa", proveedor: "mercadopago", plan: "equipo", personas: 1, ...extra }]

    it.each([
      ["activa y pagada", { estado: "activa", periodoHasta: new Date("2026-11-01T00:00:00Z") }],
      ["activa, en el margen de la renovación", { estado: "activa", periodoHasta: new Date("2026-10-05T00:00:00Z") }],
      ["cancelada, con lo pagado vigente", { estado: "cancelada", periodoHasta: new Date("2026-11-01T00:00:00Z") }],
      ["con el pago fallido, dentro de la gracia", { estado: "pago-fallido", periodoHasta: new Date("2026-10-02T00:00:00Z") }],
    ])("prueba vencida y suscripción %s: sí se manda", async (_caso, extra) => {
      prender()
      escenario({ negocio: { pruebaTerminaEl: new Date("2026-10-01T00:00:00Z") }, suscripcion: suscripcion(extra) })
      expect(await recordarPorWhatsapp(PEDIDO)).toBe("enviado")
    })

    it.each([
      ["activa con el período vencido (y el margen)", { estado: "activa", periodoHasta: new Date("2026-09-01T00:00:00Z") }],
      ["activa sin período", { estado: "activa", periodoHasta: null }],
      ["con el pago fallido, fuera de la gracia", { estado: "pago-fallido", periodoHasta: new Date("2026-09-20T00:00:00Z") }],
      ["cancelada, con lo pagado vencido", { estado: "cancelada", periodoHasta: new Date("2026-10-05T00:00:00Z") }],
    ])("prueba vencida y suscripción %s: no se manda", async (_caso, extra) => {
      prender()
      escenario({ negocio: { pruebaTerminaEl: new Date("2026-10-01T00:00:00Z") }, suscripcion: suscripcion(extra) })
      expect(await recordarPorWhatsapp(PEDIDO)).toBe("sin-acceso")
      expect(mockFetch).not.toHaveBeenCalled()
    })

    it("un código canjeado vigente (corre la prueba): sí se manda", async () => {
      prender()
      escenario({ negocio: { pruebaTerminaEl: new Date("2026-12-01T00:00:00Z") } })
      await base.prisma.codigoPromocional.create({
        data: { codigo: "ELI-SALON-3M-AAAA", etiqueta: "Salón", meses: 3, venceCanjeEn: AHORA, creadoPorEmail: "admin@eli.test", canjeadoPorId: NEGOCIO, canjeadoEn: AHORA },
      })
      expect(await recordarPorWhatsapp(PEDIDO)).toBe("enviado")
    })
  })

  it("con el cobro APAGADO (COBRO_ACTIVO_DESDE vacía): un negocio con la prueba vencida y el correo verificado sí manda", async () => {
    prender()
    vi.stubEnv("COBRO_ACTIVO_DESDE", "")
    escenario({ negocio: { pruebaTerminaEl: new Date("2025-01-01T00:00:00Z") } })
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("enviado")
    // Los topes y la cuota siguen valiendo.
    expect(limitador.verificar).toHaveBeenCalledWith("whatsappPorTelefono", expect.any(String))
  })

  it("con el cobro apagado, la dueña sin el correo confirmado sigue sin mandar", async () => {
    prender()
    vi.stubEnv("COBRO_ACTIVO_DESDE", "")
    escenario({ negocio: { pruebaTerminaEl: new Date("2025-01-01T00:00:00Z") }, duena: { emailVerificadoEn: null } })
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("correo-sin-verificar")
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("con el cobro apagado, la cuota del plan sigue valiendo", async () => {
    prender()
    vi.stubEnv("COBRO_ACTIVO_DESDE", "")
    const lleno = Array.from({ length: 60 }, (_, i) => ({ id: `e${i}`, businessId: NEGOCIO, tipo: "recordatorio", canal: "whatsapp", categoria: "servicio", referencia: `c${i}`, enviadoAt: AHORA }))
    escenario({ envios: lleno, negocio: { plan: "independiente", pruebaTerminaEl: new Date("2025-01-01T00:00:00Z") } })
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("sin-cuota")
  })
})

describe("H1: topes por número (3 cada 24 h, en todos los negocios) y de la plataforma", () => {
  const cita = (id: string, businessId = NEGOCIO, customerId = "c-lucia") => ({
    id,
    businessId,
    customerId,
    title: "Corte",
    startTime: INICIO,
    endTime: new Date(INICIO.getTime() + 3_600_000),
    status: "pendiente",
  })
  const pedidoDe = (citaId: string, businessId = NEGOCIO, customerId = "c-lucia") => ({ ...PEDIDO, citaId, businessId, customerId })

  it("el 4.º mensaje al mismo número en 24 h no sale, aunque sea de otro negocio, y su fila se libera", async () => {
    prender()
    escenario({ citas: [{}, cita("cita-2"), cita("cita-3", OTRO_NEGOCIO, "c-otra-casa"), cita("cita-4", OTRO_NEGOCIO, "c-otra-casa")] })
    expect(await recordarPorWhatsapp(pedidoDe("cita-1"))).toBe("enviado")
    expect(await recordarPorWhatsapp(pedidoDe("cita-2"))).toBe("enviado")
    expect(await recordarPorWhatsapp(pedidoDe("cita-3", OTRO_NEGOCIO, "c-otra-casa"))).toBe("enviado")
    expect(await recordarPorWhatsapp(pedidoDe("cita-4", OTRO_NEGOCIO, "c-otra-casa"))).toBe("tope-por-telefono")
    expect(mockFetch).toHaveBeenCalledTimes(3)
    expect(enviadosPorWhatsapp().map((f) => f.referencia).sort()).toEqual([REF("cita-1"), REF("cita-2"), REF("cita-3")])
  })

  it("la confirmación de la reserva cuenta en el mismo tope", async () => {
    prender()
    escenario({ citas: [{}, cita("cita-2"), cita("cita-3")] })
    expect(await confirmarReservaPorWhatsapp({ ...pedidoDe("cita-1"), token: "t" })).toBe("enviado")
    expect(await recordarPorWhatsapp(pedidoDe("cita-1"))).toBe("enviado")
    expect(await confirmarReservaPorWhatsapp({ ...pedidoDe("cita-2"), token: "t" })).toBe("enviado")
    expect(await recordarPorWhatsapp(pedidoDe("cita-2"))).toBe("tope-por-telefono")
    expect(mockFetch).toHaveBeenCalledTimes(3)
  })

  it("otro número tiene su propio tope", async () => {
    prender()
    escenario({
      citas: [{}, cita("cita-2"), cita("cita-3"), cita("cita-5", NEGOCIO, "c-ana")],
      clientesExtra: [{ id: "c-ana", businessId: NEGOCIO, name: "Ana", phone: "+56987654321", whatsappConsentAt: new Date("2026-09-01") }],
    })
    for (const id of ["cita-1", "cita-2", "cita-3"]) expect(await recordarPorWhatsapp(pedidoDe(id))).toBe("enviado")
    expect(await recordarPorWhatsapp(pedidoDe("cita-5", NEGOCIO, "c-ana"))).toBe("enviado")
  })

  it("el limitador nunca ve el número en claro: cuenta por un hash", async () => {
    prender()
    await recordarPorWhatsapp(PEDIDO)
    const claves = limitador.verificar.mock.calls.filter(([tipo]) => tipo === "whatsappPorTelefono").map(([, clave]) => clave)
    expect(claves).toHaveLength(1)
    expect(claves[0]).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(limitador.verificar.mock.calls)).not.toContain("5691234")
  })

  it("un rechazo claro de Meta (4xx) devuelve el cupo del número: no lo gasta", async () => {
    prender()
    escenario({ citas: [{}, cita("cita-2"), cita("cita-3")] })
    for (let i = 0; i < 5; i++) {
      mockFetch.mockImplementationOnce(async () => new Response("{}", { status: 400 }))
      expect(await recordarPorWhatsapp(pedidoDe("cita-1"))).toBe("fallido")
    }
    for (const id of ["cita-1", "cita-2", "cita-3"]) expect(await recordarPorWhatsapp(pedidoDe(id))).toBe("enviado")
  })

  it("llegado el tope de la plataforma no sale, y no gasta el cupo del número", async () => {
    prender()
    escenario({ citas: [{}, cita("cita-2")] })
    limitador.usados.set("whatsappGlobal|plataforma", 2000)
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("tope-diario")
    expect(mockFetch).not.toHaveBeenCalled()
    expect(enviadosPorWhatsapp()).toHaveLength(0)
    expect(limitador.devolver).toHaveBeenCalledWith("whatsappPorTelefono", expect.stringMatching(/^[0-9a-f]{64}$/))
    // Al bajar el uso de la plataforma, el número todavía tiene sus 3.
    limitador.usados.set("whatsappGlobal|plataforma", 0)
    for (const id of ["cita-1", "cita-2"]) expect(await recordarPorWhatsapp(pedidoDe(id))).toBe("enviado")
  })

  it.each([
    ["dice que no (Upstash caído, falla cerrado)", "no" as const],
    ["lanza", "lanza" as const],
  ])("si el limitador %s: no se manda y la fila se libera", async (_caso, caido) => {
    prender()
    limitador.estado.caido = caido
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("tope-por-telefono")
    expect(await confirmarReservaPorWhatsapp({ ...PEDIDO, token: "t" })).toBe("tope-por-telefono")
    expect(mockFetch).not.toHaveBeenCalled()
    expect(enviadosPorWhatsapp()).toHaveLength(0)
  })

  it("los topes se piden ya con el candado tomado: una segunda corrida no gasta el cupo del número", async () => {
    prender()
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("enviado")
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("ya-enviado")
    expect(limitador.verificar.mock.calls.filter(([tipo]) => tipo === "whatsappPorTelefono")).toHaveLength(1)
  })

  it("los baldes simulados son los de la configuración", async () => {
    const { TOPE_DE_WHATSAPP_POR_TELEFONO, TOPE_DIARIO_DE_WHATSAPP } = await import("./whatsapp-cuotas")
    expect(limitador.topes).toEqual({ whatsappPorTelefono: TOPE_DE_WHATSAPP_POR_TELEFONO, whatsappGlobal: TOPE_DIARIO_DE_WHATSAPP })
    expect(TOPE_DE_WHATSAPP_POR_TELEFONO).toBe(3)
    expect(TOPE_DIARIO_DE_WHATSAPP).toBe(2000)
  })
})

describe("H1: las variables que escribe gente de afuera se limpian antes de ir a Meta", () => {
  it("el nombre del negocio, el del servicio y el de la clienta van sin enlaces ni saltos de línea y recortados", async () => {
    prender()
    escenario({ cliente: { name: "https://malo.cl/pagar\nLucía Pérez" } })
    const largo = "Servicio ".repeat(20)
    expect(
      await recordarPorWhatsapp({
        ...PEDIDO,
        negocio: { ...NEGOCIO_DE_LA_CITA, name: "Salón\nUno www.malo.cl paga en bit.ly/abc" },
        servicio: `Corte\r\n${largo}`,
      })
    ).toBe("enviado")
    const [nombre, negocio, servicio] = cuerpoDelEnvio().template.components[0].parameters.map((p: { text: string }) => p.text)
    expect(nombre).toBe("Lucía")
    expect(negocio).toBe("Salón Uno paga en")
    expect(servicio.startsWith("Corte Servicio")).toBe(true)
    expect(Array.from(servicio).length).toBeLessThanOrEqual(60)
    for (const texto of [nombre, negocio, servicio]) {
      expect(texto).not.toMatch(/[\r\n\t]/)
      expect(texto).not.toMatch(/https?:|www\.|\.\w+\//)
    }
  })

  it("en la confirmación también", async () => {
    prender()
    expect(
      await confirmarReservaPorWhatsapp({ ...PEDIDO, token: "t", negocio: { ...NEGOCIO_DE_LA_CITA, name: "Salón http://x.co/y Uno" }, servicio: "Corte\nhttps://a.b/c" })
    ).toBe("enviado")
    const variables = cuerpoDelEnvio().template.components[0].parameters.map((p: { text: string }) => p.text)
    expect(variables[1]).toBe("Salón Uno")
    expect(variables[4]).toBe("Corte")
  })
})

describe("H2: un fallo ambiguo no libera el candado (no se cobra dos veces)", () => {
  it.each([
    ["Meta responde 5xx", () => Promise.resolve(new Response("{}", { status: 503 }))],
    ["la red se corta", () => Promise.reject(new TypeError("fetch failed"))],
    ["Meta responde 200 sin id legible", () => Promise.resolve(new Response("no es json", { status: 200 }))],
  ])("%s: queda la fila, devuelve incierto y no se reintenta", async (_caso, falla) => {
    prender()
    mockFetch.mockImplementationOnce(falla)
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("incierto")
    expect(enviadosPorWhatsapp()).toHaveLength(1)
    // Una segunda corrida choca con el candado: no se manda (ni cobra) de nuevo.
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("ya-enviado")
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it("tiempo agotado: queda la fila y no se reintenta", async () => {
    prender()
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
    try {
      mockFetch.mockImplementationOnce(
        (_url: string, init: { signal: AbortSignal }) =>
          new Promise((_resolver, rechazar) => init.signal.addEventListener("abort", () => rechazar(new DOMException("abortado", "AbortError"))))
      )
      const resultado = recordarPorWhatsapp(PEDIDO)
      await vi.advanceTimersByTimeAsync(10_000)
      expect(await resultado).toBe("incierto")
    } finally {
      vi.useRealTimers()
    }
    expect(enviadosPorWhatsapp()).toHaveLength(1)
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("ya-enviado")
  })

  it("el fallo ambiguo cuenta en la cuota del mes (pudo cobrarse)", async () => {
    prender()
    mockFetch.mockImplementationOnce(async () => new Response("{}", { status: 500 }))
    await recordarPorWhatsapp(PEDIDO)
    expect(await mensajesDelMes(base.prisma as never, NEGOCIO, AHORA)).toBe(1)
  })
})

describe("P2: la lista de bajas (quien respondió BAJA) es durable", () => {
  const BAJA = { id: "baja-1", telefono: TELEFONO, createdAt: new Date("2026-09-15T12:00:00Z") }

  it("un número en la lista no recibe nada, aunque la ficha tenga el consentimiento marcado de nuevo", async () => {
    prender()
    escenario({ bajas: [BAJA] })
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("pidio-baja")
    expect(await confirmarReservaPorWhatsapp({ ...PEDIDO, token: "t" })).toBe("pidio-baja")
    expect(mockFetch).not.toHaveBeenCalled()
    // Antes de la cuota y del candado: ni fila ni cupo gastado.
    expect(enviadosPorWhatsapp()).toHaveLength(0)
    expect(limitador.verificar).not.toHaveBeenCalled()
  })

  it.each(["+569 1234 5678", "9-1234-5678", "(9) 1234 5678", "56912345678", "912345678", "+56 9 1234 5678"])(
    "una ficha con el número escrito «%s» también se reconoce",
    async (phone) => {
      prender()
      escenario({ bajas: [BAJA], cliente: { phone } })
      expect(await recordarPorWhatsapp(PEDIDO)).toBe("pidio-baja")
      expect(mockFetch).not.toHaveBeenCalled()
    }
  )

  it("vale para todos los negocios: la ficha del otro negocio con ese número tampoco recibe", async () => {
    prender()
    escenario({
      bajas: [BAJA],
      citas: [{}, { id: "cita-otra", businessId: OTRO_NEGOCIO, customerId: "c-otra-casa", title: "Corte", startTime: INICIO, endTime: new Date(INICIO.getTime() + 3_600_000), status: "pendiente" }],
    })
    expect(await recordarPorWhatsapp({ ...PEDIDO, citaId: "cita-otra", businessId: OTRO_NEGOCIO, customerId: "c-otra-casa" })).toBe("pidio-baja")
  })

  it("otro número no se ve afectado", async () => {
    prender()
    escenario({ bajas: [{ id: "baja-2", telefono: "+56987654321" }] })
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("enviado")
  })

  it("después del ALTA (la fila se borra) vuelve a recibir", async () => {
    prender()
    escenario({ bajas: [BAJA] })
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("pidio-baja")
    await base.prisma.bajaDeWhatsapp.deleteMany({ where: { telefono: TELEFONO } })
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("enviado")
    expect(mockFetch).toHaveBeenCalledTimes(1)
  })

  it("si la base no responde al mirar la lista, no se manda (falla cerrado)", async () => {
    prender()
    base.prisma.bajaDeWhatsapp.findUnique.mockRejectedValueOnce(new Error("base caída"))
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("fallido")
    expect(mockFetch).not.toHaveBeenCalled()
    expect(enviadosPorWhatsapp()).toHaveLength(0)
  })

  it("la base exige el formato E.164 y un número una sola vez", async () => {
    await expect(base.prisma.bajaDeWhatsapp.create({ data: { telefono: "+56 9 1234 5678" } })).rejects.toThrow(/bajas_de_whatsapp_telefono_check/)
    await base.prisma.bajaDeWhatsapp.create({ data: { telefono: TELEFONO } })
    await expect(base.prisma.bajaDeWhatsapp.create({ data: { telefono: TELEFONO } })).rejects.toThrow()
  })
})

describe("P4: la hora del texto y la del botón son la misma", () => {
  const OTRA_HORA = new Date(INICIO.getTime() + 2 * 3_600_000)

  it("los botones se firman con el inicio con que se armó el texto", async () => {
    prender()
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("enviado")
    const [confirmo] = cuerpoDelEnvio().template.components.slice(1).map((c: { parameters: { payload: string }[] }) => c.parameters[0].payload)
    expect(leerPayloadDeBoton(confirmo)?.inicioMs).toBe(PEDIDO.inicio.getTime())
  })

  it("si la cita ya no empieza a la hora del texto (se reagendó), no se manda: cita-cambio, sin fila ni cupo gastado", async () => {
    prender()
    escenario({ citas: [{ startTime: OTRA_HORA, endTime: new Date(OTRA_HORA.getTime() + 3_600_000) }] })
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("cita-cambio")
    expect(await confirmarReservaPorWhatsapp({ ...PEDIDO, token: "t" })).toBe("cita-cambio")
    expect(mockFetch).not.toHaveBeenCalled()
    expect(enviadosPorWhatsapp()).toHaveLength(0)
    expect(limitador.verificar).not.toHaveBeenCalled()
  })

  it("si se reagenda con el candado ya tomado (justo antes de pedirlo a Meta): no sale y libera la fila", async () => {
    prender()
    // La primera lectura ve la hora del texto; antes de la segunda (ya con el candado), la cita se mueve.
    const original = base.prisma.appointment.findFirst.getMockImplementation()!
    let lecturas = 0
    base.prisma.appointment.findFirst.mockImplementation(async (args?: Parameters<typeof original>[0]) => {
      lecturas++
      if (lecturas === 2) await base.prisma.appointment.update({ where: { id: "cita-1" }, data: { startTime: OTRA_HORA, endTime: new Date(OTRA_HORA.getTime() + 3_600_000) } })
      return original(args)
    })
    try {
      expect(await recordarPorWhatsapp(PEDIDO)).toBe("cita-cambio")
    } finally {
      base.prisma.appointment.findFirst.mockImplementation(original)
    }
    expect(mockFetch).not.toHaveBeenCalled()
    expect(enviadosPorWhatsapp()).toHaveLength(0)
    expect(limitador.verificar).not.toHaveBeenCalled()
  })

  it("la confirmación de una reserva cuya cita ya no existe en el negocio no sale", async () => {
    prender()
    expect(await confirmarReservaPorWhatsapp({ ...PEDIDO, citaId: "cita-de-nadie", token: "t" })).toBe("cita-no-vigente")
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it("un inicio que no es una fecha no manda nada", async () => {
    prender()
    expect(await recordarPorWhatsapp({ ...PEDIDO, inicio: new Date("nada") })).toBe("omitido")
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

describe("P5: una cita reagendada recibe el recordatorio de su hora nueva", () => {
  const OTRA_HORA = new Date(INICIO.getTime() + 2 * 3_600_000)

  it("el candado del recordatorio es la cita Y su hora: tras reagendar sale otro, con los botones de la hora nueva", async () => {
    prender()
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("enviado")
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("ya-enviado")

    await base.prisma.appointment.update({ where: { id: "cita-1" }, data: { startTime: OTRA_HORA, endTime: new Date(OTRA_HORA.getTime() + 3_600_000) } })
    expect(await recordarPorWhatsapp({ ...PEDIDO, hora: "12:00", inicio: OTRA_HORA })).toBe("enviado")
    expect(mockFetch).toHaveBeenCalledTimes(2)
    const segundo = JSON.parse(mockFetch.mock.calls[1][1].body)
    expect(segundo.template.components[0].parameters[4].text).toBe("12:00")
    expect(leerPayloadDeBoton(segundo.template.components[1].parameters[0].payload)?.inicioMs).toBe(OTRA_HORA.getTime())
    expect(enviadosPorWhatsapp().map((f) => f.referencia).sort()).toEqual([REF("cita-1", INICIO), REF("cita-1", OTRA_HORA)].sort())

    // Y no se repite el de la hora nueva.
    expect(await recordarPorWhatsapp({ ...PEDIDO, hora: "12:00", inicio: OTRA_HORA })).toBe("ya-enviado")
  })

  it("el recordatorio de la hora nueva pasa por los topes de siempre (3 por número en 24 h)", async () => {
    prender()
    limitador.usados.set(`whatsappPorTelefono|${(await import("./whatsapp-topes")).claveDelTelefono(TELEFONO, "app-secret")}`, 3)
    expect(await recordarPorWhatsapp(PEDIDO)).toBe("tope-por-telefono")
  })

  it("la confirmación de la reserva sigue siendo una por cita (su referencia es el id)", async () => {
    prender()
    expect(await confirmarReservaPorWhatsapp({ ...PEDIDO, token: "t" })).toBe("enviado")
    expect(enviadosPorWhatsapp().map((f) => f.referencia)).toEqual(["cita-1"])
  })

  describe("transición: los recordatorios que salieron con la referencia vieja (sólo el id de la cita)", () => {
    const VIEJA = (extra: Registro = {}) => ({
      id: "vieja",
      businessId: NEGOCIO,
      customerId: "c-lucia",
      tipo: "recordatorio",
      canal: "whatsapp",
      categoria: "servicio",
      referencia: "cita-1",
      enviadoAt: new Date("2026-10-06T13:00:00.000Z"),
      ...extra,
    })

    it("si el de esta hora ya salió con la referencia vieja, un reintento del cron no lo repite", async () => {
      prender()
      escenario({ envios: [VIEJA()] })
      expect(await recordarPorWhatsapp(PEDIDO)).toBe("ya-enviado")
      expect(mockFetch).not.toHaveBeenCalled()
      expect(enviadosPorWhatsapp().map((f) => f.referencia)).toEqual(["cita-1"])
    })

    it("una fila vieja de otra hora (la cita se reagendó a más de dos días de ese envío) no frena el recordatorio nuevo", async () => {
      prender()
      const DOS_DIAS_DESPUES = new Date(INICIO.getTime() + 2 * 24 * 3_600_000)
      escenario({ envios: [VIEJA({ enviadoAt: new Date("2026-10-05T13:00:00.000Z") })], citas: [{ startTime: DOS_DIAS_DESPUES, endTime: new Date(DOS_DIAS_DESPUES.getTime() + 3_600_000) }] })
      expect(await recordarPorWhatsapp({ ...PEDIDO, fecha: "2026-10-09", inicio: DOS_DIAS_DESPUES, ahora: new Date("2026-10-08T13:00:00.000Z") })).toBe("enviado")
      expect(enviadosPorWhatsapp().map((f) => f.referencia).sort()).toEqual(["cita-1", REF("cita-1", DOS_DIAS_DESPUES)].sort())
    })

    it("sólo cuenta la fila vieja de esta cita, de este negocio y de WhatsApp", async () => {
      prender()
      escenario({
        envios: [
          VIEJA({ id: "otra-cita", referencia: "cita-2" }),
          VIEJA({ id: "otro-negocio", businessId: OTRO_NEGOCIO, customerId: null }),
          VIEJA({ id: "confirmacion", tipo: "confirmacion-de-reserva" }),
        ],
      })
      expect(await recordarPorWhatsapp(PEDIDO)).toBe("enviado")
    })
  })

  it("las referencias caben en el largo del candado", async () => {
    const { referenciaDelEnvio } = await import("./whatsapp-envios")
    expect(referenciaDelEnvio("recordatorio", "c".repeat(30), INICIO)).toBe(`${"c".repeat(30)}@${INICIO.getTime()}`)
    expect(referenciaDelEnvio("confirmacion-de-reserva", "cita-1", INICIO)).toBe("cita-1")
  })
})
